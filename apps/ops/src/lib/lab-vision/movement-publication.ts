import { appendFrames, profileMovement, type TimedRally } from '../scouting/intelligence/profile-movement'
import { linkedTrack } from '../scouting/tracking-roster'
import { matchTactics } from '../scouting/intelligence/player-tactics'
import { profileRallies, type WithRallies } from '../scouting/intelligence/profile-rallies'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { videoStorage } from '../match-video-storage'
import { createLoadTrack } from '../scouting/movement-load'
import type { TrackRow } from '../scouting/movement-series'
import { parseMovementChunk } from '../scouting/movement-artifact'
import { buildOverview, buildPlayerReport, movementIntervals } from '../scouting/movement-report'
import { savedReport, type SavedSession } from '../scouting/saved-report'
import type { AnalysisManifest } from '../scouting/use-analysis-result'
import type { MovementData } from '../scouting/movement-cache'
import { replayPoints } from '../scouting/video-review'
import { pgPool } from '../db'

const compress = promisify(gzip)
// Bump when changing calculations, clock interpretation or serialized chart data.
const VERSION = 4
type Job = {
  id: string
  updated_at: Date
  video_id: string
  result: { viewer: { prefix: string; manifest: AnalysisManifest } }
}
type PublicationSource = Job & Omit<SavedSession, 'updated_at'> & { scout_updated_at: Date }
export function movementVersion(job: Job, revision: number) {
  return createHash('sha256')
    .update(
      JSON.stringify([VERSION, job.id, job.video_id, job.updated_at, job.result.viewer.prefix, revision]),
    )
    .digest('hex')
}
export const localReportDir = () => join(process.cwd(), '.next', 'cache', 'movement-reports')
export function reportStore(directory?: string) {
  const storage = directory ? null : videoStorage()
  const key = (version: string, part: string) => {
    if (!/^[a-f0-9]{64}$/.test(version) || !/^(overview|player-[0-3]|profile-v1)$/.test(part))
      throw Error('Invalid movement report')
    return version + '/' + part + '.json.gz'
  }
  return {
    async read(version: string, part: string, abortSignal?: AbortSignal) {
      const path = key(version, part)
      try {
        if (!storage) return await readFile(join(directory!, path))
        const obj = await storage.client.send(
          new GetObjectCommand({ Bucket: storage.Bucket, Key: 'movement-reports/' + path }),
          { abortSignal },
        )
        return Buffer.from(await obj.Body!.transformToByteArray())
      } catch (error) {
        const e = error as { code?: string; name?: string }
        if (e.code === 'ENOENT' || e.name === 'NoSuchKey') return null
        throw error
      }
    },
    async write(version: string, part: string, value: unknown) {
      const path = key(version, part)
      const bytes = await compress(JSON.stringify(value))
      if (!storage) {
        await mkdir(join(directory!, version), { recursive: true, mode: 0o700 })
        const out = join(directory!, path),
          tmp = out + '.' + randomUUID()
        await writeFile(tmp, bytes, { mode: 0o600 })
        await rename(tmp, out)
      } else {
        await storage.client.send(
          new PutObjectCommand({
            Bucket: storage.Bucket,
            Key: 'movement-reports/' + path,
            Body: bytes,
            ContentType: 'application/gzip',
          }),
        )
      }
      return bytes.length
    },
    close() {
      storage?.client.destroy()
    },
  }
}

async function sourceData(job: Job, m: AnalysisManifest, sourceDir?: string) {
  const { prefix } = job.result.viewer
  const keys = m.players.map((p) => p.key)
  const frames = Object.fromEntries(keys.map((key) => [key, [] as Parameters<typeof appendFrames>[0]]))
  const loads = Object.fromEntries(keys.map((key) => [key, createLoadTrack(key)]))
  const source: MovementData = { data: {}, motion: {} }
  for (const key of keys) {
    source.data[key] = []
    source.motion[key] = []
  }
  const first = Math.floor(m.start / 60),
    end = Math.ceil(m.end / 60)
  if (!prefix.startsWith('analysis/' + job.id + '/') || end !== m.movement?.chunks || end <= first)
    throw Error('Invalid tracking reference')
  const storage = sourceDir ? null : videoStorage()
  try {
    const read = async (file: string) => {
      if (!storage)
        return JSON.parse(
          await readFile(join(sourceDir!, job.id, job.updated_at.toISOString(), file), 'utf8'),
        )
      const obj = await storage.client.send(
        new GetObjectCommand({ Bucket: storage.Bucket, Key: prefix + file }),
      )
      if (!obj.ContentLength || obj.ContentLength > 24 * 1024 * 1024) throw Error('Invalid viewer file')
      return JSON.parse(await obj.Body!.transformToString())
    }
    // Process positions in bounded batches. Never store poses or video frames in the report.
    for (let i = first; i < end; i += 3) {
      const parts = await Promise.all(
        Array.from({ length: Math.min(end - i, 3) }, async (_, k) => {
          const file = String(i + k).padStart(3, '0') + '.json'
          const [movement, viewer] = await Promise.all([read('movement-' + file), read(file)])
          if (!Array.isArray(viewer.rows)) throw Error('Missing tracked positions')
          return { chunk: parseMovementChunk(movement, keys), rows: viewer.rows as TrackRow[] }
        }),
      )
      for (const { chunk, rows } of parts)
        for (const key of keys) {
          loads[key].append(rows)
          appendFrames(frames[key], rows, key)
          source.data[key].push(...chunk.data[key])
          source.motion[key].push(...chunk.motion[key])
        }
    }
  } finally {
    storage?.client.destroy()
  }
  return { ...source, loads, frames }
}

