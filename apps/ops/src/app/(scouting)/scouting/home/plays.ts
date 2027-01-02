import { playContext } from '@/lib/scouting/intelligence/player-tactics'
import { profileRallies, type WithRallies } from '@/lib/scouting/intelligence/profile-rallies'
import type { Match } from '@/lib/scouting/intelligence/model'
import type { Rally } from '@/lib/scouting/intelligence/profile-analysis'
import { shots, type Shot } from '@/lib/scouting/shots'
import { guideDetails, trackingKeys } from '@/lib/scouting/intelligence/guide-metrics'
import type { MetricKey } from '@/lib/scouting/intelligence/player-metrics'

export type Play = {
  match: string
  tournament: string
  round: string | null
  score: string
  names: string[]
  note: string
  players: string[]
  slot: number
  winner: string | null
  measurement?: { value: string; calc: string; coverage?: string }
  point?: {
    finalOnly?: boolean
    id: string
    number: number
    steps: { slot: number; shot: string }[]
    ending: string
  }
}
export type Plays = Partial<Record<MetricKey, Play>>
const shotName = (shot?: string) => shots[shot as Shot] ?? 'Contact'
const shotWinners: Partial<Record<Shot, MetricKey>> = {
  volley: 'volley',
  lob: 'lob',
  bandeja: 'bandeja',
  vibora: 'vibora',
  bajada: 'bajada',
  wall: 'wall',
  groundstroke: 'groundstroke',
  return: 'returnWinners',
  serve: 'serve',
  drop: 'drop',
}
const misses: Partial<Record<Shot, MetricKey>> = {
  volley: 'volleyUE',
  lob: 'lobUE',
  return: 'returnUE',
  wall: 'wallUE',
}

