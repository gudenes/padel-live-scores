import { expect, it } from 'vitest'
import type { Point } from '../catalog'
import { contacts, recent, postCaption } from '../reel-tactics'
const players = [{ name: 'Agustin Tapia', id:'0' }, { name:'Leo Augsburger', id:'1' }]
const point = { items: ['serve','volley','lob','smash'].map((shot, i) => ({
  shot, time: i + 1, slot: (i+1)%2, outcome: i === 3 ? 'winner' : 'live',
})) } as Point
it('uses only timed contacts in the trim with no spoilers at playback', () => {
  const full = contacts(point, players, 30, 121, 'en')
  expect(recent(full, 29)).toEqual([])
  expect(recent(full, 60).map(s => s.label)).toEqual(['Serve','Volley'])
  expect(recent(full,120).map(s => s.player)).toEqual(['Tapia','Augsburger','Tapia'])
  expect(postCaption(full,'en')).toContain('Tapia hits the winner.')
  const trimmed = contacts(point, players, 60, 120, 'en')
  expect(trimmed.map(s=>s.label)).toEqual(['Volley','Lob'])
  expect(postCaption(trimmed,'en')).not.toMatch(/winner|smash|serve/)
  expect(postCaption([],'en')).toBe('')
})
it('uses the Spanish shot vocabulary and only attributes a recorded finish', () => {
  const hits = contacts(point, players, 0, 130, 'es')
  expect(postCaption(hits,'es')).toContain('Tapia · volea → Augsburger · globo → Tapia · remate')
  expect(postCaption(hits,'es')).toContain('Golpe ganador de Tapia.')
  expect(postCaption([{...hits[3],outcome:'forced'}],'es')).toContain('Error forzado.')
})
