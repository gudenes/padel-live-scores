import { expect, it } from 'vitest'
import { reelCamera } from '../reel-artwork'
import { matchInfo } from '../reel-brand'
import { answerMotion, countdown, makeQuiz, sourceFrame, remainingFrames } from '../reel-quiz'
import type { Hit } from '../reel-tactics'
import { quizAudio } from '../quiz-audio'
import * as mb from 'mediabunny'

const lob: Hit = { frame: 55, player: 'Augsburger', shot: 'lob', label: 'Lob', outcome: 'live' }
const smash: Hit = { frame: 72, player: 'Tapia', shot: 'smash', label: 'Smash', outcome: 'winner' }
const quiz = makeQuiz([lob,smash], 0, 130, 'en', 3, 18)!
it('keeps the previous contact visible before freezing and offers three distinct choices', () => {
  expect(quiz.freeze).toBe(57)
  expect(quiz.contact).toBe(72)
  expect(new Set(quiz.choices).size).toBe(3)
  expect(quiz.choices[quiz.correct]).toBe('Smash')
  expect(quiz.caption).not.toMatch(/winner|answer|Tapia/i)
  const es = makeQuiz([lob,smash],0,130,'es',2,9)!
  expect(es.choices[es.correct]).toBe('Remate')
  expect(es.caption).toContain('¿Qué golpe')
  expect(es.freeze).toBe(63)
})
it('inserts exactly three seconds with no skipped match frames', () => {
  expect([56,57,86,87,117,146,147].map(f => countdown(f,quiz))).toEqual([0,3,3,2,1,1,0])
  expect([56,57,86,87,117,146,147,148,162,219].map(f => sourceFrame(f,quiz))).toEqual([56,57,57,57,57,57,57,58,72,129])
})
it('skips unknown, unwatchably short, and serve-only targets', () => {
  for (const shot of ['unknown','other','serve','unlisted']) expect(makeQuiz([{...lob,shot}],0,120,'es',3,18)).toBeUndefined()
  expect(makeQuiz([lob],54,120,'en',3,9)).toBeUndefined()
  expect(makeQuiz([lob],0,59,'en',3,9)).toBeUndefined()
  expect(makeQuiz([lob,smash],0,80,'en',3,9)?.contact).toBe(55)
})
it('splits audio at the freeze and restores it without dropping samples', () => {
  const block = (timestamp: number) => new mb.AudioSample({data:new Float32Array([1,2,3,4,5,6]),format:'f32',numberOfChannels:2,sampleRate:48000,timestamp})
  const process = quizAudio(mb,quiz,0)
  const input = block(57/30-1/48000)
  const output = process(input)
  expect(output.numberOfFrames).toBe(144003)
  const samples = new Float32Array(2*output.numberOfFrames)
  output.copyTo(samples,{format:'f32',planeIndex:0})
  expect(Array.from(samples.slice(0,4))).toEqual([1,2,0,0])
  expect(Array.from(samples.slice(-6))).toEqual([0,0,3,4,5,6])
  const next = process(block(2))
  expect(next.timestamp).toBe(5)
  input.close()
  output.close()
  next.close()
})

it('displays the tournament and actual round in both languages without using the match date', () => {
  const match = {tournament:'Premier Padel Finals · 2026', round:'Quarterfinals', location:'Barcelona', detail:'Quarterfinals · 11 Dec'}
  expect(matchInfo(match,'en')).toEqual({title:'Barcelona Premier Finals',subtitle:'Quarterfinals  ·  2026'})
  expect(matchInfo(match,'es').subtitle).toBe('Cuartos de final  ·  2026')
  expect(matchInfo({...match, round:'Final'},'es').subtitle).toBe('Final  ·  2026')
  expect(matchInfo({ tournament: 'Madrid P1', location:'Madrid', detail:'Semifinals · 02 Sep' },'es').subtitle).toBe('Semifinales')
})

import { mixChallenges, outcomeQuiz, smashEvent, stakesFor } from '../quiz-outcomes'
import type { Point, Clip } from '../catalog'
import type { TimelinePoint } from '@/lib/scouting/tracking'

