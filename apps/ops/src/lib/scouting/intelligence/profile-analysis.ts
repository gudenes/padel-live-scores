import type { Sprint } from '../movement-efforts'
import type { Shot } from '../shots'
import { shots } from '../shots'

export type Hit = {
  slot: number
  shot?: string
  kind?: string
  side?: string
  flight?: string
  xy?: [number, number]
  touch?: number
}
export type Rally = {
  n: number
  server: number
  winner: string
  outcome: string
  side: string | null
  serve?: string
  dir?: string
  hits: Hit[]
  id?: string
  thirdKnown?: boolean
}
export type Attempt = {
  match: string
  stage: string
  point: number
  contact: number
  kind: string
  result: string
  won: boolean
  cell: number
  x?: number
  depth?: number
}
export type Reply = {
  side: string
  serve: string
  flight: string
  direction: string
  cell: number
  lost: boolean
  third: string
  early: boolean
}
export type Direction = {
  side: string
  zone: string
  flight?: string
  stroke?: string
  count: number
  wins: number
}
type Counts = { seconds: number[]; entries: number[] }
export type Role = Counts & { points: number; tracked: number; matches: number }
type Roles = { serving: Role; returning: Role }
export type Movement = {
  heat: Record<string, number>
  sprints: Sprint[]
  peaks: Record<number, [number, number]>
  zones: Counts
  team: Roles
  personal: Roles
}
export type Sample = {
  id: string
  stage: string
  slot: number
  rallies: Rally[]
  movement?: Movement
  partial?: boolean
}
export type Pattern = { match: string; point: number; type: Shot; side?: string; won: boolean; cell: number }

export function contactZone(xy?: number[]) {
  if (!xy || xy.length !== 2 || !xy.every((v) => Number.isFinite(v) && v >= 0 && v <= 10)) return -1
  const [x, y] = xy
  return (y < 4 ? 0 : y < 7 ? 3 : 6) + Math.min(2, Math.floor((x * 3) / 10))
}
function bucket(): Role {
  return { seconds: [0, 0, 0], entries: [0, 0, 0], points: 0, tracked: 0, matches: 0 }
}
function addCounts(out: Counts, value: Counts) {
  for (const k of ['seconds', 'entries'] as const) for (let i = 0; i < 3; i++) out[k][i] += value[k][i]
}
function movementSummary(samples: Sample[]) {
  const result: Movement & { matches: number } = {
    matches: 0,
    heat: {},
    sprints: [],
    peaks: {},
    zones: bucket(),
    team: { serving: bucket(), returning: bucket() },
    personal: { serving: bucket(), returning: bucket() },
  }
  for (const { movement: m } of samples) {
    if (!m || !Object.values(m.heat).some((n) => n > 0)) continue
    result.matches++
    for (const [key, n] of Object.entries(m.heat)) result.heat[key] = (result.heat[key] ?? 0) + n
    for (const [key, pair] of Object.entries(m.peaks)) {
      const old = result.peaks[Number(key)] ?? [0, 0]
      result.peaks[Number(key)] = [Math.max(old[0], pair[0]), Math.max(old[1], pair[1])]
    }
    result.sprints.push(...m.sprints)
    addCounts(result.zones, m.zones)
    for (const group of ['team', 'personal'] as const)
      for (const role of ['serving', 'returning'] as const) {
        const target = result[group][role],
          source = m[group][role]
        addCounts(target, source)
        for (const field of ['matches', 'tracked', 'points'] as const) target[field] += source[field]
      }
  }
  return result
}
function addDirection(
  rows: Direction[],
  won: boolean,
  side: string,
  zone: string,
  flight?: string,
  stroke?: string,
) {
  let row = rows.find((p) => p.side === side && p.zone === zone && p.flight === flight && p.stroke === stroke)
  if (!row) {
    row = { side, zone, flight, stroke, count: 0, wins: 0 }
    rows.push(row)
  }
  row.count++
  if (won) row.wins++
}
// A counter-winner or opponent error must immediately follow the smash.
export function smashOutcome(outcome: string, remaining: number, hitter: number, next?: number) {
  if (!remaining) return outcome === 'winner' ? 'winner' : 'error'
  if (remaining === 1 && next != null && Math.floor(next / 2) !== Math.floor(hitter / 2)) {
    return outcome === 'winner' ? 'counter' : 'created'
  }
  return 'continued'
}

export function isProfilePoint(p: Rally) {
  return ['a', 'b'].includes(p.winner) && ['winner', 'forced', 'unforced'].includes(p.outcome)
}

export function summarizeProfile(samples: Sample[]) {
  const attempts: Attempt[] = [],
    replies: Reply[] = [],
    serve: Direction[] = [],
    returns: Direction[] = [],
    patterns: Pattern[] = []
  for (const { id: match, slot, rallies, stage } of samples) {
    for (const p of rallies) {
      if (!isProfilePoint(p)) continue
      const won = p.winner === (slot < 2 ? 'a' : 'b')
      const reply = p.hits.find((h) => h.shot === 'return')
      if (p.server === slot && p.side) {
        addDirection(serve, won, p.side, p.serve ?? 'unknown')
        if (reply) {
          const third = p.thirdKnown === false ? undefined : p.hits[p.hits.indexOf(reply) + 1]
          const known = third && Math.floor(third.slot / 2) === Math.floor(slot / 2)
          replies.push({
            side: p.side,
            serve: p.serve ?? 'unknown',
            flight: reply.flight ?? 'unknown',
            direction: p.dir ?? 'unknown',
            lost: !won,
            cell: known ? contactZone(third.xy) : -1,
            third: known ? (third.slot === slot ? 'Player' : 'Partner') : 'none',
            early: !won && p.thirdKnown !== false && p.hits.indexOf(reply) >= p.hits.length - 2,
          })
        }
      }
      if (reply?.slot === slot)
        addDirection(returns, won, p.side ?? 'unknown', p.dir ?? 'unknown', reply.flight, reply.side)
      p.hits.forEach((h, j) => {
        if (h.slot !== slot || !h.shot || h.shot === 'serve' || !Object.hasOwn(shots, h.shot)) return
        const c = contactZone(h.xy),
          x = h.xy?.[0],
          depth = h.xy?.[1]
        patterns.push({
          match,
          point: p.n,
          type: h.shot as Shot,
          side: h.side,
          won,
          cell: c < 0 ? -1 : Math.min(9, Math.floor(depth!)) * 10 + Math.min(9, Math.floor(x!)),
        })
        if (h.shot !== 'smash') return
        const result = smashOutcome(p.outcome, p.hits.length - j - 1, slot, p.hits[j + 1]?.slot)
        attempts.push({
          match,
          stage,
          point: p.n,
          contact: j + 1,
          kind: h.kind ?? 'unknown',
          result,
          won,
          cell: c,
          ...(c < 0 ? {} : { x, depth }),
        })
      })
    }
  }
  return {
    matches: samples.length,
    partialMatches: samples.filter((p) => p.partial).length,
    serve,
    return: returns,
    attempts,
    replies,
    patterns,
    movement: movementSummary(samples),
  }
}
export type Analysis = ReturnType<typeof summarizeProfile>
