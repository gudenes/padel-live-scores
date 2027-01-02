import { pressureStory } from './pressure-story'
import type { TimelinePoint } from '@/lib/scouting/tracking'
import type { Clip, Entry, Point } from './catalog'
import { fps } from './reel-model'
import type { Quiz } from './reel-quiz'
import type { Language } from './reel-tactics'

export type Challenge = 'smash' | 'pressure'
export type Question = 'shot' | 'player' | Challenge
type Team = 'a' | 'b'
type Stakes = { kind: 'break' | 'set' | 'match' | 'star'; defending: Team; saved: boolean }

export function stakesFor(p: TimelinePoint): Stakes | undefined {
  if (p.winner !== 'a' && p.winner !== 'b') return
  const forTeam = (kind: Stakes['kind'], attacking: Team): Stakes => {
    const defending = attacking === 'a' ? 'b' : 'a'
    return { kind, defending, saved: p.winner === defending }
  }
  for (const kind of ['match', 'set'] as const) {
    const chance = kind === 'match' ? p.matchPoint : p.setPoint
    if (chance && chance.a !== chance.b) return forTeam(kind, chance.a ? 'a' : 'b')
  }
  if (p.breakPoint) return forTeam('break', p.breakPoint)
  if (p.star) return forTeam('star', p.before.servingTeam === 'a' ? 'b' : 'a')
}

// A recovery is a legal reply, independent of which team eventually wins.
// Prefer the recorded recovery over a subsequent winning counter-smash.
export function smashEvent(point: Point, index?: number) {
  const items = point.items
  const last = items.at(-1)
  if (!last) return
  if (index != null || point.recovery || last.shot !== 'smash' || last.outcome !== 'winner') {
    for (let i = items.length - 2; i >= 0; i--) {
      const hit = items[i], reply = items[i + 1]
      if (index != null && hit.index !== index) continue
      if (hit.shot !== 'smash' || hit.outcome !== 'live' || reply.index !== hit.index + 1) continue
      if (Math.floor(hit.slot / 2) === Math.floor(reply.slot / 2)) continue
      if (reply.outcome !== 'live' && reply.outcome !== 'winner') continue
      if (reply.time - hit.time < .35) continue
      return { hit, recovered: true, reveal: reply.time, responder: reply.slot }
    }
    if (index == null ? point.recovery : last.index !== index) return
  }
  if (last.shot === 'smash' && last.outcome === 'winner' && point.end - last.time >= .35)
    return { hit: last, recovered: false, reveal: point.end }
}

function challenge(kind: Challenge, point: Point, from: number, to: number, lead: number, index?: number, after = 6) {
  const finish = Math.round(point.end * fps)
  let responder: number | undefined
  let freeze: number, reveal: number, team: Team, yes: boolean
  if (kind === 'smash') {
    const event = smashEvent(point, index)
    if (!event) return
    const hit = Math.round(event.hit.time * fps)
    reveal = Math.round(event.reveal * fps)
    if (hit < from + 6) return
    freeze = hit + Math.min(after, Math.floor((reveal - hit) / 3))
    team = event.hit.slot < 2 ? 'b' : 'a'
    responder = event.responder
    yes = event.recovered
  } else {
    const stake = point.stakes
    const last = point.items.at(-1)
    if (!stake || !last || last.outcome === 'live') return
    const contact = Math.round(last.time * fps)
    const previous = point.items.at(-2)
    freeze = Math.max(from + 9, contact - lead, previous ? Math.round(previous.time * fps) + 2 : 0)
    if (contact - freeze < 5) return
    reveal = finish
    team = stake.defending
    yes = stake.saved
  }
  if (freeze < from || reveal - freeze < 5 || to - reveal < 18) return
  return { freeze, reveal, team, yes, responder }
}

export function outcomeQuiz(
  kind: Challenge, point: Point, players: Entry['players'], from: number, to: number,
  language: Language, seconds: number, lead: number, index?: number, after = 6,
): Quiz | undefined {
  const es = language === 'es'
  const event = challenge(kind, point, from, to, lead, index, after)
  if (!event) return
  const { freeze, reveal, team, yes } = event
  if (kind === 'pressure') {
    const story = pressureStory(point, players, language)
    if (!story) return
    const { label, winner, result, question, choices, correct } = story
    const caption = [label, question, choices.map((s, i) => 'AB'[i] + ' · ' + s).join('\n'),
      es ? '#Pádel #Táctica' : '#Padel #PadelTactics'].join('\n\n')
    return { freeze, hold: seconds * fps, contact: reveal, choices, correct, player: winner, language,
      question, caption, pressure: { label, result } }
  }
  const name = event.responder == null ? '' : players[event.responder]?.name.trim().split(/\s+/).pop()
  const question = name ? (es ? '¿La devuelve ' + name + '?' : 'Can ' + name + ' get it back?') : (es ? '¿Devuelven el remate?' : 'Can they return the smash?')
  const choices = name ? (es ? ['La devuelve', 'Remate ganador'] : ['Returns it', 'Smash winner']) : (es ? ['Lo devuelven', 'Remate ganador'] : ['Returned', 'Smash winner'])
  const offset = team === 'a' ? 0 : 2
  const player = name || players.slice(offset, offset + 2).map(p => p.name.trim().split(/\s+/).at(-1)).join(' / ')
  const caption = [name ? '' : player, question, choices.map((s, i) => 'AB'[i] + ' · ' + s).join('\n'),
    es ? '#Pádel #Táctica' : '#Padel #PadelTactics'].filter(Boolean).join('\n\n')
  return { freeze, hold: seconds * fps, contact: reveal, choices, correct: yes ? 0 : 1, player, language, question, caption, named: !!name }
}

// Skip missing contacts and rallies too short for the standard full-rally pause.
function candidate(clip: Clip, kind: Challenge) {
  const { point } = clip
  if (clip.outcome === 'live') return
  const from = Math.round(point.start * fps) - fps
  const to = Math.round(point.end * fps) + 45
  const event = challenge(kind, point, from, to, 18)
  if (event) return event.yes ? 0 : 1
}

export function canMix(rallies: Clip[], kind: Challenge) {
  return rallies.some(c => candidate(c, kind) != null)
}

// Prefer the tagged highlight recoveries. Sample an equal number of winners
// when both outcomes exist, so the end of the queue doesn't spoil the answer.
export function mixChallenges(rallies: Clip[], kind: Challenge, first?: Clip) {
  const groups: [Clip[], Clip[]] = [[], []]
  for (const clip of rallies) {
    const answer = candidate(clip, kind)
    if (answer != null) groups[answer].push(clip)
  }
  function shuffle(list: Clip[]) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    return list
  }
  const highlights = groups[0].filter(c => c.point.recovery)
  if (kind === 'smash' && highlights.length) groups[0] = highlights
  if (first) {
    const answer = candidate(first, kind)
    if (answer != null && !groups[answer].includes(first)) groups[answer].push(first)
  }
  const [yes, no] = groups.map(group => shuffle(group))
  const size = Math.min(yes.length, no.length) || Math.max(yes.length, no.length)
  const mix: Clip[] = []
  for (const group of [yes, no]) {
    const index = first ? group.indexOf(first) : -1
    if (index >= 0) group.unshift(...group.splice(index, 1))
    mix.push(...group.slice(0, size))
  }
  shuffle(mix)
  if (first && mix.includes(first)) mix.unshift(...mix.splice(mix.indexOf(first), 1))
  return mix
}
