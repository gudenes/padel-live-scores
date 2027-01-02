import { winnerAssists } from './winner-assists'
import { isGuide, displayGuide, guide, guideSets, guideKeys, guideValue, type GuideKey } from './guide-metrics'
import type { Facts } from './guide-facts'
import type { DirectoryExtras } from './directory-extras'
import type { Person, Summary } from './model'

export type PlayerSummary = Summary & { extra?: DirectoryExtras; guide?: Facts }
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
  sequenceAssists: metric(
    'Sequence assists',
    'You played the previous team shot before your partner hit a direct winner. Includes serves and excludes forced errors.',
    'count',
    ({ s }) => winnerAssists(s.guide).sequence,
  ),
  setupAssists: metric(
    'Setup assists',
    'Reviewed sequence assists where your shot created the opening. Only saved setup credit contributes to Player Impact.',
    'count',
    ({ s }) => winnerAssists(s.guide).setup,
  ),
  sequencePer100: metric(
    'Sequence / 100',
    'Sequence assists per 100 own shots in eligible rallies.',
    'per100',
    ({ s }) => winnerAssists(s.guide).sequenceRate,
  ),
  setupPer100: metric(
    'Setup / 100',
    'Setup assists per 100 own shots on the same eligible rallies. Requires complete review.',
    'per100',
    ({ s }) => winnerAssists(s.guide).setupRate,
  ),
  setupShare: metric(
    'Setup share',
    'Percentage of sequence assists credited as setups. Setup assists are included in sequence assists.',
    'rate',
    ({ s }) => winnerAssists(s.guide).share,
  ),
  assistMatches: metric(
    'Eligible matches',
    'Scouted matches with at least one complete rally for the winner assist comparison.',
    'count',
    ({ s }) => (s.matches ? winnerAssists(s.guide).matches : null),
  ),
  assists: extra('Saved assists', 'Credited assists on partner winners.', 'assists'),
  assistsRate: per('Saved / 100 pts', 'Assists credited to this player', (x) => x.assists, 'higher'),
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
  rally: metric(
    'Recorded touches / rally',
    'Average recorded touches per rally. May omit the serve.',
    'decimal',
    ({ s }) => ratio(s.rallyShots, s.rallySamples),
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
const guideColumns = Object.fromEntries(
  guideKeys.map((k) => [
    k,
    metric(guide[k].label, guide[k].help + ' ' + guide[k].rule, 'decimal', ({ s }) => guideValue(k, s.guide)),
  ]),
) as Record<GuideKey, ReturnType<typeof metric>>
export const metrics = {
  ...guideColumns,
  ...overview,
  ...attack,
  ...defense,
  ...pressure,
  ...shots,
  ...coverage,
}
export type MetricKey = keyof typeof metrics
export const peerBandPoints = 5

export function hasRateBar(key: MetricKey) {
  return key !== 'smash' && metrics[key].format === 'rate'
}

export function rateComparison(key: MetricKey, actual: number, reference: number | null) {
  const { goal } = metrics[key]
  if (reference === null || goal === 'neutral') return null
  return comparePeerRate(actual, reference, goal)
}

export function comparePeerRate(
  actual: number,
  reference: number,
  goal: 'higher' | 'lower' = 'higher',
  tolerance = peerBandPoints,
) {
  // Use the same precision for the color and the gap shown in the tooltip.
  const delta = Number(((actual - reference) * 100).toFixed(1))
  const advantage = goal === 'lower' ? -delta : delta
  const tone = advantage > tolerance ? 'better' : advantage < -tolerance ? 'worse' : 'close'
  return { delta, tone } as const
}

export const metricKeys = Object.keys(metrics) as MetricKey[]
// A metric has one home in the column library, filters and full comparison.
// Presets and the manual index are shortcuts to these same keys.
export const scopes = ['Current', 'Player', 'Match & pair', 'Reference'] as const
export type MetricScope = (typeof scopes)[number]
type Group = { name: string; scope: Exclude<MetricScope, 'Current'>; keys: MetricKey[] }
const assistColumns: MetricKey[] = [
  'sequenceAssists',
  'setupAssists',
  'setupShare',
  'sequencePer100',
  'setupPer100',
  'assistMatches',
]
export const groups: Group[] = [
  { name: 'Overview', scope: 'Player', keys: ['rank', 'impact', 'M01', 'M02', 'M03', 'M04', 'M19'] },
  {
    name: 'Assists',
    scope: 'Player',
    keys: assistColumns,
  },
  {
    name: 'Attack',
    scope: 'Player',
    keys: ['totalWinners', 'winners', 'created', 'createdRate', 'M05', 'M06', 'M07', 'M09', 'M43'],
  },
  {
    name: 'Smashes',
    scope: 'Player',
    keys: [
      'smashes',
      'smashRate',
      'smashWins',
      'smash',
      'smashPoints',
      'smashCreated',
      'smashErrors',
      'smashErrorRate',
      'M53',
      'M54',
      'M56',
    ],
  },
  {
    name: 'Defense',
    scope: 'Player',
    keys: ['unforced', ...(Object.keys(defense) as (keyof typeof defense)[]), 'M08'],
  },
  { name: 'Shot detail', scope: 'Player', keys: Object.keys(shots) as (keyof typeof shots)[] },
  { name: 'Movement', scope: 'Player', keys: ['M22', 'M31', 'M33', 'M35', 'M37', 'M38', 'M42'] },
  { name: 'Clutch impact', scope: 'Player', keys: ['M45'] },
  {
    name: 'Results',
    scope: 'Match & pair',
    keys: [
      'matches',
      'winRate',
      'record',
      'form',
      'wins',
      'losses',
      'pointRate',
      'sets',
      'thirds',
      'comebacks',
      'M47',
      'M49',
    ],
  },
  {
    name: 'Pressure',
    scope: 'Match & pair',
    keys: ['M44', 'saved', 'breaks', 'tiebreak', 'deciders', 'faced', 'chances', 'golden', 'stars'],
  },
  { name: 'Rallies', scope: 'Match & pair', keys: ['M12', 'M13', 'M15', 'M16', 'M17'] },
  {
    name: 'Court position',
    scope: 'Match & pair',
    keys: ['M23', 'M25', 'M27', 'M28', 'M29', 'M30', 'M32', 'M36', 'M40', 'M41', 'M52'],
  },
  {
    name: 'Coverage',
    scope: 'Match & pair',
    keys: ['scouted', 'points', 'rallies', 'duration', 'partial', 'inProgress'],
  },
  {
    name: 'Earlier definitions',
    scope: 'Reference',
    keys: ['assists', 'assistsRate', 'M10', 'M11', 'rally', 'smashEffect'],
  },
  { name: 'Awaiting data', scope: 'Reference', keys: ['M21'] },
]
export function inScope(group: Group, scope: MetricScope) {
  return scope === 'Current' ? group.scope !== 'Reference' : group.scope === scope
}

export function per100Digits(key: MetricKey) {
  return key === 'sequencePer100' || key === 'setupPer100' ? 2 : 1
}
export function columnLabel(k: MetricKey) {
  const title = metrics[k].label
  if (k === 'sequencePer100' || k === 'setupPer100') return title + ' shots'
  if (metrics[k].format === 'per100' && title.endsWith('/ 100')) return title + ' pts'
  return title
}
export const presets: Record<string, MetricKey[]> = {
  Overview: ['rank', 'winners', 'smash', 'unforced', 'winRate', 'impact'],
  Attack: ['M01', 'M03', 'M04', 'M54', 'M53', 'createdRate'],
  Assists: assistColumns,
  Defense: ['M08', 'errors', 'forcedRate', 'balance', 'recoveryRate', 'smashRecovery'],
  Pressure: ['M44', 'saved', 'breaks', 'tiebreak', 'deciders', 'thirds'],
  Guide: guideSets.Finishing,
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

// Keep examples and the Players table on identical display and rounding rules.
export function formatPlayerMetric(k: MetricKey, summary: PlayerSummary, n: number | null) {
  if (n === null) return '—'
  if (isGuide(k)) return displayGuide(k, n, summary.guide)
  switch (metrics[k].format) {
    case 'record':
      return summary.wins + '–' + summary.losses
    case 'rank':
      return '#' + n
    case 'rate':
    case 'form':
      return (100 * n).toFixed(1) + '%'
    case 'minutes':
      return Math.round(n) + ' min'
    case 'decimal':
      return n.toFixed(1)
    case 'per100':
      return (n * 100).toFixed(per100Digits(k))
    default:
      return n.toLocaleString('en')
  }
}
