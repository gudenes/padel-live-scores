import { expect, it } from 'vitest'
import type { Clip } from '../catalog'
import { rankingGoal, rankMoments } from '../moment-ranking'

const players = ['One','Two','Three','Four'].map(name => ({ id:name, name }))
const make = (number:number, recovery=false, pressure=false) => {
  const items = ['serve', 'return', recovery ? 'smash' : 'volley', recovery ? 'drop' : 'smash']
    .map((shot,index) => ({ index, shot, slot: index % 2 ? 2 : 0, time:index + 1, outcome:index === 3 ? 'winner' : 'live' }))
  return { ...items[3], name:'Three', point: { number, start:0, end:6, items, recovery,
    ...(pressure ? { stakes: {kind:'match',defending:'b',saved:true},
      score:{ winner:'b',set:2,game:'Adv–40',tie:false,before:'5–4',games:'4–5' } } : {}) } } as Clip
}
it('ranks the same candidates differently for discussion and repeat viewing', () => {
  const pressure = make(9,false,true), comeback = make(6,true)
  const pool = [make(1), comeback, pressure]
  expect(rankMoments(pool, players, 'comments')[0]).toMatchObject({clip:pressure, hook:'Match point saved'})
  expect(rankMoments(pool, players, 'replays')[0]).toMatchObject({clip:comeback, hook:'Smash recovery'})
  expect(rankMoments(pool, players, 'overall')).toHaveLength(3)
  expect(pool.map(c=>c.point.number)).toEqual([1,6,9])
})
it('demotes incomplete exchanges, uses a stable tie break and rejects invalid goals', () => {
  const broken = make(1,true)
  broken.point.items.splice(1,1)
  expect(rankMoments([make(3), broken, make(2)],players,'overall').map(p=>p.clip.point.number)).toEqual([2,3,1])
  expect(rankingGoal('comments')).toBe('comments')
  expect(rankingGoal('constructor')).toBeNull()
  expect(rankMoments([],players,'replays')).toEqual([])
})
