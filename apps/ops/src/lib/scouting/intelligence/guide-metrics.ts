import type { Facts } from './guide-facts'
import { rallyLength } from './rally-length'
import { shots } from '../shots'

type Scope = 'ends' | 'shots' | 'score' | 'clock' | 'court' | 'paths' | 'target'
type Unit = 'count' | '%' | 'pp' | '×' | 'm' | 'm/s' | 'min' | 'shots' | 'rate'
type Spec = {
  label: string
  scope: Scope
  unit: Unit
  help: string
  rule: string
  read: (f: Facts) => readonly number[]
}
const spec = (
  label: string,
  scope: Scope,
  unit: Unit,
  help: string,
  rule: string,
  read: Spec['read'],
): Spec => ({ label, scope, unit, help, rule, read })
// A numerator alone is a count. Two pairs are a percentage-point difference.
export const guide = {
  M01: spec(
    'Production',
    'ends',
    'count',
    'Points finished by this player. Match detail counts each finish once, including assisted winners.',
    'Winners + forced errors drawn. Assists and pressure weights affect Player Impact only.',
    (f) => [f.production],
  ),
  M02: spec(
    'Net impact',
    'ends',
    'count',
    'The player’s scoring contribution after their unforced errors.',
    'Production − own unforced errors. No pressure weights or assist credits from v1.5.',
    (f) => [f.production - f.ue],
  ),
  M03: spec(
    'Finishes / error',
    'ends',
    '×',
    'Offensive efficiency. How many finishes per individual error?',
    'Production ÷ own forced and unforced errors combined.',
    (f) => [f.production, f.errors],
  ),
  M04: spec(
    'Pair share',
    'ends',
    '%',
    'Share of the pair’s offensive production.',
    'Individual finishes ÷ finishes by both partners on the same points.',
    (f) => [f.production, f.pairProduction],
  ),
  M05: spec(
    'Finishes / 100 shots',
    'shots',
    'rate',
    'Production per 100 own shots, including valid serves.',
    '100 × (winners + forced errors drawn) ÷ own shots.',
    (f) => [f.finishes, f.own],
  ),
  M06: spec(
    'Winners / 100 shots',
    'shots',
    'rate',
    'How often a player hits a winner. The classic column uses match points.',
    '100 × winners ÷ own shots.',
    (f) => [f.direct, f.own],
  ),
  M07: spec(
    'Drawn / 100 shots',
    'shots',
    'rate',
    'Forced errors drawn per 100 own shots.',
    '100 × credited forcing shots ÷ own shots.',
    (f) => [f.drawn, f.own],
  ),
  M08: spec(
    'Errors / 100 shots',
    'shots',
    'rate',
    'Individual errors per 100 own shots.',
    '100 × (forced + unforced errors committed) ÷ own shots.',
    (f) => [f.misses, f.own],
  ),
  M09: spec(
    'Net / 100 shots',
    'shots',
    'rate',
    'Net impact per 100 own shots. Negative values mean more misses than finishes.',
    '100 × (production − unforced errors) ÷ own shots.',
    (f) => [f.finishes - f.unforced, f.own],
  ),
  M10: spec(
    'Manual assists',
    'shots',
    'count',
    'The partner finished the point on the pair’s next contact.',
    'Count the team shot before a partner winner or forcing shot, with one intervening opponent contact. Saved assist tags stay separate.',
    (f) => [f.sequence],
  ),
  M11: spec(
    'Manual assists / 100',
    'shots',
    'rate',
    'Manual M10 assists per 100 own shots, including forced errors.',
    '100 × manual assists ÷ own shots.',
    (f) => [f.sequence, f.own],
  ),
  M12: spec(
    'Shots / rally',
    'shots',
    'shots',
    'Average rally length including the valid serve as shot one.',
    'All four players’ contacts ÷ complete rallies. First faults are excluded.',
    (f) => [f.contacts, f.complete],
  ),
  M13: spec(
    'Won · 5–9 shots',
    'shots',
    '%',
    'Pair win rate by rally length. The column compares five-to-nine-shot rallies.',
    'Pair wins in the band ÷ points in that band. Other bands appear below.',
    (f) => [f.b1W, f.b1],
  ),
  M15: spec(
    'Gap · 5–9 shots',
    'shots',
    'pp',
    'Relative pair win rate by length.',
    'Win rate on 5–9 shots − overall rate on the same complete rallies.',
    (f) => [f.b1W, f.b1, f.completeW, f.complete],
  ),
  M16: spec(
    'Winners · 5–9',
    'shots',
    '%',
    'How points ended. Share of five-to-nine-shot points won by a direct winner.',
    'Pair winners ÷ points in this band. All six endings appear below.',
    (f) => [f.b1winner1, f.b1],
  ),
  M17: spec(
    'Shots / min',
    'clock',
    'min',
    'Rally pace across all four players.',
    '60 × contacts ÷ active seconds from valid serve to logged end. Pauses between points are excluded.',
    (f) => [f.timedShots, f.seconds],
  ),
  M19: spec(
    'Shot share',
    'shots',
    '%',
    'Share of pair shots played by this player.',
    'Own shots ÷ both partners’ shots. A larger share does not establish better play.',
    (f) => [f.own, f.pairShots],
  ),
  M21: spec(
    'Target share',
    'target',
    '%',
    'Opponent targeted. Intended targets are not recorded.',
    'Needs a verified target on each shot. The next hitter may have crossed over.',
    () => [],
  ),
  M22: spec(
    'Net time',
    'court',
    '%',
    'Net occupation (0–4 m) while all four players are tracked. The movement chart uses the player’s own mapped time.',
    'Net seconds ÷ shared observed seconds. Transition is over 4 and under 7 m. Back is 7–10 m.',
    (f) => [f.net, f.obs],
  ),
  M23: spec(
    'Won at net',
    'court',
    '%',
    'Pair win rate by the player’s closing position.',
    'Wins with the player at the net on final contact ÷ all such points.',
    (f) => [f.endnetW, f.endnet],
  ),
  M25: spec(
    'Net advantage',
    'court',
    'pp',
    'Territorial balance. Positive means the pair spent more time near the net.',
    'Pair net-time share − opponent share on simultaneous observations.',
    (f) => [f.teamNet, 2 * f.obs, f.otherNet, 2 * f.obs],
  ),
  M27: spec(
    'Pair width',
    'court',
    'm',
    'Average lateral separation between partners.',
    'Sum of horizontal gaps weighted by observed time ÷ observed seconds.',
    (f) => [f.width, f.obs],
  ),
  M28: spec(
    'Depth gap',
    'court',
    'm',
    'Pair depth. Average front-to-back separation between partners.',
    'Sum of absolute depth gaps weighted by time ÷ observed seconds.',
    (f) => [f.depth, f.obs],
  ),
  M29: spec(
    'Partner gap',
    'court',
    'm',
    'Distance between partners in any direction.',
    'Time-weighted straight-line separation ÷ observed seconds.',
    (f) => [f.dist, f.obs],
  ),
  M30: spec(
    'Won · 3–<5 m',
    'court',
    '%',
    'Win rate by partner spacing at final contact.',
    'Pair wins when 3 to under 5 m apart ÷ points with that spacing.',
    (f) => [f.sep1W, f.sep1],
  ),
  M31: spec(
    'Transitions',
    'paths',
    'count',
    'Zone transitions confirmed through a subsequent own-team contact.',
    'Count each confirmed change. The existing half-second entry count uses another rule.',
    (f) => [f.changes],
  ),
  M32: spec(
    'Won after switch',
    'paths',
    '%',
    'Pair win rate after a full transition.',
    'Wins after a direct net ↔ back change ÷ points with that change. Each point counts once.',
    (f) => [f.switchW, f.switchP],
  ),
  M33: spec(
    'Zone recoveries',
    'paths',
    'count',
    'Returns to the original zone following a confirmed departure.',
    'Count confirmed A → B → A sequences. Overlapping returns can occur in one rally.',
    (f) => [f.rec],
  ),
  M35: spec(
    'Distance / point',
    'paths',
    'm',
    'Average player distance per fully tracked rally.',
    'Player path length ÷ eligible points. Short rallies are overrepresented.',
    (f) => [f.metres, f.full],
  ),
  M36: spec(
    'Pair wins / 100 m',
    'paths',
    'rate',
    'Pair points won per 100 metres travelled by both partners on fully tracked rallies.',
    '100 × pair wins ÷ combined partner metres, including distance on points lost.',
    (f) => [f.fullW, f.teamMetres],
  ),
  M37: spec(
    'Distance / shot',
    'paths',
    'm',
    'How far a player moved per own shot.',
    'Player metres ÷ own shots in the same complete paths.',
    (f) => [f.metres, f.fullH],
  ),
  M38: spec(
    'Finishes / 100 m',
    'paths',
    'rate',
    'Offensive output per 100 metres.',
    '100 × individual production ÷ player metres on the same rallies.',
    (f) => [f.fullO, f.metres],
  ),
  M40: spec(
    'Travel gap',
    'paths',
    'm',
    'Movement differential. Positive means opponents travelled farther.',
    'Both opponents’ metres − both partners’ metres on the same rallies.',
    (f) => [f.otherMetres - f.teamMetres],
  ),
  M41: spec(
    'Reply travel',
    'court',
    'm',
    'Opponent movement before the next reply to this player.',
    'Total opponent-pair metres ÷ continuously tracked reply intervals. Unanswered shots are excluded.',
    (f) => [f.respM + f.partM, f.replyOK],
  ),
  M42: spec(
    'Intensity',
    'paths',
    'm/s',
    'Movement intensity over observed active time.',
    'Player metres ÷ active seconds on uninterrupted paths.',
    (f) => [f.metres, f.fullT],
  ),
  M43: spec(
    'Finishes / min',
    'clock',
    'min',
    'Offensive production per active minute.',
    '60 × individual finishes ÷ active seconds, from valid serve to point end.',
    (f) => [f.timedFinishes, f.seconds],
  ),
  M44: spec(
    'Clutch won',
    'score',
    '%',
    'Pair win rate on break, tie-break, set or match points.',
    'Clutch wins ÷ distinct clutch points. Overlaps count once. A Star Point alone does not qualify.',
    (f) => [f.clutchW, f.clutch],
  ),
  M45: spec(
    'Clutch net / 100',
    'ends',
    'rate',
    'Individual net impact per 100 classified clutch points.',
    '100 × (clutch production − clutch unforced errors) ÷ classified clutch points.',
    (f) => [f.pressureNet, f.pressureN],
  ),
  M47: spec(
    'After loss',
    'score',
    '%',
    'Next-point performance after the pair loses a point.',
    'Next points won ÷ opportunities after a loss. The sequence resets each match.',
    (f) => [f.afterLossW, f.afterLoss],
  ),
  M49: spec(
    'Serving won',
    'score',
    '%',
    'Serve and return performance by pair role.',
    'Points won when either partner serves ÷ known pair service points. Unknown servers are excluded.',
    (f) => [f.servingW, f.serving],
  ),
  M52: spec(
    'Net at shot 3',
    'court',
    '%',
    'Opening positions. Both serving partners at the net at the third contact.',
    'Both at the net at shot three ÷ located third contacts when serving. No earlier arrival is inferred.',
    (f) => [f.contact3SN, f.contact3S],
  ),
  M53: spec(
    'Smash share',
    'shots',
    '%',
    'Production by shot type. Share of individual finishes from smashes.',
    'Smash winners and forcing smashes ÷ all offensive finishes.',
    (f) => [f.made_smash, f.finishes],
  ),
  M54: spec(
    'Smash finishes',
    'shots',
    '%',
    'Shot effectiveness. How often a smash finishes the point immediately.',
    'Smash winners and forced errors drawn ÷ smash attempts. Repeated attempts count separately.',
    (f) => [f.made_smash, f.shot_smash],
  ),
  M56: spec(
    'Mapped finishes',
    'court',
    '%',
    'Smash effectiveness by position, measured at contact facing the net.',
    'Winners and forced errors drawn ÷ located smashes. Zone rates use only their own attempts.',
    (f) => [f.smO, f.smH],
  ),
}
export type GuideKey = keyof typeof guide
export const guideKeys = Object.keys(guide) as GuideKey[]
export const isGuide = (key: string): key is GuideKey => Object.hasOwn(guide, key)
export const guideSets: Record<string, GuideKey[]> = {
  Finishing: ['M01', 'M02', 'M03', 'M04', 'M10', 'M19'],
  'Per 100 shots': ['M05', 'M06', 'M07', 'M08', 'M09', 'M11'],
  Rallies: ['M12', 'M13', 'M15', 'M16', 'M17', 'M43'],
  'Court position': ['M22', 'M23', 'M25', 'M27', 'M28', 'M29', 'M30'],
  Transitions: ['M31', 'M32', 'M33', 'M40', 'M41'],
  Movement: ['M35', 'M36', 'M37', 'M38', 'M42'],
  Clutch: ['M44', 'M45', 'M47', 'M49', 'M52'],
  'Shot outcomes': ['M53', 'M54', 'M56', 'M21'],
}
export const trackingNote = 'Pending validation · Only eligible matches with tracking data contribute.'
export const tracking = (k: GuideKey) => ['court', 'paths'].includes(guide[k].scope)
export const trackingKeys = guideKeys.filter(tracking)
const fact = (raw: Facts) => new Proxy(raw, { get: (o, k: string) => o[k] ?? 0 })
const n = (v: number) => v.toLocaleString('en', { maximumFractionDigits: 2 })
const pct = (x: number, y: number) => (y ? ((100 * x) / y).toFixed(1) + '%' : '—')
// Use the available opportunities for each metric, including unmapped attempts.
// The three contacts required for M52 must be on the player's own service points.
export function trackingCoverage(k: GuideKey, raw?: Facts) {
  if (!tracking(k)) return
  if (!raw?.pilotMatches) return 'No eligible tracking for this selection.'
  const f = fact(raw)
  function sample(a: number, b: number, unit: string) {
    return b > 0 ? n(a) + ' / ' + n(b) + ' ' + unit + ' · ' + pct(a, b) : 'No eligible ' + unit
  }
  if (guide[k].scope === 'paths') return sample(f.full, f.pilotPoints, 'complete rallies')
  switch (k) {
    case 'M23':
    case 'M30':
      return sample(f.last, f.pilotPoints, 'final contacts located')
    case 'M41':
      return sample(f.replyOK, f.reply, 'replies tracked')
    case 'M52':
      return raw.thirdOnServe == null
        ? n(f.contact3S) + ' serving third shots located'
        : sample(f.contact3S, f.thirdOnServe, 'serving third shots located')
    case 'M56':
      return sample(f.smH, f.shot_smash_H, 'smashes located')
    default:
      return sample(f.obs, f.pilotSeconds, 'active seconds tracked')
  }
}
export function guideValue(k: GuideKey, raw?: Facts) {
  if (!raw) return null
  const f = fact(raw),
    s = guide[k],
    [a, b, c, d] = s.read(f)
  if (
    !{
      ends: f.classified,
      score: f.points,
      shots: f.complete,
      clock: f.timed,
      court: f.pilotPoints,
      paths: f.full,
      target: 0,
    }[s.scope]
  )
    return null
  if (b === undefined) return a
  if (!b || d === 0) return null
  return (a / b - (d ? c / d : 0)) * scale(s.unit)
}
function scale(unit: Unit) {
  return unit === 'min' ? 60 : ['rate', '%', 'pp'].includes(unit) ? 100 : 1
}
// Use integer tenths and distribute any remaining tenth to the larger
// fractional remainder. Raw values remain unchanged for sorting and rules.
function finishTenths(f: Facts) {
  const { own, direct, drawn, finishes } = f
  if (!(own > 0) || direct + drawn !== finishes) return
  const total = Math.round(finishes * 1000 / own)
  const w = Math.floor(direct * 1000 / own)
  const d = Math.floor(drawn * 1000 / own)
  const left = total - w - d
  const winnersFirst = (direct * 1000) % own >= (drawn * 1000) % own
  const winners = w + Number(left === 2 || (left === 1 && winnersFirst))
  return { M05: total, M06: winners, M07: total - winners }
}
export function displayGuide(k: GuideKey, v: number, raw?: Facts) {
  if (raw && (k === 'M05' || k === 'M06' || k === 'M07')) {
    const parts = finishTenths(raw)
    if (parts) return (parts[k] / 10).toFixed(1)
  }
  const u = guide[k].unit
  return (
    (u === 'count' ? n(v) : v.toFixed(u === '×' || u === 'm/s' || u === 'shots' ? 2 : 1)) +
    (({ '%': '%', pp: ' pp', m: ' m', 'm/s': ' m/s', '×': '×' } as Record<string, string>)[u] ?? '')
  )
}

