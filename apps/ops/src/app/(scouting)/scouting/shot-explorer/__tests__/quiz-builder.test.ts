import { it, expect } from 'vitest'
import type { Point } from '../catalog'
import { quizMoments, customize, wordingError } from '../quiz-builder'
const players = ['Tapia', 'Coello', 'Lebrón', 'Augsburger'].map(name => ({ name, id: name }))
const point = {
  start: 0, end: 6, recovery: true,
  items: ['serve', 'return', 'unknown', 'smash', 'smash'].map((shot, index) => ({
    index, time: index + 1, slot: [0,2,1,3,0][index], shot, outcome: index === 4 ? 'winner' : 'live',
  })),
} as Point
const options = quizMoments(point, players, 0, 225, 'en', 3, 18)
it('uses player identity independently of shot classification and shows both possible teammates', () => {
  expect(options.shot.map(m => m.index)).toEqual([1, 3, 4])
  expect(options.player.map(m => m.index)).toEqual([1, 2, 3, 4])
  expect(options.player[1].quiz).toMatchObject({ correct: 1, choices: ['Tapia', 'Coello'], contact: 90, freeze: 72 })
  expect(options.player[1].quiz.player).toBe('')
  expect(options.pressure).toEqual([])
})
it('can choose a recovery or the winning counter-smash while defaulting to the recovery', () => {
  expect(options.smash.map(m => [m.index, m.quiz.correct])).toEqual([[4,1],[3,0]])
  expect(options.smash.at(-1)?.proof).toContain('Augsburger · Smash → #5 Tapia')
  expect(quizMoments(point, players, 130, 225, 'es', 3, 18).smash.map(m => m.index)).toEqual([4])
})
it('does not silently fill missing contacts and flags low confidence', () => {
  const partial = { ...point, items: point.items.filter(i => i.index !== 1)
    .map(i => ({ ...i, confidence: 'low' as const })) }
  const picked = quizMoments(partial, players, 0, 225, 'es', 2, 18)
  expect(picked.player.some(m => m.index === 2)).toBe(false)
  expect(picked.player.at(-1)?.uncertain).toBe(true)
  expect(picked.player.at(-1)?.quiz.caption).toContain('¿Quién')
})
it('updates the exported wording, answer key and caption without changing the saved quiz or its timing', () => {
  const q = options.smash.at(-1)!.quiz
  const draft = { question: ' Can the defense get it? ', choices: ['No', 'Yes'], correct: 1 }
  const edited = customize(q, draft)
  expect(edited.caption).toContain('Can the defense get it?\n\nA · No\nB · Yes')
  expect(edited).toMatchObject({ correct: 1, freeze: q.freeze, contact: q.contact })
  expect(q.correct).toBe(0)
  expect(wordingError(edited)).toBeUndefined()
  for (const choices of [['  ', 'No'], [' NO', 'no']]) expect(wordingError({ ...draft, choices })).toBeTruthy()
})

it('moves the smash pause to contact without changing which reply reveals the answer', () => {
  const atContact = quizMoments(point, players, 0, 225, 'en', 3, 18, 0).smash.at(-1)!.quiz
  expect(atContact).toMatchObject({freeze:120, contact:150, correct:0})
  expect(options.smash.at(-1)?.quiz.freeze).toBe(126)
})
it('names only a recorded returner and keeps the winning smash team question neutral', () => {
  const q = options.smash.at(-1)!.quiz
  expect(q.question).toBe('Can Tapia get it back?')
  expect(q.player).toBe('Tapia')
  expect(q.caption.match(/Tapia/g)).toHaveLength(1)
  expect(options.smash[0].quiz.question).toBe('Can they return the smash?')
  const es = quizMoments(point,players,0,225,'es',3,18).smash.at(-1)!.quiz
  expect(es.question).toBe('¿La devuelve Tapia?')
})

import { createInitialState, apply } from '@/lib/scouting/scoring'
import { pressure, type TimelinePoint } from '@/lib/scouting/tracking'
import { pressureScore } from '../pressure-story'
import { stakesFor } from '../quiz-outcomes'
import { reelIdeas } from '../reel-ideas'

it('separates the forced error from the first-set winner and rejects a conflicting scoreboard', () => {
  const before = createInitialState({ format:'bo3', goldenPoint:false, superTiebreak:false, setTiebreakAt:6 })
  before.sets = [{a:5,b:6}]
  before.currentGame = {a:40,b:'Adv'}
  before.servingTeam = 'b'
  const after = apply(before, {kind:'point_for',team:'b'})
  const p = { before, after, winner:'b', ...pressure(before) } as TimelinePoint
  const finish = { ...point, set: 1, stakes: stakesFor(p), score: pressureScore(p),
    items: point.items.map((it,i) => i === 4 ? {...it,shot:'groundstroke',outcome:'forced'} : it) }
  for (const language of ['en','es'] as const) {
    const q = quizMoments(finish,players,0,225,language,3,18).pressure[0].quiz
    expect(q.choices[q.correct]).toBe('Lebrón / Augsburger')
    expect(q.pressure?.result).toBe('Set 1 · 7–5')
    expect(q.caption).not.toMatch(/Converted|7–5/)
    expect(customize(q,q).caption).toBe(q.caption)
    expect(reelIdeas(finish,players,language)[0]).toMatchObject({kind:'pressure',index:4})
  }
  expect(pressureScore({...p,after:before})).toBeUndefined()
  expect(pressureScore({...p,winner:'a'})).toBeUndefined()
  const conflict = {...finish,items:finish.items.map(i => i.index===4 ? {...i,slot:2} : i)}
  expect(quizMoments(conflict,players,0,225,'en',3,18).pressure).toHaveLength(0)
})
