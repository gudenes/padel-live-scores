import { isClutchPoint } from './methodology'
import type { TimelinePoint } from './tracking'
import type { RallySummary } from './rally-summary'

type RecapInput = {
  points: TimelinePoint[]
  players: { name: string }[]
  stats: { winners: number }[]
  summary: RallySummary | null
  partial: boolean
  fullMatch: boolean
  finished: boolean
}

// Read only the current report scope. No research reports, network calls or stored prose.
export function matchRecap({ points, players, stats, summary, partial, fullMatch, finished }: RecapInput) {
  if (!points.length || players.length !== 4) return []
  const names = players.map((p) => p.name.trim().split(/\s+/).at(-1))
  const pair = (side: 'a' | 'b') =>
    side === 'a' ? names[0] + ' and ' + names[1] : names[2] + ' and ' + names[3]
  const lines: string[] = []
  const breaks = points.filter((p) => p.breakConverted)
  const end = points.at(-1)!
  const complete =
    !partial &&
    (fullMatch ? finished : end.after.phase === 'finished' || end.after.sets.length > end.before.sets.length)
  if (breaks.length === 1) {
    const p = breaks[0]
    const score = p.before.sets.at(-1)!
    const other = p.winner === 'a' ? 'b' : 'a'
    const where = fullMatch ? ' in Set ' + p.before.sets.length : ''
    lines.push(
      pair(p.winner) +
        ' broke at ' +
        score[p.winner] +
        '–' +
        score[other] +
        where +
        (complete ? ', the only break of the ' + (fullMatch ? 'match' : 'set') : '') +
        '.',
    )
  } else if (breaks.length > 1) {
    const a = breaks.filter((p) => p.winner === 'a').length
    const b = breaks.length - a
    if (!a || !b) lines.push(pair(a ? 'a' : 'b') + ' made all ' + breaks.length + ' recorded breaks.')
    else
      lines.push(
        pair('a') +
          ' broke serve ' +
          (a === 1 ? 'once' : a + ' times') +
          ', and ' +
          pair('b') +
          ' broke ' +
          (b === 1 ? 'once' : b + ' times') +
          '.',
      )
  } else if (complete && points.some((p) => p.before.phase === 'playing')) {
    const chances = points.filter((p) => p.breakPoint)
    const a = chances.filter((p) => p.breakPoint === 'b').length
    const b = chances.length - a
    if (a && b)
      lines.push(
        'Both pairs held serve. ' +
          pair('a') +
          ' saved ' +
          a +
          ' break ' +
          (a === 1 ? 'point' : 'points') +
          ' and ' +
          pair('b') +
          ' saved ' +
          b +
          '.',
      )
    else if (a || b)
      lines.push(
        pair(a ? 'a' : 'b') +
          ' saved ' +
          (chances.length === 1 ? 'the only break point' : 'all ' + chances.length + ' break points') +
          '.',
      )
    else lines.push('Neither pair faced a break point.')
  }

  const tiebreaks = points.filter(
    (p) =>
      (p.before.phase === 'tiebreak' || p.before.phase === 'super-tiebreak') &&
      (p.after.phase !== p.before.phase || p.after.sets.length !== p.before.sets.length),
  )
  const last = tiebreaks.at(-1)
  if (last) {
    const score = last.before.currentGame
    const other = last.winner === 'a' ? 'b' : 'a'
    const title =
      last.before.phase === 'super-tiebreak'
        ? 'match tiebreak'
        : 'Set ' + last.before.sets.length + ' tiebreak'
    if (typeof score[last.winner] === 'number' && typeof score[other] === 'number') {
      lines.push(
        pair(last.winner) +
          ' won the ' +
          title +
          ' ' +
          (Number(score[last.winner]) + 1) +
          '–' +
          score[other] +
          (last.after.phase === 'finished' ? ' to close out the match.' : '.'),
      )
    }
  } else {
    const pressure = points.filter(isClutchPoint)
    const a = pressure.filter((p) => p.winner === 'a').length
    if (pressure.length >= 3 && 2 * a !== pressure.length) {
      lines.push(
        pair(2 * a > pressure.length ? 'a' : 'b') +
          ' won ' +
          Math.max(a, pressure.length - a) +
          ' of ' +
          pressure.length +
          ' clutch points.',
      )
    }
  }

  const winners = stats.map((p) => p.winners)
  const best = Math.max(...winners)
  const i = winners.indexOf(best)
  if (best > 0 && i === winners.lastIndexOf(best)) {
    const pairTotal = best + winners[i % 2 === 0 ? i + 1 : i - 1]
    lines.push(
      names[i] +
        (pairTotal === 1
          ? ' hit the pair’s only recorded winner.'
          : ' hit ' + best + ' of the pair’s ' + pairTotal + (partial ? ' recorded' : '') + ' winners.'),
    )
  } else if (best > 0) {
    const leaders = names.filter((_, idx) => winners[idx] === best)
    lines.push(
      leaders.join(' and ') + ' tied with ' + best + (best === 1 ? ' winner' : ' winners') + ' each.',
    )
  }

  if (summary && summary.complete > 1) {
    const most = Math.max(...summary.bands)
    const band = summary.bands.indexOf(most)
    if (band === summary.bands.lastIndexOf(most)) {
      const range = ['1–4', '5–9', '10–14', '15–19', '20 or more'][band]
      lines.push(
        most +
          ' of ' +
          summary.complete +
          ' tracked rallies lasted ' +
          range +
          ' shots (' +
          Math.round((most * 100) / summary.complete) +
          '%).',
      )
    } else {
      const long = summary.bands[3] + summary.bands[4]
      lines.push(long + ' of ' + summary.complete + ' tracked rallies lasted at least 15 shots.')
    }
  }
  if (lines.length < 3 && points.length >= 4) {
    const served = points.filter((p) => p.before.servingTeam === p.winner).length
    lines.push('Servers won ' + served + ' of ' + points.length + ' observed points.')
  }
  return lines
}
