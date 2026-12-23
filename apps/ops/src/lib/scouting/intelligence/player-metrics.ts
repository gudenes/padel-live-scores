import type { DirectoryExtras } from './directory-extras'
import type { Person, Summary } from './model'

export type PlayerSummary = Summary & { extra?: DirectoryExtras }
type MetricInput = {
  s: PlayerSummary
  x?: DirectoryExtras
  people: Person[]
  total: number
  recent: boolean[]
}
type Format = 'count' | 'rate' | 'decimal' | 'per100' | 'rank' | 'form' | 'record' | 'minutes'
type Goal = 'higher' | 'lower' | 'neutral'
const ratio = (a: number, b: number) => (b ? a / b : null)
const metric = (
  label: string,
  help: string,
  format: Format,
  get: (row: MetricInput) => number | null,
  goal: Goal = 'neutral',
) => ({ label, help, format, get, goal, direction: goal === 'lower' ? ('asc' as const) : ('desc' as const) })
const count = (label: string, help: string, key: keyof Summary) =>
  metric(label, help, 'count', ({ s }) => (s.matches ? s[key] : null))
const extra = (label: string, help: string, key: keyof DirectoryExtras) =>
  metric(label, help, 'count', ({ x }) => x?.[key] ?? null)
const shot = (label: string, key: keyof DirectoryExtras) =>
  metric(
    label,
    'Recorded ' + label.toLowerCase() + ' on tagged point endings. Untagged shots are excluded.',
    'count',
    ({ x }) => (x?.tagged ? x[key] : null),
  )
const per = (label: string, help: string, get: (x: DirectoryExtras) => number, goal: Goal = 'neutral') =>
  metric(
    label,
    help + ' per 100 recorded match points.',
    'per100',
    ({ s, x }) => (x ? ratio(get(x), s.points) : null),
    goal,
  )

