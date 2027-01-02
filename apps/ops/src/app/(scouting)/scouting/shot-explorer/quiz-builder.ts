import type { Entry, Point } from './catalog'
import { fps } from './reel-model'
import { contacts, type Language } from './reel-tactics'
import { outcomeQuiz, smashEvent, type Question } from './quiz-outcomes'
import { makeQuiz, type Quiz } from './reel-quiz'

export type Wording = Pick<Quiz, 'question' | 'choices' | 'correct'>
export type Moment = {
  index: number
  time: number
  label: string
  proof: string
  uncertain: boolean
  quiz: Quiz
}

export function wordingError(draft: Wording) {
  const values = draft.choices.map(text => text.trim().toLowerCase())
  if (!draft.question.trim() || values.includes('')) return 'Complete the question and all the answers.'
  if (new Set(values).size !== values.length) return 'Choose distinct answers.'
  if (!values[draft.correct]) return 'Select the answer to reveal.'
}

export function customize(base: Quiz, draft: Wording): Quiz {
  const question = draft.question.trim()
  const choices = draft.choices.map(text => text.trim())
  const options = choices.map((name, i) => 'ABC'[i] + ' · ' + name).join('\n')
  const es = base.language === 'es'
  const caption = [base.pressure?.label || (choices.length === 2 && !base.named && base.player), question, options,
    choices.length === 3 && (es ? 'Elige antes de que siga el punto.' : 'Make your pick before play resumes.'),
    es ? '#Pádel #Táctica' : '#Padel #PadelTactics'].filter(Boolean).join('\n\n')
  return { ...base, question, choices, correct: draft.correct, caption }
}

// The contact index belongs to the original rally. Never re-number contacts after a trim.
export function quizMoments(point: Point, players: Entry['players'], from: number, to: number,
  language: Language, delay: number, lead: number, after = 6) {
  const hits = contacts(point, players, from, to, language)
  const result: Record<Question, Moment[]> = { shot: [], player: [], smash: [], pressure: [] }
  const short = (slot: number) => players[slot]?.name.trim().split(/\s+/).pop() || ''
  const itemByIndex = new Map(point.items.map(item => [item.index, item]))
  const describe = (i: number) => {
    const h = hits[i]
    return '#' + (h.index + 1) + ' ' + h.player + ' · ' + h.label
  }
  hits.forEach((hit, i) => {
    const { index, frame } = hit
    const item = itemByIndex.get(index)!
    const prev = hits[i - 1]
    const before = itemByIndex.get(index - 1)
    const gap = index > 0 && (!before || before.time >= item.time)
    const previous = prev && prev.index === index - 1 ? describe(i - 1) + ' → ' : ''
    const label = describe(i)
    const add = (kind: Question, quiz: Quiz, proof: string, uncertain = false) => {
      result[kind].push({ index, label, time: frame, proof, quiz,
        uncertain: uncertain || item.confidence === 'low' })
    }
    const shot = makeQuiz(hits, from, to, language, delay, lead, index)
    if (shot && !gap) add('shot', shot, previous + label)
    // Who plays next is known even if the scorer left the type of stroke unclassified.
    const freeze = Math.max(from + 9, frame - lead, (prev?.frame ?? from) + 2)
    if (before && !gap && Math.floor(before.slot / 2) !== Math.floor(item.slot / 2)
        && frame - freeze >= 5 && to - frame >= 18 && item.shot !== 'serve') {
      const first = item.slot < 2 ? 0 : 2
      const choices = [short(first), short(first + 1)]
      const q = { freeze, hold: delay * fps, contact: frame, correct: item.slot - first,
        question: language === 'es' ? '¿Quién juega la siguiente bola?' : 'Who hits the next ball?',
        choices, language, player: '', caption: '' }
      if (!wordingError(q)) add('player', customize(q, q), previous + label)
    }
    if (item.shot === 'smash') {
      const q = outcomeQuiz('smash', point, players, from, to, language, delay, lead, index, after)
      if (q) add('smash', q, label + ' → ' + (q.correct === 0 ? describe(i + 1) : 'Winner'),
        q.correct === 0 && itemByIndex.get(index + 1)?.confidence === 'low')
    }
    if (item.outcome !== 'live' && point.stakes && !gap) {
      const q = outcomeQuiz('pressure', point, players, from, to, language, delay, lead)
      if (q?.pressure) add('pressure', q, label + ' · ' + item.outcome + ' → ' + q.player + ' · ' + q.pressure.result)
    }
  })
  // Default to the tagged recovery even if its reply was itself a winning smash.
  const preferred = smashEvent(point)?.hit.index
  const recovery = result.smash.findIndex(m => m.index === preferred)
  if (recovery >= 0) result.smash.push(...result.smash.splice(recovery, 1))
  return result
}
