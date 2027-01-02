import type { Entry, Point } from './catalog'
import { quizMoments, type Moment } from './quiz-builder'
import type { Question } from './quiz-outcomes'
import { fps } from './reel-model'
import type { Language } from './reel-tactics'

export type Idea = { kind: Question; index: number; title: string; question: string }

// Only offer contacts the editor can actually pause on. Prefer a tactical
// decision before the finish and a different exchange for the player quiz.
export function reelIdeas(point: Point, players: Entry['players'], lang: Language): Idea[] {
  const options = quizMoments(point, players, Math.round(point.start * fps) - fps,
    Math.round(point.end * fps) + 18, lang, 3, 18)
  const es = lang === 'es'
  const ideas: Idea[] = []
  const used = new Set<number>()
  function add(kind: Question, title: string, pick?: Moment) {
    if (!pick || pick.uncertain || used.has(pick.index)) return
    ideas.push({ kind, title, index: pick.index, question: pick.quiz.question })
    used.add(pick.index)
  }
  const pressure = options.pressure.at(-1)
  add('pressure', pressure?.quiz.pressure?.label ?? '', pressure)
  add('smash', es ? 'Defensa del remate' : 'Smash defense', options.smash.at(-1))
  const eligible = (m: Moment) => !m.uncertain && !used.has(m.index)
  const strokes = options.shot.filter(eligible)
  const chosen = strokes.filter(m => !['serve','return'].includes(point.items.find(i => i.index === m.index)?.shot ?? '')).at(-1)
    ?? strokes.at(-1)
  if (chosen) add('shot', chosen.quiz.player, chosen)
  const reply = options.player.filter(eligible).at(-1)
  if (reply) {
    const prev = point.items.find(i => i.index === reply.index - 1)
    const name = prev && players[prev.slot]?.name.trim().split(/\s+/).pop()
    add('player', name ? (es ? 'Tras el golpe de ' : 'After ') + name : (es ? 'Respuesta' : 'Next player'), reply)
  }
  return ideas.slice(0, 3)
}