export const overview = {
  rank: metric(
    'Rank',
    'Current world rank, independent of the selected season.',
    'rank',
    ({ people }) =>
      people.length && people.every((p) => p.ranking && p.ranking > 0)
        ? people.reduce((n, p) => n + p.ranking!, 0)
        : null,
    'lower',
  ),
  matches: metric(
    'Matches',
    'All matches in the selected period, including unscouted matches.',
    'count',
    (r) => r.total,
  ),
  scouted: metric(
    'Scouted',
    'Matches with recorded points, including unfinished matches. Fewer than five is flagged as a small sample.',
    'count',
    ({ s }) => s.matches,
  ),
  winRate: metric(
    'Win rate',
    'Completed scouted matches won by the pair, divided by completed scouted matches.',
    'rate',
    ({ s }) => ratio(s.wins, s.wins + s.losses),
    'higher',
  ),
  record: metric(
    'Scouted W–L',
    'Wins and losses in completed scouted matches. Sorted by win rate.',
    'record',
    ({ s }) => ratio(s.wins, s.wins + s.losses),
    'higher',
  ),
  form: metric(
    'Recent form',
    'Last ten completed results, newest on the right. Sorted by win rate.',
    'form',
    (r) => ratio(r.recent.filter(Boolean).length, r.recent.length),
    'higher',
  ),
  impact: metric(
    'Avg. impact',
    'Total v1.5 impact divided by scouted matches, including partial sessions.',
    'decimal',
    ({ s }) => ratio(s.impact, s.matches),
    'higher',
  ),
  winners: metric(
    'Winners / 100',
    'Individual winners per 100 recorded match points.',
    'per100',
    ({ s }) => ratio(s.winners, s.points),
    'higher',
  ),
  unforced: metric(
    'UE / 100',
    'Individual unforced errors per 100 recorded match points. Lower is better.',
    'per100',
    ({ s }) => ratio(s.unforced, s.points),
    'lower',
  ),
  points: count('Tracked points', 'Total recorded points in scouted matches.', 'points'),
  wins: count('Wins', 'Completed scouted matches won.', 'wins'),
  losses: count('Losses', 'Completed scouted matches lost.', 'losses'),
}
const attack = {
  smash: metric(
    'Smash efficiency',
    'Direct smash winners divided by recorded smash attempts. The counts show winners and attempts.',
    'rate',
    ({ s }) => ratio(s.smashWinners, s.smashes),
    'higher',
  ),
  smashes: count('Smashes', 'All recorded smash attempts.', 'smashes'),
  smashRate: metric('Smashes / 100', 'Smash attempts per 100 recorded points.', 'per100', ({ s }) =>
    ratio(s.smashes, s.points),
  ),
  smashWins: count('Smash winners', 'Direct winners from a smash.', 'smashWinners'),
  smashPoints: extra('Smash points', 'Direct smash winners plus attributed opponent errors.', 'smashPoints'),
  smashEffect: metric(
    'Smash effectiveness',
    'Direct winners plus attributed opponent errors, divided by smash attempts.',
    'rate',
    ({ s, x }) => (x ? ratio(x.smashPoints, s.smashes) : null),
    'higher',
  ),
  smashCreated: extra(
    'Smash pressure',
    'Opponent errors directly attributed to a previous smash.',
    'smashCreated',
  ),
  smashErrors: extra('Smash errors', 'Recorded forced and unforced errors on a smash.', 'smashErrors'),
  smashErrorRate: metric(
    'Smash error rate',
    'Smash errors divided by recorded attempts.',
    'rate',
    ({ s, x }) => (x ? ratio(x.smashErrors, s.smashes) : null),
    'lower',
  ),
  assists: extra('Assists', 'Credited assists on partner winners.', 'assists'),
  assistsRate: per('Assists / 100', 'Assists credited to this player', (x) => x.assists, 'higher'),
  created: extra('Errors created', 'Forced errors attributed to this player’s pressure.', 'created'),
  createdRate: per('Created / 100', 'Forced errors attributed to this player', (x) => x.created, 'higher'),
  totalWinners: count('Winners', 'Individual points finished with a winner.', 'winners'),
}
const defense = {
  forced: extra('Forced errors', 'Individual errors under opponent pressure.', 'forced'),
  forcedRate: per('Forced / 100', 'Individual forced errors', (x) => x.forced, 'lower'),
  errors: count('Unforced errors', 'Individual errors classified as unforced.', 'unforced'),
  balance: metric(
    'Winner balance',
    'Individual winners minus unforced errors.',
    'count',
    ({ s }) => (s.matches ? s.winners - s.unforced : null),
    'higher',
  ),
  recovery: extra('Recovery winners', 'Winners tagged as recovery shots.', 'recovery'),
  recoveryRate: per('Recoveries / 100', 'Recovery winners', (x) => x.recovery, 'higher'),
  smashRecovery: count('Smash recoveries', 'Winning recoveries after a rival smash.', 'recoveryWinners'),
  recovered: count(
    'Rival recoveries',
    'Own smashes recovered for winners by a rival with a clear attribution.',
    'recovered',
  ),
  recoveredRate: metric(
    'Rival recovery rate',
    'Rival recovery winners divided by own smash attempts.',
    'rate',
    ({ s }) => ratio(s.recovered, s.smashes),
    'lower',
  ),
}
const pressure = {
  saved: metric(
    'Breaks saved',
    'Break points saved by the pair divided by break points faced.',
    'rate',
    ({ s }) => ratio(s.breakSaved, s.breakFaced),
    'higher',
  ),
  breaks: metric(
    'Breaks won',
    'Break points converted by the pair divided by opportunities.',
    'rate',
    ({ s }) => ratio(s.breakWon, s.breakTotal),
    'higher',
  ),
  tiebreak: metric(
    'Tiebreaks won',
    'Share of 7–6 sets won in completed scouted matches. Match tiebreaks excluded.',
    'rate',
    ({ x }) => (x ? ratio(x.tiesWon, x.ties) : null),
    'higher',
  ),
  deciders: metric(
    'Deciders won',
    'Golden and star points won divided by all such points played.',
    'rate',
    ({ s }) => ratio(s.goldenWon + s.starWon, s.goldenTotal + s.starTotal),
    'higher',
  ),
  thirds: metric(
    'Third sets won',
    'Share of third sets won in completed scouted matches.',
    'rate',
    ({ x }) => (x ? ratio(x.thirdsWon, x.thirds) : null),
    'higher',
  ),
  comebacks: metric(
    'Comebacks',
    'Completed scouted matches won after losing set one, divided by all first-set losses.',
    'rate',
    ({ x }) => (x ? ratio(x.comebacks, x.firstLost) : null),
    'higher',
  ),
  faced: count('Breaks faced', 'Break points faced on the pair’s serve.', 'breakFaced'),
  chances: count('Break chances', 'Break points earned when returning.', 'breakTotal'),
  golden: metric(
    'Golden points won',
    'Golden points won by the pair as a share of golden points played.',
    'rate',
    ({ s }) => ratio(s.goldenWon, s.goldenTotal),
    'higher',
  ),
  stars: metric(
    'Star points won',
    'Star points won by the pair as a share of star points played.',
    'rate',
    ({ s }) => ratio(s.starWon, s.starTotal),
    'higher',
  ),
  sets: metric(
    'Sets won',
    'Sets won as a share of sets played in completed scouted matches.',
    'rate',
    ({ x }) => (x ? ratio(x.setsWon, x.sets) : null),
    'higher',
  ),
}
const shots = {
  volley: shot('Volley winners', 'volley'),
  lob: shot('Lob winners', 'lob'),
  bandeja: shot('Bandeja winners', 'bandeja'),
  vibora: shot('Víbora winners', 'vibora'),
  bajada: shot('Bajada winners', 'bajada'),
  wall: shot('Wall return winners', 'wall'),
  groundstroke: shot('Groundstroke winners', 'groundstroke'),
  returnWinners: shot('Return winners', 'return'),
  serve: shot('Serve winners', 'serve'),
  drop: shot('Drop shot winners', 'drop'),
  volleyUE: shot('Volley unforced errors', 'volleyUE'),
  lobUE: shot('Lob unforced errors', 'lobUE'),
  returnUE: shot('Return unforced errors', 'returnUE'),
  wallUE: shot('Wall unforced errors', 'wallUE'),
}
const coverage = {
  pointRate: metric(
    'Points won',
    'Share of all recorded match points won by the pair.',
    'rate',
    ({ s, x }) => (x ? ratio(x.pointsWon, s.points) : null),
    'higher',
  ),
  rally: metric('Rally length', 'Average shots per rally with recorded touches.', 'decimal', ({ s }) =>
    ratio(s.rallyShots, s.rallySamples),
  ),
  rallies: count('Tracked rallies', 'Rallies with recorded touches.', 'rallySamples'),
  duration: metric(
    'Avg. duration',
    'Average minutes for complete video sessions with measured duration.',
    'minutes',
    ({ s }) => ratio(s.durationMs / 60000, s.durationSamples),
  ),
  partial: count('Partial sessions', 'Sessions with score adjustments or unclassified points.', 'partial'),
  inProgress: count('In progress', 'Scouted matches without a recorded winner.', 'inProgress'),
}
export const metrics = { ...overview, ...attack, ...defense, ...pressure, ...shots, ...coverage }
export type MetricKey = keyof typeof metrics
export const peerBandPoints = 5

