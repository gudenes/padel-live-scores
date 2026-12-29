import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { videoStorage } from '@/lib/match-video-storage'
import { pgPool } from '@/lib/db'
import releases from './comparison-releases.json'

type Hit = {
  t: number
  player: number
  order: number[]
  shot: string
  side: string | null
  confidence: string
  flight: string | null
  research: Record<string, unknown>
}
type Point = {
  decision?: string | null
  ultra: Record<string, string>
  manual: Record<string, string>
  differences: string
  evidence: string
  status: string
  hits: Hit[]
}
export type Comparison = {
  format: string
  created: string
  matchId: string
  runId: string
  freeze: string
  source: string
  bytes: number
  duration: number
  videoId: string
  revision: number
  updated: string
  reviewed?: boolean
  blind?: { freeze: string; held: number[]; metrics: Comparison['metrics'] }
  unseen?: number[]
  draft: boolean
  held: number[]
  players: { id: string; name: string }[]
  sets: { a: number; b: number }[]
  contacts: number
  points: Point[]
  metrics: { field: string; same: string; both: string; eligible: string }[]
  sample: { field: string; group: string; same: number; both: number }[]
}

// Only externally reviewed, immutable report projections are eligible. No customer data
// is served from the repository. The digest covers every byte, including both calls.
export function approvedDigest(id: string): string | undefined {
  return Object.hasOwn(releases, id) ? releases[id as keyof typeof releases] : undefined
}
export class ComparisonError extends Error {}
export function parseComparison(id: string, raw: string): Comparison {
  const sha = createHash('sha256').update(raw).digest('hex')
  if (sha !== approvedDigest(id))
    throw new ComparisonError('This file does not match the approved comparison for this match.')
  const r: Comparison = JSON.parse(raw)
  if (
    r.matchId !== id ||
    r.format !== 'labvision-ultra/comparison-1.4' ||
    r.draft !== false ||
    r.held.length ||
    r.points.some((p) => p.status === 'Provisional') ||
    !r.points.length ||
    r.players.length !== 4 ||
    r.contacts !== r.points.reduce((n, p) => n + p.hits.length, 0)
  )
    throw new ComparisonError('Only complete, verified comparisons can be released.')
  return r
}

export async function checkComparison(r: Pick<Comparison, 'matchId' | 'videoId' | 'updated' | 'revision' | 'players' | 'sets' | 'bytes' | 'duration'>) {
  const { rows } = await pgPool().query(
    `
    SELECT m.status, s.revision, s.updated_at, v.byte_size, v.duration_seconds,
      array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id]::text[] AS roster,
      (SELECT jsonb_agg(jsonb_build_object('a',x.pair1_games,'b',x.pair2_games) ORDER BY x.set_number)
       FROM public.sets x WHERE x.match_id=m.id) AS sets
    FROM public.matches m JOIN public.operator_video_scouting_sessions s ON s.match_id=m.id
    JOIN public.match_video_uploads v ON m.id=v.match_id AND v.id=$2 AND v.match_kind='canonical' AND v.status='ready'
    WHERE m.id=$1 AND s.document->'setup'->>'processedVideoId'=v.id::text
    AND s.updated_at=$3::timestamptz`,
    [r.matchId, r.videoId, r.updated],
  )
  const t = rows[0]
  if (
    !t ||
    t.status !== 'finished' ||
    Number(t.revision) !== r.revision ||
    !isDeepStrictEqual(
      t.roster,
      r.players.map((p) => p.id),
    ) ||
    !isDeepStrictEqual(t.sets, r.sets) ||
    Number(t.byte_size) !== r.bytes ||
    !(Math.abs(Number(t.duration_seconds) - r.duration) < 0.1)
  )
    throw new ComparisonError(
      'The manual revision, roster, score or recording changed. Check the match again.',
    )
}

function storageKey(id: string) {
  const sha = approvedDigest(id)
  if (!sha) throw new ComparisonError('Comparison unavailable.')
  return 'scouting-comparisons/1.4/' + id + '/' + sha + '.json'
}

export async function loadComparison(id: string) {
  const Key = storageKey(id)
  const { client, Bucket } = videoStorage()
  try {
    const obj = await client.send(new GetObjectCommand({ Bucket, Key }))
    if (!obj.Body || !obj.ContentLength || obj.ContentLength > 2000000) throw new Error('Invalid size')
    return parseComparison(id, await obj.Body.transformToString())
  } catch (e) {
    if ((e as Error).name === 'NoSuchKey') return null
    throw e
  }
}

// Private, create-only storage. Never write to the scouting tables or published player totals.
export async function importComparison(id: string, raw: string, write: boolean, receipt: string | null) {
  const r = parseComparison(id, raw)
  if (write && receipt !== approvedDigest(id))
    throw new ComparisonError('Preview this comparison before publishing.')
  await checkComparison(r)
  if (write) {
    const { client, Bucket } = videoStorage()
    try {
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: storageKey(id),
          Body: raw,
          IfNoneMatch: '*',
          ContentType: 'application/json',
          CacheControl: 'private, no-store',
        }),
      )
    } catch (e) {
      if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 412)
        throw new ComparisonError('This version already exists. Refresh the report.')
      throw e
    }
    const saved = await loadComparison(id)
    if (saved?.freeze !== r.freeze) throw new Error('Read-back failed')
  }
  return {
    matchId: id,
    digest: approvedDigest(id),
    saved: write,
    points: r.points.filter((p) => p.ultra.point).length,
    contacts: r.contacts,
    revision: r.revision,
    reviewed: !!r.reviewed,
    freeze: r.freeze,
    names: r.players.map((p) => p.name),
    sets: r.sets,
  }
}
