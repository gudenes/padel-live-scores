import { it, expect } from 'vitest'
import { matchTactics, playerTactics } from '../player-tactics'
import { convertSession, type SessionRow, type Match } from '../model'
import type { TimelinePoint } from '../../tracking'
import { freshDoc } from '../../model'

const point = (fields: Partial<TimelinePoint>) =>
  ({
    id: 'p',
    player: 1,
    outcome: 'winner',
    shot: 'volley',
    server: 0,
    winner: 'a',
    ...fields,
  }) as TimelinePoint
it('attributes the serve to the server, separates faults and derives zones from recorded bounces', () => {
  const slots = matchTactics([
    point({ opening: { servePlacement: 't' } }),
    point({ opening: { bounceX: 2, bounceY: 5 } }),
    point({ opening: { bounceX: 5, bounceY: 2, servePlacement: 'unknown' } }),
    point({ outcome: 'double_fault', winner: 'b' }),
    point({ opening: { servePlacement: 'unknown' } }),
    point({ outcome: 'unclassified' }),
    point({ server: 2, winner: 'b', opening: { bounceX: 0, bounceY: 6 } }),
  ])
  expect(slots[0]).toMatchObject({
    serves: 5,
    won: 4,
    doubleFaults: 1,
    placement: { t: 1, middle: 1, wide: 1 },
  })
  expect(slots[1].serves).toBe(0)
  expect(slots[2]).toMatchObject({ serves: 1, won: 1, placement: { t: 1, middle: 0, wide: 0 } })
})
it('excludes unconfirmed servers and counts earlier contacts without duplicating tagged endings', () => {
  const stats = matchTactics([point({ previousPlayer: 2, previousShot: 'block' })], {
    setup: { firstServer: 0, firstServerUnknown: true },
    rallies: [
      {
        id: 'p',
        point: {},
        touches: [1, 2, 1].map((player) => ({ player, order: [0, 1, 2, 3] })),
        observations: {
          version: 1,
          taps: [
            { index: 0, player: 1, shot: 'lob' },
            { index: 2, player: 1, shot: 'volley' },
          ],
        },
      },
    ],
  })
  expect(stats[0].serves).toBe(0)
  expect(stats[1].shots).toEqual({ lob: 1, volley: 1 })
  expect(stats[2].shots).toEqual({ block: 1 })
  const matches = [
    { players: [{ id: 'a' }, { id: 'b' }], tactics: stats },
    { players: [{ id: 'b' }, { id: 'a' }], tactics: stats },
  ] as Match[]
  expect(playerTactics(matches, 'b').shots).toEqual({ lob: 1, volley: 1 })
})
it('projects opening tags from replay, keeping undone points out of the selected profile', () => {
  const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id }))
  const event = {
    kind: 'point',
    player: 1,
    outcome: 'winner',
    smash: false,
    shot: 'volley',
    opening: { servePlacement: 'wide' },
  }
  const document = {
    ...freshDoc(),
    events: [event, event, { kind: 'undo' }].map((e, i) => ({
      ...e,
      id: String(i),
      at: '2026-01-01T10:00:00Z',
    })),
  }
  const m = convertSession({ players, document, source: 'admin' } as unknown as SessionRow, new Map())!
  expect(playerTactics([m], 'a')).toMatchObject({ serves: 1, placement: { wide: 1 } })
  expect(playerTactics([m], 'b').shots).toEqual({ volley: 1 })
})
it('does not infer serve direction from a tracked return or the receiver’s side', () => {
  const stats = matchTactics(
    [point({ player: 2, shot: 'return', opening: { returnSide: 'backhand', returnDirection: 'parallel' } })],
    {
      rallies: [{ id: 'p', point: {}, touches: [{ player: 2, order: [0, 1, 2, 3] }] }],
    },
  )
  expect(stats[0]).toMatchObject({ serves: 1, won: 1, placement: { t: 0, middle: 0, wide: 0 } })
  expect(stats[2].shots.return).toBe(1)
})