type Options = { directory?: string; sourceDir?: string; expectedVersion?: string }
const building = new Map<string, Promise<Awaited<ReturnType<typeof publish>>>>()
export async function publishMovement(jobId: string, options: Options = {}) {
  if (options.sourceDir && !options.directory) throw Error('Local samples are for local previews only')
  const {
    rows: [row],
  } = await pgPool().query<PublicationSource>(
    `select j.id,j.video_id,j.updated_at,j.result,s.revision,s.players,s.document,s.updated_at as scout_updated_at
  from lab_vision_jobs j join match_video_uploads v on v.id=j.video_id
  join operator_video_scouting_sessions s on s.match_id=v.match_id and s.document#>>'{setup,processedVideoId}'=v.id::text
  where j.id=$1 and j.status='complete' and v.match_kind='canonical' and v.status='ready'`,
    [jobId],
  )
  const m = row?.result?.viewer?.manifest
  if (m?.movement?.version !== 1 || m.players.length !== 4) return null
  const version = movementVersion(row, row.revision)
  if (options.expectedVersion && options.expectedVersion !== version) return null
  const key = JSON.stringify([options.directory, version])
  let running = building.get(key)
  if (!running) {
    running = publish(row, version, options).finally(() => building.delete(key))
    building.set(key, running)
  }
  return running
}

async function publish(row: PublicationSource, version: string, options: Options) {
  const store = reportStore(options.directory)
  try {
    // The existing overview remains valid if only the player summary needs backfilling.
    const existing = await store.read(version, 'overview')
    if (existing && (await store.read(version, 'profile-v1'))) return { version, reused: true }
    const manifest: AnalysisManifest = {
      ...row.result.viewer.manifest,
      scoutingAlignment: { version: 1, offsetSeconds: 0, method: 'source-video-seconds' },
    }
    const report = savedReport({ ...row, updated_at: row.scout_updated_at.toISOString() }, 'video')
    const rallies = (
      row.document as {
        rallies: {
          id: string
          start?: { time: number }
          end?: { time: number }
          point?: unknown
          undone?: boolean
        }[]
      }
    ).rallies
    const points = replayPoints(
      report.model.tracking.timeline,
      rallies
        .filter((r) => r.point && !r.undone)
        .map((r) => ({ id: r.id, start: r.start?.time ?? null, end: r.end?.time ?? null, touches: [] })),
    )
    const intervals = movementIntervals(manifest, points)
    const source = await sourceData(row, manifest, options.sourceDir)
    // Build profile summaries from the very same saved match and tracking revision.
    // Keep scout roles separate from camera order. Never infer identity by slot alone.
    const tactics: WithRallies = matchTactics(
      report.model.tracking.timeline,
      row.document as Parameters<typeof matchTactics>[1],
    ) as WithRallies
    const saved = new Map(tactics[profileRallies]?.map((p) => [p.id, p]))
    const windows: TimedRally[] = points
      .flatMap((p) => {
        const rally = saved.get(p.id)
        return rally && p.start != null && p.end != null ? [{ ...rally, start: p.start, end: p.end }] : []
      })
      .sort((a, b) => a.start - b.start)
    const players = row.players.map((player, slot) => {
      const track = linkedTrack(player, slot, manifest.players)
      if (!track) return null
      const k = track.key
      return {
        id: player.id,
        movement: profileMovement(source.frames[k], source.data[k], source.motion[k], windows, slot),
      }
    })
    if (existing) {
      await store.write(version, 'profile-v1', { version, players })
      return { version, reused: true, profileAdded: true }
    }
    const playerBytes = []
    for (const [index, track] of manifest.players.entries()) {
      const detail = buildPlayerReport(manifest, points, track, source, intervals)
      playerBytes.push(await store.write(version, 'player-' + index, detail))
    }
    const overview = buildOverview(manifest, row.players, source, intervals, points)
    const overviewBytes = await store.write(version, 'overview', overview)
    await store.write(version, 'profile-v1', { version, players })
    return {
      version,
      reused: false,
      playerBytes,
      overviewBytes,
      linked: overview.all.rows.length,
      intervals: intervals.length,
    }
  } finally {
    store.close()
  }
}

// Resolve only the revision selected by the authenticated match route, never an arbitrary storage key.
export async function publishedPart(jobId: string, version: string, part: string) {
  const directory = process.env.NODE_ENV === 'development' ? localReportDir() : undefined
  const store = reportStore(directory)
  try {
    const existing = await store.read(version, part)
    if (existing || directory) return existing
    // Older matches and corrected scouts can predate worker publication.
    await publishMovement(jobId, { expectedVersion: version })
    return await store.read(version, part)
  } finally {
    store.close()
  }
}
