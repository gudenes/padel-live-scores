import { shots, spanishShots, type Shot } from '@/lib/scouting/shots'
import { fps } from './reel-model'
import type { Hit, Language } from './reel-tactics'

export type Quiz = {
  freeze: number
  hold: number
  contact: number
  choices: string[]
  correct: number
  named?: boolean
  pressure?: { label: string; result: string }
  player: string
  language: Language
  question: string
  caption: string
}

// Use the last classified contact with enough footage to watch the answer.
// Never put another recorded contact between the freeze and the answer.
export function makeQuiz(hits: Hit[], from: number, to: number, language: Language, seconds: number, lead: number, index?: number): Quiz | undefined {
  for (let i = hits.length - 1; i >= 0; i--) {
    const target = hits[i]
    if (index != null && target.index !== index) continue
    if (target.shot === 'serve' || target.shot === 'other' || !Object.hasOwn(shots, target.shot)) continue
    const freeze = Math.max(from + 9, target.frame - lead, (hits[i - 1]?.frame ?? from) + 2)
    if (target.frame - freeze < 5 || to - target.frame < 18) continue
    const es = language === 'es'
    const names = es ? spanishShots : shots
    const shot = target.shot as Shot
    const options: Shot[] = ['smash','bandeja','vibora','gancho','rulo'].includes(shot)
      ? ['bandeja', 'smash', 'vibora']
      : ['volley','drop','block','half_volley'].includes(shot)
        ? ['volley', 'drop', 'block']
        : ['lob', 'chiquita', 'groundstroke']
    const alternatives = options.filter(s => s !== shot).slice(0, 2)
    const correct = target.frame % 3
    alternatives.splice(correct, 0, shot)
    const choices = alternatives.map(s => names[s])
    const question = es ? '¿Qué golpe viene ahora?' : 'What’s the next shot?'
    const prompt = es ? 'Elige antes de que siga el punto.' : 'Make your pick before play resumes.'
    const caption = [question, choices.map((name, j) => 'ABC'[j] + ' · ' + name).join('\n'), prompt,
      es ? '#Pádel #Táctica' : '#Padel #PadelTactics'].join('\n\n')
    return { freeze, hold: seconds * fps, contact: target.frame, choices, correct, player: target.player,
      question, language, caption }
  }
}

export function sourceFrame(position: number, quiz?: Quiz) {
  if (!quiz || position < quiz.freeze) return position
  return Math.max(quiz.freeze, position - quiz.hold)
}

export function remainingFrames(position: number, quiz: Quiz) {
  const offset = position - quiz.freeze
  return offset < 0 ? 0 : Math.max(0, quiz.hold - offset)
}

export function countdown(position: number, quiz: Quiz) {
  return Math.ceil(remainingFrames(position, quiz) / fps)
}

// Frame-based, shared by the canvas preview and MP4 encoder at 30 fps.
export const answerFrames = 4 * fps
export function answerMotion(age: number, remainingClip = Infinity) {
  const phase = (start: number, length: number) => Math.min(1, Math.max(0, (age - start) / length))
  const ease = (t: number) => t * t * (3 - 2 * t)
  const ripple = phase(11, 12)
  return {
    ring: phase(-1, 9),
    dim: ease(phase(0, 10)),
    lock: ease(phase(7, 8)),
    pulse: Math.sin(Math.PI * phase(11, 9)),
    ripple,
    rippleOpacity: .62 * (1 - ripple),
    // End on the settled answer for a finishing shot. For earlier contacts
    // return the screen to the rally after the viewer has had time to read.
    fade: remainingClip <= answerFrames + fps ? 1 : 1 - ease(phase(answerFrames - 12, 12)),
  }
}
