import { guideKeys, type GuideKey } from './guide-metrics'
import { columnLabel, groups, presets, type MetricKey } from './player-metrics'

export const primary = ['Overview', 'Attack', 'Defense', 'Pressure'] as const
export type Primary = (typeof primary)[number]
export const areas = [...primary, 'Rallies', 'Movement'] as const
export type Area = (typeof areas)[number]
type Existing = Exclude<MetricKey, GuideKey>
export const appearances = (key: MetricKey) => primary.filter((name) => presets[name].includes(key))
export const filterGroup = (key: MetricKey) => groups.find((group) => group.keys.includes(key))?.name
// Keep the former four layouts for the before/after comparison only.
export const previous: Record<Primary, MetricKey[]> = {
  Overview: ['rank', 'winners', 'smash', 'unforced', 'winRate', 'impact'],
  Attack: ['rank', 'winners', 'smash', 'smashEffect', 'assistsRate', 'createdRate'],
  Defense: ['rank', 'unforced', 'forcedRate', 'balance', 'recoveryRate', 'smashRecovery'],
  Pressure: ['rank', 'saved', 'breaks', 'tiebreak', 'deciders', 'thirds'],
}
export const columns = primary.flatMap((name) => previous[name])
export const distinct = [...new Set(columns)]
export const repeats = distinct.filter((k) => columns.indexOf(k) !== columns.lastIndexOf(k))
export const currentCount = new Set(primary.flatMap((name) => presets[name])).size
export const rationale: Record<Primary, string> = {
  Overview:
    'Rank, winners per 100 points, smash efficiency and unforced errors per 100 points now appear here only among the four main views.',
  Attack:
    'Compare individual production, share of pair finishes and smash outcomes. The Assists view covers both kinds of winner assist. Earlier definitions remain in Reference.',
  Defense:
    'Compare errors per 100 own shots with individual error counts and recovery outcomes. The rate per 100 match points stays in Overview.',
  Pressure:
    'Clutch win rate replaces rank. Each point counts once, even when several pressure situations overlap.',
}
export const decisions = ['Reuse counts', 'Keep separate', 'New measure', 'Missing data'] as const
export type Decision = (typeof decisions)[number]
type Link = { area: Area; decision: Decision; related: Existing[]; note: string }
const reuse = (related: Existing[], note: string): Link => ({
  area: 'Overview',
  decision: 'Reuse counts',
  related,
  note,
})
const separate = (area: Area, related: Existing[], note: string): Link => ({
  area,
  decision: 'Keep separate',
  related,
  note,
})
const add = (area: Area, note: string): Link => ({ area, decision: 'New measure', related: [], note })
export const crosswalk: Record<GuideKey, Link> = {
  M01: reuse(
    ['totalWinners', 'created'],
    'Match detail already counts these as Production. A winner or a forced error drawn earns one point, even when impact credit is shared or weighted.',
  ),
  M02: reuse(
    ['balance', 'created', 'impact'],
    'Add errors created to winner balance. Keep Avg. impact as a separate weighted v1.5 score per match.',
  ),
  M03: reuse(
    ['totalWinners', 'created', 'forced', 'errors'],
    'Divide production by forced and unforced errors committed. Leave the ratio blank when the player made no errors.',
  ),
  M04: add(
    'Overview',
    'Pair production must follow the player’s actual partner on each point. Season totals alone lose that connection.',
  ),
  M05: add(
    'Attack',
    'Use only production in rallies with a complete own-shot count. All-match totals have wider coverage.',
  ),
  M06: separate(
    'Attack',
    ['winners'],
    'Use one winners family with a choice of match points or own shots. The two rates answer different questions.',
  ),
  M07: separate(
    'Attack',
    ['createdRate'],
    'Keep a shared label for errors drawn. Show the unit explicitly because match points and own shots differ.',
  ),
  M08: separate(
    'Defense',
    ['unforced', 'forcedRate'],
    'The current columns split error types per 100 points. M08 combines errors per 100 own shots and shows the split on hover.',
  ),
  M09: add(
    'Overview',
    'Use the same balance as M02 on shot-complete rallies only. Normalize by this player’s shots.',
  ),
  M10: separate(
    'Attack',
    ['assists'],
    'Saved assist credits and reconstructed sequences use different attribution. A forcing shot also qualifies under M10.',
  ),
  M11: separate(
    'Attack',
    ['assistsRate'],
    'The current rate uses saved assists per 100 points. The guide uses sequence assists per 100 own shots.',
  ),
  M12: separate(
    'Rallies',
    ['rally'],
    'Tracked touches can omit the serve. The guide verifies the chain and includes the valid serve once.',
  ),
  M13: add('Rallies', 'Group point wins by rally length. Match win rate cannot supply the breakdown.'),
  M15: add('Rallies', 'Use the same complete rallies for the length band and the baseline.'),
  M16: add(
    'Rallies',
    'Separate the six point endings by length. The individual ending counts do not identify the pair outcome by band.',
  ),
  M17: add('Rallies', 'Use active rally time. Official match duration includes breaks.'),
  M19: add('Overview', 'Compare both partners’ shots on the same rallies, including serves.'),
  M21: {
    area: 'Attack',
    decision: 'Missing data',
    related: [],
    note: 'Intended targets are unavailable. The next hitter does not establish intent.',
  },
  M22: add('Movement', 'Measure observed seconds in each zone. Use 0–4 m for Net.'),
  M23: add('Movement', 'Join the pair outcome to the player’s last-contact position.'),
  M25: add('Movement', 'Compare both pairs on the same clock to derive territorial balance.'),
  M27: add('Movement', 'Calculate simultaneous lateral separation between partners.'),
  M28: add('Movement', 'Measure the partners’ front-to-back separation.'),
  M29: add('Movement', 'Measure direct distance between partners, independent of direction.'),
  M30: add('Movement', 'Use partner spacing at final contact and the outcome of that point.'),
  M31: add(
    'Movement',
    'Confirm the change of zone through a team contact. Existing time-based entries use a different trigger.',
  ),
  M32: add('Movement', 'Join confirmed transitions to distinct point results.'),
  M33: add(
    'Movement',
    'This is a return to a court zone. Recovery winners and smash recoveries describe shots.',
  ),
  M35: add('Movement', 'Only fully tracked rallies provide a complete distance.'),
  M36: add('Movement', 'Combine wins with distance on a shared set of tracked points.'),
  M37: add('Movement', 'Count shots only inside the same tracked paths.'),
  M38: add('Movement', 'Use scoring actions on fully tracked paths, excluding all other actions.'),
  M40: add('Movement', 'Compare the paths of both pairs over identical intervals.'),
  M41: add('Movement', 'Measure opponents’ movement before their next reply.'),
  M42: add('Movement', 'Use metres per active second on uninterrupted paths.'),
  M43: add('Rallies', 'Combine the offensive actions and active minutes from the same rallies.'),
  M44: separate(
    'Pressure',
    ['saved', 'breaks', 'tiebreak', 'deciders'],
    'The guide counts points in overlapping pressure situations once. Tiebreaks won counts sets. Averaging the current rates would give the wrong answer.',
  ),
  M45: separate(
    'Pressure',
    ['impact'],
    'Individual net actions per 100 clutch points differ from weighted impact per match.',
  ),
  M47: add(
    'Pressure',
    'Measure the outcome of the next point after a loss or win. Recent form counts matches.',
  ),
  M49: add(
    'Pressure',
    'Measure all pair service and return points. Break saves and conversions cover only a subset.',
  ),
  M52: add(
    'Movement',
    'Check both serving players’ positions at shot three. Include only rallies reaching that contact with valid positions.',
  ),
  M53: separate(
    'Attack',
    ['smashWins', 'smashPoints'],
    'Use the share of all offensive finishes from smashes. Smash efficiency uses attempts as its denominator.',
  ),
  M54: separate(
    'Attack',
    ['smash', 'smashEffect'],
    'Direct winners, any attributed opponent error and verified forced errors are three different definitions. M54 uses complete sequences only.',
  ),
  M56: separate(
    'Attack',
    ['smashEffect'],
    'Include only located attempts. Keep the map alongside M54 and show its smaller sample.',
  ),
}
export const forArea = (area: Area) => guideKeys.filter((k) => crosswalk[k].area === area)
export const reviewLabel = columnLabel
