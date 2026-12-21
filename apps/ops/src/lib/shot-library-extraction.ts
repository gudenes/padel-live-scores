import { randomUUID } from 'node:crypto'
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { pgPool } from './db'
import { videoStorage } from './match-video-storage'
import { claimShot, finishShot, failShot } from './shot-library-sql'
import {
  type Clip,
  type Analysis,
  clip,
  poseResult,
  sampleSchema,
} from './shot-library'

type Job = {
  id: string
  media: string
  revision: number
  analysis: Analysis
  evidence: Clip
}
class BadClip extends Error {}
const types = {
  'poster.webp': 'image/webp',
  'overlay.mp4': 'video/mp4',
  'track.json': 'application/json',
}

export async function readAnalysis(response: Response, source: Clip) {
  if (response.status === 422) {
    const data = await response.json()
    throw new BadClip(
      String(data.error || 'Try a clearer single-shot crop.').slice(0, 160),
    )
  }
  if (
    !response.ok ||
    Number(response.headers.get('content-length')) > 48 * 1024 * 1024
  )
    throw Error('Pose service unavailable')
  const body = await response.formData()
  function part(name: string) {
    const value = body.get(name)
    if (!value || typeof value === 'string' || !value.size)
      throw Error('Missing output')
    return value
  }
  const result = poseResult.parse(JSON.parse(await part('result.json').text()))
  const raw = JSON.parse(await part('track.json').text())
  const samples = sampleSchema
    .array()
    .length(result.frames)
    .parse(raw.frames_data)
  if (
    raw.shot !== source.shot ||
    raw.hand !== source.hand ||
    samples.some((s, i) => i > 0 && s.local_s <= samples[i - 1].local_s)
  )
    throw Error('Track mismatch')
  // The downloaded track remains raw. Apply the same body masks as the
  // curated library to both the suggested phases and the frame scrubber.
  function mask(pose: Clip['poses'][number], values: Clip['values'][number]) {
    if (source.scope === 'Lower body' || source.scope === 'Hold') {
      values[0] = values[3] = null
      for (const k of [7, 8, 9, 10]) pose[k] = null
    }
    if (source.scope === 'Upper body' || source.scope === 'Hold') {
      values[1] = values[2] = null
      for (const k of [13, 14, 15, 16]) pose[k] = null
    }
    if (source.scope === 'Hold') pose.fill(null)
  }
  for (const sample of samples) mask(sample.pose, sample.values)
  result.poses.forEach((pose, i) => mask(pose, result.values[i]))
  if (source.shot === 'Bandeja') result.values[2][3] = null
  const times = result.times.map((t) => Number((source.start + t).toFixed(6)))
  const suggestion = clip.parse({
    ...source,
    times,
    poses: result.poses,
    values: result.values,
    ...(source.evidenceType === 'Manual upload'
      ? {
          evidenceType: 'Automatic pose estimate',
          cue: 'Check the proposed phases against the recording before grading.',
        }
      : {}),
  })
  return { suggestion, samples, result, part }
}

export async function runNext() {
  const secret = process.env.VISION_SHOT_KEY
  if (!secret) return false
  const db = pgPool(),
    token = randomUUID()
  const job = (await db.query<Job>(claimShot, [token])).rows[0]
  if (!job) return false
  const { media, id, evidence, analysis, revision } = job
  const { mode, attempt } = analysis
  try {
    if (attempt > 3)
      throw new BadClip('Analysis was interrupted. Retry this clip.')
    const { client, Bucket } = videoStorage()
    const prefix = 'vision/shot-library/' + media + '/'
    const input = await client.send(
      new GetObjectCommand({ Bucket, Key: prefix + 'video.mp4' }),
      { abortSignal: AbortSignal.timeout(30000) },
    )
    if (
      !input.Body ||
      !input.ContentLength ||
      input.ContentLength > 20 * 1024 * 1024
    )
      throw Error('No input')
    const bytes = await input.Body.transformToByteArray()
    const params = new URLSearchParams({
      shot: evidence.shot,
      hand: evidence.hand,
    })
    const response = await fetch(
      'http://vision-shot-pose.railway.internal:8080/extract?' + params,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + secret,
          'Content-Type': 'video/mp4',
        },
        body: new Uint8Array(bytes),
        redirect: 'error',
        signal: AbortSignal.timeout(235000),
        cache: 'no-store',
      },
    )
    const { suggestion, samples, result, part } = await readAnalysis(
      response,
      evidence,
    )
    for (const [name, ContentType] of Object.entries(types)) {
      const Body = new Uint8Array(await part(name).arrayBuffer())
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: prefix + token + '/' + name,
          ContentType,
          Body,
          CacheControl: 'private, no-store',
          IfNoneMatch: '*',
        }),
        { abortSignal: AbortSignal.timeout(30000) },
      )
    }
    const done: Analysis = {
      mode,
      attempt,
      state: 'Ready',
      frames: result.frames,
      rate: result.rate,
      warnings: result.warnings,
    }
    await db.query(finishShot, [
      id,
      token,
      revision,
      JSON.stringify(done),
      JSON.stringify(samples),
      JSON.stringify(suggestion),
    ])
  } catch (err) {
    const failed = attempt >= 3 || err instanceof BadClip
    const status: Analysis = {
      mode,
      attempt,
      state: failed ? 'Failed' : 'Queued',
      message:
        err instanceof BadClip
          ? err.message
          : failed
            ? 'Analysis could not finish. Retry or review manually.'
            : 'Waiting to retry analysis.',
    }
    await db.query(failShot, [id, token, JSON.stringify(status)])
    console.warn(
      'shot analysis',
      status.state,
      attempt,
      err instanceof Error ? err.name : 'error',
    )
  }
  return true
}

// One consumer per Node process, with a durable database lease across restarts.
const runtime = globalThis as typeof globalThis & {
  shotTimer?: NodeJS.Timeout
  shotBusy?: boolean
}
export async function drainShots() {
  if (runtime.shotBusy) return
  runtime.shotBusy = true
  try {
    while (await runNext()) {
      /* drain queued uploads in order */
    }
  } catch {
    console.warn('Shot analysis queue unavailable. Will retry.')
  } finally {
    runtime.shotBusy = false
  }
}
export function startShotQueue() {
  if (
    runtime.shotTimer ||
    !process.env.VISION_SHOT_KEY ||
    !process.env.DATABASE_URL ||
    process.env.NEXT_PHASE === 'phase-production-build'
  )
    return
  runtime.shotTimer = setInterval(() => void drainShots(), 15000)
  runtime.shotTimer.unref()
}
