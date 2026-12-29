import 'server-only'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { videoStorage } from '@/lib/match-video-storage'
import type { Facts } from './guide-facts'
import type { InitialReport } from '../report-session'

type TrackingMatch = {
  id: string
  sessionRevision?: number
  video?: boolean
  manual: boolean
  players: { id?: string | null }[]
  points: { length: number }
}

// A reviewed, immutable set of counters in private storage. Match Detail remains
// authoritative. Either a session edit or a different roster invalidates the sample.
const release = '37679750ba748697c59d243b096e8030c01d37598aac5cd06e0b5feb685c74b2'
type Sample = {
  id: string
  revision: number
  updated: string
  rich: boolean
  stats: Facts[]
  slots: string[]
}
function buildLookup(json: string) {
  const rows: Sample[] = JSON.parse(json)
  const samples = new Map(rows.map((s) => [s.id, s]))
  if (!rows.length || samples.size !== rows.length) throw Error('Invalid tracking release')
  return (m: TrackingMatch, updated: Date | string) => {
    const s = samples.get(m.id)
    if (
      s?.rich !== true ||
      !Array.isArray(s.slots) ||
      !Array.isArray(s.stats) ||
      m.manual ||
      !m.video ||
      s.revision !== m.sessionRevision ||
      Date.parse(s.updated) !== new Date(updated).getTime() ||
      s.slots.length !== 4 ||
      new Set(s.slots).size !== 4 ||
      m.players.length !== 4 ||
      !m.players.every((p, i) => !!p.id && s.slots[i] === p.id) ||
      s.stats.length !== 4 ||
      !s.stats.every(
        (x) =>
          x &&
          x.all === m.points.length &&
          x.sec > 0 &&
          x.obs <= x.sec + 0.001 &&
          x.full <= x.all &&
          Object.values(x).every((v) => Number.isFinite(v) && v >= 0),
      )
    )
      return
    const counters = s.stats.map((x, i) => {
      const y: Facts = {
        pilotMatches: 1,
        pilotPoints: x.all,
        pilotSeconds: x.sec,
        otherMetres: s.stats[i ^ 2].metres + s.stats[i ^ 3].metres,
        teamMetres: x.metres + s.stats[i ^ 1].metres,
        teamNet: x.net + s.stats[i ^ 1].net,
        otherNet: s.stats[i ^ 2].net + s.stats[i ^ 3].net,
      }
      for (const [k, v] of Object.entries(x)) {
        if (
          /^(obs[SR]?|[SR]?(net|mid|back)|last|endnetW?|width|depth|dist|aligned|sep1W?|changes|switch[WP]?|rec[WP]?|full[WHTO]?|metres|reply(OK)?|respM|partM|thirdOnServe|contact[1-6]([n]|[SR]N?)?|sm(front|net|mid|back)?[LR]?[HO]|shot_smash_H)$/.test(
            k,
          )
        )
          y[k] = v
      }
      return y
    })
    return counters.every((c) => Object.values(c).every(Number.isFinite)) ? counters : undefined
  }
}

async function loadRelease() {
  const { client, Bucket } = videoStorage()
  const file = await client.send(
    new GetObjectCommand({ Bucket, Key: 'guide-tracking/v1/' + release + '.json' }),
    { abortSignal: AbortSignal.timeout(6000) },
  )
  if (!file.Body || !file.ContentLength || file.ContentLength > 4_000_000)
    throw Error('Missing tracking data')
  const bytes = await file.Body.transformToByteArray()
  if (createHash('sha256').update(bytes).digest('hex') !== release) throw Error('Invalid tracking data')
  return buildLookup(Buffer.from(bytes).toString('utf8'))
}

// Share the first read across requests. A transient storage failure only hides
// these metrics, and the next refresh can retry without a new deployment.
let pending: Promise<ReturnType<typeof buildLookup> | undefined> | undefined
export async function trackingLookup() {
  if (process.env.NODE_ENV === 'development' && process.env.PLAYER_METRIC_PILOT) {
    try {
      return buildLookup(await readFile(process.env.PLAYER_METRIC_PILOT, 'utf8'))
    } catch {
      console.warn('Local tracking sample unavailable.')
      return
    }
  }
  if (process.env.NODE_ENV === 'test') return
  pending ??= loadRelease().catch(() => {
    pending = undefined
    console.warn('Tracking metrics unavailable. Other player metrics remain available.')
    return undefined
  })
  return pending
}

export async function reportTracking(id: string, report?: InitialReport) {
  if (report?.source !== 'video') return
  const lookup = await trackingLookup()
  if (!lookup) return
  const { players, revision, updated_at, document } = report.session
  const rallies = (document as { rallies?: { point?: unknown; undone?: boolean }[] } | null)?.rallies
  if (!Array.isArray(rallies)) return
  const points = rallies.filter((r) => r?.point && !r.undone)
  return lookup({ id, sessionRevision: revision, video: true, manual: false, players, points }, updated_at)
}