// Select short, complete points from official Match Detail. The same chain
// validator used for the metrics supplies the eligibility and assist decisions.
export function playsFor(matches: Match[], id: string, year: string, recent: string[] = []): Plays {
  const plays: Plays = {}
  const scores = new Map<MetricKey, number>()
  for (const m of matches) {
    if (m.manual || !m.date?.startsWith(year) || m.players.length !== 4) continue
    const i = m.players.findIndex((p) => p.id === id)
    if (i < 0) continue
    const team = i < 2 ? 'a' : 'b'
    const names = m.players.map((p) => p.name.split(' ').at(-1)!)
    const who = names[i],
      partner = names[i ^ 1]
    const match = {
      match: m.id,
      tournament: m.tournament,
      round: m.round,
      score: m.score,
      names,
      players: m.players.map((p) => p.id),
      slot: i,
      winner: m.winner,
    }
    const won = m.winner === team
    const result = who + ' and ' + partner + (won ? ' won this match.' : ' lost this match.')
    const game = (key: MetricKey, note: string) => {
      plays[key] ??= { ...match, note }
    }
    if (recent.includes(m.id) && m.winner) game('form', result + ' This is one of the most recent results.')
    if (m.partial) game('partial', 'This report includes a partial score or an unclassified point.')
    // A verified terminal tag can illustrate a classic count even when the
    // rally fails reconciliation. A complete sequence always takes priority.
    // Never use just an ending for assist, pace or per-shot metrics.
    for (const p of m.points) {
      if (p.player !== id || !p.id || !p.number) continue
      const direct = p.outcome === 'winner',
        unforced = p.outcome === 'unforced'
      if (!direct && !unforced && p.outcome !== 'forced') continue
      const shot = p.smash ? 'smash' : (p.shot as Shot)
      if (!Object.hasOwn(shots, shot)) continue
      const keys: MetricKey[] = direct
        ? ['totalWinners', 'winners', 'balance']
        : unforced
          ? ['errors', 'unforced']
          : ['forced', 'forcedRate']
      const specific = direct ? shotWinners[shot] : unforced ? misses[shot] : undefined
      if (specific) keys.push(specific)
      if (p.smash) {
        if (direct) keys.push('smashWins', 'smash', 'smashPoints')
        else keys.push('smashErrors', 'smashErrorRate')
      }
      const ending = direct ? 'Winner' : unforced ? 'Unforced error' : 'Forced error'
      for (const key of keys)
        plays[key] ??= {
          ...match,
          note: 'The report records ' + who + '’s final shot. The full sequence could not be verified.',
          point: {
            finalOnly: true,
            id: p.id,
            number: p.number,
            ending,
            steps: [{ slot: i, shot: shotName(shot) }],
          },
        }
    }
    if (!m.winner) {
      game('inProgress', 'This session has recorded points but no match winner yet.')
      continue
    }
    if (Number.isFinite(m.impact?.[i]))
      game(
        'impact',
        who +
          ' recorded ' +
          m.impact[i].toLocaleString('en-US', { maximumFractionDigits: 2 }) +
          ' Player Impact in this match. The season average gives each scouted match equal weight.',
      )
    for (const key of ['matches', 'scouted', 'winRate', 'record', won ? 'wins' : 'losses'] as const)
      game(key, result)
    if (m.durationMs) game('duration', Math.round(m.durationMs / 60000) + ' minutes of recorded match time.')
    const sets = m.score.trim().split(/\s+/)
    if (sets.length === 3)
      game('thirds', who + ' and ' + partner + (won ? ' won' : ' lost') + ' the deciding set.')
    if (sets.length && m.score) {
      const setsWon = sets.filter((set) => {
        const [a, b] = set.split('–').map(Number)
        return team === 'a' ? a > b : b > a
      }).length
      game('sets', who + ' and ' + partner + ' won ' + setsWon + ' of ' + sets.length + ' sets.')
    }
    const [a, b] = sets[0].split('–').map(Number)
    if (won && (i < 2 ? a < b : b < a))
      game('comebacks', who + ' and ' + partner + ' lost the first set and came back to win the match.')
    const tie = sets.findIndex((set) => set === '7–6' || set === '6–7')
    if (tie >= 0)
      game(
        'tiebreak',
        who +
          ' and ' +
          partner +
          (sets[tie] === (team === 'a' ? '7–6' : '6–7') ? ' won' : ' lost') +
          ' the tiebreak in set ' +
          (tie + 1) +
          '.',
      )
    if (m.guideTracking?.[i])
      for (const key of trackingKeys) {
        if (plays[key]) continue
        const details = guideDetails(key, m.guideTracking[i])
        if (details.result !== '—')
          plays[key] = {
            ...match,
            note: details.scope,
            measurement: { value: details.result, calc: details.calc, coverage: details.coverage },
          }
      }
    const rallies = (m.tactics as WithRallies | undefined)?.[profileRallies] ?? []
    const context = m.tactics?.[playContext]
    if (!context) continue
    for (const r of rallies) {
      const p = m.points[r.n - 1],
        tags = r.id ? context.get(r.id) : undefined
      if (!tags || !p || p.id !== r.id || p.number !== r.n) continue
      const hits = r.hits,
        last = hits.at(-1),
        length = hits.length
      if (!last || !hits.some((h) => h.slot === i)) continue
      const direct = p.outcome === 'winner',
        forced = p.outcome === 'forced'
      const win = p.winner === team,
        own = last.slot === i
      const maker = direct ? last : forced ? hits.at(-2) : undefined
      const made = maker?.slot === i
      const score = Math.abs(length - 6) + (m.round === 'Final' ? 0 : 2) + (length < 3 ? 4 : 0)
      const ending = direct ? 'Winner' : forced ? 'Forced error' : 'Unforced error'
      const finish =
        names[last.slot] +
        ' ' +
        (direct
          ? 'hits a ' + shotName(last.shot).toLowerCase() + ' winner.'
          : forced
            ? 'makes a forced error.'
            : 'makes an unforced error.')
      const outcome = who + ' and ' + partner + (win ? ' won' : ' lost') + ' this ' + length + '-shot rally.'
      const pick = (keys: MetricKey[], note: string) => {
        for (const key of keys) {
          if ((scores.get(key) ?? Infinity) <= score) continue
          scores.set(key, score)
          plays[key] = { ...match, note, point: { id: p.id, number: p.number, ending, steps: steps(r) } }
        }
      }
      const contacts = hits.filter((h) => h.slot === i).length
      const count = who + ' hit ' + contacts + ' of the ' + length + ' shots.'
      const pairContacts = hits.filter((h) => h.slot >> 1 === i >> 1).length
      pick(['M19'], who + ' took ' + contacts + ' of the pair’s ' + pairContacts + ' shots in this rally.')
      pick(['M12', 'points', 'pointRate', 'rallies', 'assistMatches'], count + ' ' + outcome)
      if (tags.seconds)
        pick(['M17'], length + ' shots in ' + tags.seconds.toFixed(1) + ' seconds of active play.')
      if (length >= 5 && length <= 9 && win) {
        pick(['M13', 'M15'], outcome + ' It counts as one win in the 5–9 shot range.')
        if (direct)
          pick(['M16'], finish + ' This counts as a direct winner for the pair in the 5–9 shot range.')
      }
      if (win && r.server >> 1 === i >> 1) pick(['M49'], names[r.server] + ' served. ' + outcome)
      if (win && r.n > 1 && m.points[r.n - 2].winner !== team)
        pick(['M47'], 'After losing point ' + (r.n - 1) + ', ' + outcome)
      if (tags.clutch && win)
        pick(['M44'], 'This pressure point counts once toward the pair’s clutch win rate. ' + outcome)
      if (p.breakPoint === team) {
        pick(['chances'], who + ' and ' + partner + ' had a chance to break serve.')
        if (win) pick(['breaks'], who + ' and ' + partner + ' converted this break point.')
      } else if (p.breakPoint) {
        pick(['faced'], who + ' and ' + partner + ' faced a break point on serve.')
        if (win) pick(['saved'], who + ' and ' + partner + ' saved this break point.')
      }
      if ((tags.golden || p.star) && win)
        pick(
          ['deciders', p.star ? 'stars' : 'golden'],
          who + ' and ' + partner + ' won this ' + (p.star ? 'Star' : 'Golden') + ' Point.',
        )
      if (hits.some((h) => h.slot === i && h.shot === 'smash')) {
        const attempts = hits.filter((h) => h.slot === i && h.shot === 'smash').length
        pick(
          ['smashes', 'smashRate'],
          who +
            ' attempted ' +
            attempts +
            (attempts === 1 ? ' smash' : ' smashes') +
            ' on this point. ' +
            outcome,
        )
      }
      if (direct && tags.assistant === i) {
        const sequence =
          who +
          ' played the ' +
          shotName(hits.at(-3)?.shot).toLowerCase() +
          ' before ' +
          partner +
          ' hit the winning ' +
          shotName(last.shot).toLowerCase() +
          '.'
        pick(['sequenceAssists', 'sequencePer100'], sequence + ' That is one sequence assist.')
        if (tags.setup)
          pick(
            ['setupAssists', 'setupPer100', 'setupShare'],
            sequence + ' The review also credited ' + who + ' with creating the opening.',
          )
      }
      if (made) {
        const note = direct
          ? finish + ' This adds one winner and one finish.'
          : who +
            ' forced an error from ' +
            names[last.slot] +
            '. It counts as one finish without a direct winner.'
        pick(['M01', 'M02', 'M03', 'M04', 'M09'], note)
        pick(
          ['M05'],
          (direct
            ? finish
            : who +
              ' forced ' +
              names[last.slot] +
              ' to miss, so this finish counts as a forced error drawn.') +
            ' ' +
            count,
        )
        if (tags.clutch) pick(['M45'], note + ' It came on a clutch point.')
        if (tags.seconds) pick(['M43'], note + ' The rally lasted ' + tags.seconds.toFixed(1) + ' seconds.')
        if (forced) pick(['created', 'createdRate', 'M07'], note)
        if (maker.shot === 'smash') {
          pick(['M53', 'M54', 'smashPoints'], note + ' The smash finished the point.')
          if (forced) pick(['smashCreated'], note)
        }
      }
      if (own && direct) {
        pick(['totalWinners', 'winners', 'M06', 'balance'], finish + ' ' + count)
        const key = shotWinners[p.shot as Shot]
        if (key) pick([key], finish)
        if (p.smash) pick(['smashWins', 'smash'], finish + ' One smash attempt and one direct winner.')
        if (tags.recovery) pick(['recovery', 'recoveryRate'], finish + ' This was tagged as a recovery.')
        if (p.recovery) pick(['smashRecovery'], finish + ' This was a winning reply to a smash.')
      }
      if (own && !direct) {
        pick(
          ['M08', ...(forced ? (['forced', 'forcedRate'] as const) : (['errors', 'unforced'] as const))],
          finish + ' ' + count,
        )
        const key = misses[p.shot as Shot]
        if (!forced && key) pick([key], finish)
        if (p.smash) pick(['smashErrors', 'smashErrorRate'], finish + ' This was a smash attempt.')
      }
      if (direct && tags.recoveredByRival === i && p.recovery)
        pick(
          ['recovered', 'recoveredRate'],
          names[last.slot] + ' recovered ' + who + '’s smash for a winner.',
        )
    }
  }
  return plays
}
function steps(r: Rally) {
  return r.hits.map((h) => ({ slot: h.slot, shot: shotName(h.shot) }))
}