export function hasRateBar(key: MetricKey) {
  return key !== 'smash' && metrics[key].format === 'rate'
}

export function rateComparison(key: MetricKey, actual: number, reference: number | null) {
  const { goal } = metrics[key]
  if (reference === null || goal === 'neutral') return null
  // Use the same precision for the color and the gap shown in the tooltip.
  const delta = Number(((actual - reference) * 100).toFixed(1))
  const advantage = goal === 'lower' ? -delta : delta
  const tone = advantage > peerBandPoints ? 'better' : advantage < -peerBandPoints ? 'worse' : 'close'
  return { delta, tone } as const
}

export const metricKeys = Object.keys(metrics) as MetricKey[]
export const groups = Object.entries({
  Overview: overview,
  Attack: attack,
  Defense: defense,
  Pressure: pressure,
  'Shot detail': shots,
  'Rallies & coverage': coverage,
}).map(([name, items]) => ({ name, keys: Object.keys(items) as MetricKey[] }))
export const presets: Record<string, MetricKey[]> = {
  Overview: ['rank', 'winners', 'smash', 'unforced', 'winRate', 'impact'],
  Attack: ['rank', 'winners', 'smash', 'smashEffect', 'assistsRate', 'createdRate'],
  Defense: ['rank', 'unforced', 'forcedRate', 'balance', 'recoveryRate', 'smashRecovery'],
  Pressure: ['rank', 'saved', 'breaks', 'tiebreak', 'deciders', 'thirds'],
  Classic: ['rank', 'matches', 'form', 'record', 'impact', 'winners', 'unforced', 'smash'],
}
export function metricValue(
  key: MetricKey,
  people: Person[],
  s: PlayerSummary,
  total: number,
  recent: boolean[],
) {
  const value = metrics[key].get({ s, x: s.extra, people, total, recent })
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
