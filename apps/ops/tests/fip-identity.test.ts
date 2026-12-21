import { expect, it } from 'vitest'
import { searchFipPlayer } from '../src/lib/fip-player-search'
import { sameFipId, uniqueFipCandidate } from '../../../padelgod/src/lib/fip-identity'

const hits = ['Rodrigo', 'Carro'].map((surname, i) => ({
  player_id: i ? 'P219980' : 'P100030', name: 'Pablo', surname: 'García ' + surname,
  gender: 'male', nationality: 'ESP', rank: i ? 1600 : 80,
}))

async function search(name: string, rows = hits) {
  return searchFipPlayer({ name, country: 'ES', category: 'men', rankingHint: 80, requireUnique: true },
    { fetchFn: async () => Response.json(rows) })
}

it('keeps Carro distinct from Rodrigo in either search order', async () => {
  for (const pool of [hits, [...hits].reverse()]) {
    expect((await search('Pablo Garcia Carro', pool))?.playerId).toBe('P219980')
    expect(await search('Pablo Garcia', pool)).toBeNull()
  }
  expect(await search('Pablo Garcia Carro', hits.slice(0, 1))).toBeNull()
})

it('rejects ties and repeated identifiers across partners', async () => {
  expect(await search('Pablo Garcia Carro', hits.map(h => ({ ...h, surname: 'Garcia Carro' })))).toBeNull()
  expect(sameFipId('fip-P221068', 'P221068')).toBe(true)
  expect(sameFipId(null, null)).toBe(false)
})

it('keeps reversed names and rejects a different given name', () => {
  const match = (n: string, pool: string[]) => uniqueFipCandidate(n, pool, p => p, p => p)
  expect(match('Dobra Patric Andrei', ['Patric Andrei Dobra'])).toBe('Patric Andrei Dobra')
  expect(match('Tiago Santos', ['Tiago Santos Jr'])).toBeUndefined()
  expect(match('Huzaima Abdul Rehman', ['Huzaifa Abdul Rehman'])).toBeUndefined()
  expect(match('Cesar Del Cacho Cidoncha', ['Javier Del Cacho Cidoncha'])).toBeUndefined()
})