export function guideDetails(k: GuideKey, raw?: Facts) {
  const f = fact(raw ?? {}),
    spec = guide[k],
    value = guideValue(k, raw)
  const [a, b, c, d] = spec.read(f)
  const breakdown: string[][] = []
  const add = (name: string, amount: string) => breakdown.push([name, amount])
  const split = (name: string, num: number, den: number) =>
    add(name, den ? n(num) + ' / ' + n(den) + ' · ' + pct(num, den) : '—')
  const count = (name: string, num: number) => add(name, n(num))
  const part = (x: number, y: number) => n(x) + ' ÷ ' + n(y)
  let calc =
    value === null
      ? ''
      : d
        ? '(' + part(a, b) + ' − ' + part(c, d) + ') × 100'
        : b
          ? part(a, b) + (scale(spec.unit) === 1 ? '' : ' × ' + scale(spec.unit))
          : ''
  if (value !== null && (k === 'M05' || k === 'M06' || k === 'M07')) {
    const parts = finishTenths(f)
    if (parts) {
      add('Winners + drawn', (parts.M06 / 10).toFixed(1) + ' + ' + (parts.M07 / 10).toFixed(1) + ' = ' + (parts.M05 / 10).toFixed(1))
      if (displayGuide(k, value, raw) !== displayGuide(k, value)) {
        calc += ' ≈ ' + value.toFixed(3) + ' · balanced rounding'
      }
    }
  }
  if (k === 'M01') calc = n(f.winners) + ' + ' + n(f.created)
  if (k === 'M02') calc = n(f.production) + ' − ' + n(f.ue)
  const scope = {
    score: n(f.points) + ' recorded points',
    ends: n(f.classified) + ' / ' + n(f.points) + ' endings classified',
    shots: n(f.own) + ' own shots · ' + n(f.complete) + ' / ' + n(f.points) + ' complete rallies',
    clock: n(f.timed) + ' timed rallies · ' + n(f.seconds / 60) + ' active min',
    court:
      n(f.pilotMatches) +
      (f.pilotMatches === 1 ? ' tracked match · ' : ' tracked matches · ') +
      n(f.pilotPoints) +
      ' points',
    paths: n(f.full) + ' / ' + n(f.pilotPoints) + ' rallies fully tracked',
    target: 'Requires explicit intended-target data',
  }[spec.scope]
  const empty =
    spec.scope === 'target'
      ? 'Target unavailable'
      : tracking(k) && !f.pilotMatches
        ? 'No eligible tracking for this selection'
        : tracking(k)
          ? 'No eligible sample'
          : !f.points
            ? 'No published points'
            : !f.complete && spec.scope === 'shots'
              ? 'No complete shot sequences'
              : 'No eligible sample'
  if (
    value !== null ||
    (['M13', 'M15', 'M16', 'M53', 'M54'].includes(k) && f.complete) ||
    (['M47', 'M49'].includes(k) && f.points) ||
    (k === 'M52' && f.pilotPoints)
  )
    switch (k) {
      case 'M01':
      case 'M02':
      case 'M03':
      case 'M04':
        count('Winners', f.winners)
        count('Forced errors drawn', f.created)
        count('Unforced errors', f.ue)
        count('Forced errors committed', f.errors - f.ue)
        if (k === 'M03') add('Per unforced error', f.ue ? (f.production / f.ue).toFixed(2) + '×' : '—')
        if (k === 'M04') count('Partner finishes', f.pairProduction - f.production)
        break
      case 'M10':
      case 'M11':
        count('Manual assists', f.sequence)
        count('Own shots', f.own)
        break
      case 'M05':
      case 'M06':
      case 'M07':
      case 'M08':
      case 'M09':
        count('Winners', f.direct)
        count('Forced errors drawn', f.drawn)
        count('Own forced errors', f.misses - f.unforced)
        count('Own unforced errors', f.unforced)
        if (k === 'M06') {
          for (const band of rallyLength(raw) ?? []) {
            add(band.label + ' shots', band.winnersPer100 === null
              ? '—'
              : n(band.direct) + ' / ' + n(band.own) + ' · ' + band.winnersPer100.toFixed(1) + ' per 100')
          }
        }
        break
      case 'M12':
      case 'M13':
      case 'M15':
        ;['0–4', '5–9', '10–14', '15–19', '20+'].forEach((l, i) =>
          split('Won · ' + l + ' shots', f['b' + i + 'W'], f['b' + i]),
        )
        split('Won · all lengths', f.completeW, f.complete)
        break
      case 'M16':
        for (const v of [1, 0])
          for (const [x, l] of [
            ['winner', 'winner'],
            ['forced', 'forced miss'],
            ['unforced', 'unforced miss'],
          ])
            count((v ? 'Won · ' : 'Lost · ') + l, f['b1' + x + v])
        break
      case 'M19':
        count('Own shots', f.own)
        count('Partner shots', f.pairShots - f.own)
        add('Partner gap', (Math.abs((2 * f.own) / f.pairShots - 1) * 100).toFixed(1) + ' pp')
        break
      case 'M22':
        add('Serving · net', pct(f.Snet, f.obsS))
        add('Returning · net', pct(f.Rnet, f.obsR))
        add('Transition', pct(f.mid, f.obs))
        add('Back', pct(f.back, f.obs))
        break
      case 'M23':
      case 'M30':
        split('Points won', a, b)
        break
      case 'M25':
        add('Pair time at net', pct(f.teamNet, 2 * f.obs))
        add('Opponents at net', pct(f.otherNet, 2 * f.obs))
        break
      case 'M31':
      case 'M32':
      case 'M33':
        count('Direct net ↔ back', f.switch)
        split('Won after switch', f.switchW, f.switchP)
        split('Won after recovery', f.recW, f.recP)
        break
      case 'M40':
        add('Own pair', n(f.teamMetres) + ' m')
        add('Opponents', n(f.otherMetres) + ' m')
        break
      case 'M41':
        add('Replying player', n(f.respM / f.replyOK) + ' m')
        add('Partner', n(f.partM / f.replyOK) + ' m')
        break
      case 'M44':
      case 'M45':
        split('Clutch wins', f.clutchW, f.clutch)
        split('Ordinary wins', f.regularW, f.regular)
        count('Classified clutch points', f.pressureN)
        break
      case 'M47':
        split('After a loss', f.afterLossW, f.afterLoss)
        split('After a win', f.afterWinW, f.afterWin)
        break
      case 'M49':
        split('Pair serving', f.servingW, f.serving)
        split('Pair returning', f.returningW, f.returning)
        split('Player serving', f.serveW, f.serve)
        split('After a logged first fault', f.secondW, f.second)
        break
      case 'M52':
        for (let i = 1; i <= 6; i++)
          split('Serving · shot ' + i, f['contact' + i + 'SN'], f['contact' + i + 'S'])
        break
      case 'M53':
      case 'M54':
        for (const [id, label] of Object.entries(shots)
          .filter(([id]) => f['shot_' + id] > 0)
          .sort(([a], [b]) => f['shot_' + b] - f['shot_' + a])
          .slice(0, 6))
          split(label, f['made_' + id], k === 'M53' ? f.finishes : f['shot_' + id])
        break
      case 'M56':
        for (const [id, l] of [
          ['front', '0–2 m'],
          ['net', '>2–4 m'],
          ['mid', '>4–<7 m'],
          ['back', '7–10 m'],
        ]) {
          const pair = ['L', 'R'].map((s) => {
            const key = 'sm' + id + s
            return f[key + 'H'] ? n(f[key + 'O']) + '/' + n(f[key + 'H']) : '—'
          })
          add(l + ' · left / right', pair.join('  ·  '))
        }
        break
      default:
        if (spec.scope === 'paths') {
          if (k === 'M36') add('Pair travel', n(f.teamMetres) + ' m')
          else add('Travel', n(f.metres) + ' m')
          add('Active time', n(f.fullT) + ' s')
        }
    }
  return {
    coverage: trackingCoverage(k, raw),
    calc: value === null ? '' : calc,
    breakdown,
    scope,
    empty,
    result: value === null ? '—' : displayGuide(k, value, raw),
  }
}
