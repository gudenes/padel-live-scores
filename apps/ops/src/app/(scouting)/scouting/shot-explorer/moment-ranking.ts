import { labels, type Clip, type Entry } from './catalog'
import { smashEvent } from './quiz-outcomes'
import { pressureStory } from './pressure-story'

export const goals = { overall: 'Overall', comments: 'Comments', replays: 'Replays' } as const
export type Goal = keyof typeof goals
export function rankingGoal(value: string | null): Goal | null {
  return value && Object.hasOwn(goals, value) ? value as Goal : null
}

// Editorial priorities within one match, not probabilities. Only use
// information available before publication. Keep the weights explainable.
function assess(clip: Clip, players: Entry['players'], goal: Goal) {
  const { point, outcome, shot, style } = clip
  const items = point.items
  const seconds = point.end - point.start
  const n = items.length
  const last = items[n - 1]
  const risk = point.stakes && pressureStory(point, players, 'en')
  const stake = risk ? point.stakes : undefined
  const event = point.recovery ? smashEvent(point) : undefined
  const recovery = event?.recovered && event.hit.confidence !== 'low' &&
    items.find(i => i.index === event.hit.index + 1)?.confidence !== 'low'
  const finish = outcome === 'winner'
  const special = finish && (['drop', 'contrapared', 'rulo', 'gancho', 'half_volley'].includes(shot) ||
    (shot === 'smash' && ['x3', 'x4', 'soft'].includes(style)))
  const incomplete = outcome === 'live' || items.some((it,i) => it.index !== i || (i > 0 && it.time <= items[i-1].time))
  const uncertain = last.confidence === 'low' || (point.pressure && !risk) || (point.recovery && !recovery)
  const previous = items.at(-2)
  const decision = previous && previous.confidence !== 'low' && last.confidence !== 'low' &&
    last.time - previous.time >= .35 && Math.floor(previous.slot / 2) !== Math.floor(last.slot / 2)

  const suspense = stake ? { match: 32, set: 26, star: 19, break: 16 }[stake.kind] : 0
  const reversal = recovery ? 25 : 0
  const payoff = special ? 21 : finish ? (shot === 'smash' ? 14 : 11) : outcome === 'forced' ? 5 : 0
  const exchange = Math.min(20, n - 1) + Math.min(5, new Set(items.map(i => i.shot)).size)
  const pace = seconds < 3 ? -12 : seconds <= 15 ? 10 : seconds <= 25 ? 5 : 0
  const question = decision && !incomplete ? (stake || recovery ? 14 : 6) : 0
  const penalty = (incomplete ? 48 : 0) + (uncertain ? 30 : 0) + (n < 3 ? 12 : 0)
  const scores = {
    overall: suspense + reversal + payoff + exchange + pace + question / 2,
    comments: 1.6 * suspense + reversal + payoff / 2 + exchange + pace / 2 + question,
    replays: suspense / 3 + reversal * 1.4 + payoff * 1.5 + exchange / 2 + pace * 2,
  }
  const action = special && shot === 'smash' ? (style === 'soft' ? 'Soft smash' : style.toUpperCase() + ' smash')
    : labels[shot] ?? 'Shot'
  const hook = risk && stake ? (stake.kind === 'star' ? 'Star point' : risk.result) :
    recovery ? 'Smash recovery' : special || finish ? action + ' winner' : n + '-shot rally'
  const player = clip.name.split(' ').at(-1)
  const context = (stake || recovery) && finish ? action + ' winner' :
    outcome === 'forced' ? 'Forced error' : outcome === 'unforced' ? 'Unforced error' : player
  const note = incomplete ? 'Incomplete log' : uncertain ? 'Check the replay' :
    stake || recovery || finish ? n + (n === 1 ? ' shot' : ' shots') : ''
  return { clip, score: scores[goal] - penalty, hook, detail: [context, note].filter(Boolean).join(' · ') }
}

export function rankMoments(rallies: Clip[], players: Entry['players'], goal: Goal) {
  return rallies.map(c => assess(c, players, goal))
    .sort((a,b) => b.score - a.score || a.clip.point.number - b.clip.point.number)
}
