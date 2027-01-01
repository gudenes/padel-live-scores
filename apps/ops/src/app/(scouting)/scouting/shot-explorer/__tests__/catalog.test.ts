import { describe, it, expect } from 'vitest'
import type { TimelinePoint } from '@/lib/scouting/tracking'
import { scouterRouteAllowed } from '@/lib/scouting-permissions'
import { momentCaption, momentGroups, durationGroup, runtime } from '../moments'
import { catalog, flatten, matchesTerms, searchTerms, range, type Rally } from '../catalog'

const point = {
  id: 'a',
  number: 59,
  before: { sets: [{}] },
  player: 1,
  outcome: 'unforced',
  shot: 'volley',
  side: 'backhand',
} as TimelinePoint
const rally: Rally = {
  id: 'a',
  point: {},
  start: { time: 10 },
  end: { time: 18 },
  observations: { version: 1, serve: { player: 0, t: 10 }, taps: [{ index: 0, player: 2, shot: 'lob' }] },
  touches: [
    { player: 2, order: [], snapshot: { time: 12 } },
    { player: 1, order: [], snapshot: { time: 15 } },
  ],
}
const read = (r: Rally = rally) =>
  flatten(
    catalog([point], [r], 20),
    ['Player', 'Agustín Tapia', 'Other'].map((name) => ({ name, id: name })),
  )
describe('Shot Explorer', () => {
  it('merges the terminal touch only once and keeps preceding shots in play', () => {
    expect(read().map((c) => [c.shot, c.outcome])).toEqual([
      ['serve', 'live'],
      ['lob', 'live'],
      ['volley', 'unforced'],
    ])
    expect(read({ ...rally, touches: rally.touches?.slice(0, 1) }).map((c) => c.outcome)).toEqual([
      'live',
      'live',
    ])
  })
  it('excludes undone rallies and invalid clocks', () => {
    expect(read({ ...rally, undone: true })).toHaveLength(0)
    expect(read({ ...rally, end: { time: 22 } })).toHaveLength(0)
    expect(read({ ...rally, start: { time: 13 } }).map((c) => c.time)).toEqual([15])
  })
  it('combines keywords with exact point numbers and only the immediately prior shot', () => {
    const clips = read()
    const find = (text: string) => clips.filter((c) => matchesTerms(c, searchTerms(text)))
    expect(find('Tapia backhand volley UE after a lob')).toEqual([clips[2]])
    expect(find('Tapia unforced errors set 1')).toEqual([clips[2]])
    expect(find('Tapia after a serve')).toHaveLength(0)
    expect(find('P5')).toHaveLength(0)
    expect(find('P59')).toHaveLength(3)
  })
  it('bounds playback to the selected rally', () => {
    const clips = read()
    expect(range(clips[0], 'Shot')).toEqual([10, 12.5])
    expect(range(clips[2], 'Shot')).toEqual([12.5, 17.5])
    expect(range(clips[2], 'Build-up')).toEqual([10, 17.5])
    expect(range(clips[2], 'Full rally')).toEqual([10, 18])
  })
  it.each([true, false])('gives scoped staff read-only access (viewer=%s)', (viewer) => {
    for (const path of [
      '/scouting/shot-explorer',
      '/scouting/shot-explorer/frame',
      '/scouting/shot-explorer/reel',
    ]) {
      expect(scouterRouteAllowed(path, 'GET', viewer)).toBe(true)
      expect(scouterRouteAllowed(path, 'POST', viewer)).toBe(false)
      expect(scouterRouteAllowed(path + '/admin', 'GET', viewer)).toBe(false)
    }
  })
})

describe('Match moments', () => {
  it('prioritizes match point over set and break, and keeps only one clip per rally in a shelf', () => {
    const pressure = {
      ...point,
      matchPoint: { a: true, b: false },
      setPoint: { a: true, b: false },
      breakPoint: 'a' as const,
      smashRecovery: true,
    }
    const clips = flatten(
      catalog([pressure], [rally], 20),
      ['A', 'B', 'C'].map((name) => ({ name, id: name })),
    )
    const groups = momentGroups(clips)
    expect(groups['All rallies']).toEqual([clips[2]])
    expect(groups['Pressure points'].map((c) => c.point.pressure)).toEqual(['Match point'])
    expect(groups['Smash recoveries']).toEqual([clips[2]])
    expect(groups['Winning finishes']).toHaveLength(0)
    expect(range(groups['Pressure points'][0], 'Full rally')).toEqual([10, 18])
  })

  it('ranks long rallies by shot count and keeps duration labels and filters consistent', () => {
    const c = read()[2]
    const clips = [11, 12, 25].map((n, i) => ({
      ...c,
      point: { ...c.point, id: String(n), items: Array(n).fill(c.point.items[2]), end: 10 + [14, 15, 78][i] },
    }))
    expect(momentGroups(clips)['Long rallies']).toEqual([clips[2], clips[1]])
    expect(clips.map(durationGroup)).toEqual(['Under 15s', '15–29s', '30s+'])
    expect(momentCaption(clips[2])).toEqual({ title: '25-shot rally', detail: 'Tapia · Unforced error' })
    expect(momentCaption(clips[2], 'Championship point')).toEqual({
      title: 'Championship point',
      detail: '25 shots · Tapia',
    })
    expect(clips.map(runtime)).toEqual(['0:14', '0:15', '1:18'])
  })
})