const players = ['Agustín Tapia', 'Arturo Coello', 'Juan Lebrón', 'Leo Augsburger'].map(name => ({ name, id: name }))
const attack = { index: 4, shot: 'smash', time: 2, slot: 1, outcome: 'live', previous: '', style: '', side: '' }
const reply = { ...attack, index: 5, slot: 2, time: 3, outcome: 'winner' }
const recovered = { start: 0, end: 4, recovery: true, items: [attack, reply] } as Point
const winner = { ...recovered, recovery: false, items: [{ ...attack, outcome: 'winner' }] }
const pressure = (p: Partial<TimelinePoint>) => stakesFor(p as TimelinePoint)

it('keeps the original vertical zoom, clamps the crop, and advances the ring every frame', () => {
  expect(reelCamera(960, 'follow').height).toBe(1660)
  expect(reelCamera(0, 'follow').left).toBe(0)
  expect(reelCamera(1800, 'full')).toMatchObject({ left: 0, width: 1080 })
  expect([57,58,86,87,146,147].map(f => remainingFrames(f,quiz))).toEqual([90,89,61,60,1,0])
})
it('uses the returned smash, even for a winning counter-smash or a later loss', () => {
  const q = outcomeQuiz('smash', recovered, players, 0, 165, 'es', 3, 18)
  expect(q).toMatchObject({ freeze: 66, contact: 90, correct: 0, player: 'Lebrón', question: '¿La devuelve Lebrón?' })
  expect(smashEvent({ ...recovered, items: [attack, { ...reply, outcome: 'live' },
    { ...attack, index: 6, time: 3.8, shot: 'volley', outcome: 'winner' }] })?.recovered).toBe(true)
  expect(outcomeQuiz('smash', winner, players, 0, 165, 'en', 3, 18)).toMatchObject({contact: 120, correct: 1})
})
it('skips missing or failed replies and trims that cut off the answer', () => {
  for (const patch of [{index: 6}, {slot: 0}, {outcome: 'forced'}])
    expect(smashEvent({...recovered, items: [attack, {...reply, ...patch}]})).toBeUndefined()
  expect(outcomeQuiz('smash', winner, players, 0, 121, 'en', 3, 18)).toBeUndefined()
})
it('credits the winning pair and waits until the point ends to resolve a break or match point', () => {
  const stakes = pressure({winner: 'b', breakPoint: 'a'})
  const score = { winner: 'b' as const, set: 1, tie: false, before: '3–2', games: '2–3', game: '40–30' }
  const q = outcomeQuiz('pressure', {...winner, stakes, score, items: [{ ...winner.items[0], slot: 2 }]}, players, 0, 165, 'en', 3, 18)
  expect(q).toMatchObject({freeze: 42, contact: 120, correct: 1, player: 'Lebrón / Augsburger', pressure:{result:'Break point saved'}})
  expect(pressure({winner:'a',breakPoint:'a'})).toEqual({kind:'break',defending:'b',saved:false})
  expect(pressure({winner:'b',breakPoint:'b',matchPoint:{a:false,b:true}})).toEqual({kind:'match',defending:'a',saved:false})
  expect(pressure({winner:'b'})).toBeUndefined()
})
it('balances the quiz mix, keeps the selected rally first, and avoids duplicates', () => {
  const pool = [recovered, winner, winner, winner].map((point,i) => ({point,key:String(i),outcome:'winner'} as Clip))
  const mix = mixChallenges(pool, 'smash', pool[3])
  expect(mix).toEqual([pool[3],pool[0]])
})

it('keeps choices neutral until contact, traces a ring, then centers and settles the winner', () => {
  for (const frame of [-60,-5,-1]) expect(answerMotion(frame)).toMatchObject({ring:0,dim:0,lock:0})
  expect(answerMotion(3).ring).toBeGreaterThan(0)
  expect(answerMotion(3).ring).toBeLessThan(1)
  expect(answerMotion(8).ring).toBe(1)
  expect(answerMotion(15)).toMatchObject({lock:1,dim:1})
  expect(answerMotion(15).pulse).toBeGreaterThan(.9)
  expect(answerMotion(42)).toMatchObject({lock:1,fade:1,rippleOpacity:0})
  expect(answerMotion(90).fade).toBe(1)
  expect(answerMotion(120).fade).toBe(0)
  expect(answerMotion(132, 133).fade).toBe(1)
})
