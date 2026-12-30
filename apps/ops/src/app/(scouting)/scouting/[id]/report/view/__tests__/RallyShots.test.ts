// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { matchRecap } from '@/lib/scouting/match-recap'
import { rallySummary } from '@/lib/scouting/rally-summary'
import type { TimelinePoint } from '@/lib/scouting/tracking'
import MatchSnapshot, { snapshotMetrics } from '../MatchSnapshot'
import { RallyShots } from '../RallyShots'

afterEach(cleanup)
function sample(ends: (number | undefined)[], unknown = false) {
  const points = ends.map(
    (_, i) =>
      ({
        id: String(i),
        before: { phase: 'playing' },
        setPoint: { a: false, b: false },
        matchPoint: { a: false, b: false },
        server: 0,
        winner: 'a',
        player: 1,
        outcome: 'winner',
      }) as TimelinePoint,
  )
  const contacts = [
    { player: 0, shot: 'serve' as const, t: 5 },
    { player: 2, shot: 'return' as const, t: 6 },
    { player: 1, shot: 'volley' as const, t: 7 },
  ]
  return rallySummary(
    points,
    points.map(({ id }) => ({ id, contacts, confidence: undefined, changes: undefined, lets: undefined })),
    points.map(({ id }, i) => ({
      id,
      observations: { version: 1, serve: contacts[0] },
      end: { time: ends[i] },
    })),
    () => unknown,
  )
}
const players = ['Tapia', 'Coello', 'Lebron', 'Augsburger'].map((name) => ({
  name,
  id: name,
  shortName: name,
}))
it('pools active seconds rather than averaging rates and excludes invalid ends only from pace', () => {
  const s = sample([8, 14, undefined, 6])!
  expect(s).toMatchObject({
    contacts: 12,
    complete: 4,
    timedShots: 6,
    timed: 2,
    seconds: 12,
    pace: 30,
    length: 3,
    bands: [4, 0, 0, 0, 0],
  })
  expect(s.types.reduce((x, r) => x + r.total, 0)).toBe(s.contacts)
  expect(s.players[1]).toMatchObject({ share: 50, own: 4, pairShots: 8 })
  expect(sample([8], true)).toBeNull()
  expect(sample([undefined])!.pace).toBeNull()
})
it('keeps all-player pace when switching the distribution to a player', () => {
  const summary = sample([8, 14])!
  const { rerender } = render(createElement(RallyShots, { summary, players, scope: 'all', view: 'shots' }))
  expect(screen.getByText('6 shots')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Coello' }))
  expect(screen.getByText('2 shots')).toBeTruthy()
  expect(screen.getByText('Volley')).toBeTruthy()
  expect(screen.queryByText('Return')).toBeNull()
  expect(screen.getByText('Volley').parentElement?.textContent).toContain('100.0%')
  expect(screen.queryByText('Rally pace')).toBeNull()
  rerender(createElement(RallyShots, { summary, players, scope: 'all', view: 'pace' }))
  expect(screen.queryByText('Shot distribution')).toBeNull()
  expect(screen.getByText(/0.50 shots .*second/)).toBeTruthy()
})
function snapshot() {
  const points = [
    {
      id: '1',
      winner: 'a',
      breakPoint: 'a',
      matchPoint: { a: true, b: false },
      before: { phase: 'playing' },
    },
    {
      id: '2',
      winner: 'b',
      breakPoint: null,
      matchPoint: { a: false, b: false },
      before: { phase: 'playing' },
    },
  ] as TimelinePoint[]
  return {
    rallySummary: sample([undefined]),
    recap: ['The serving pair saved both break points.'],
    points,
    teams: [
      { team: 'a', won: 1, breaks: 1, breakPoints: 1 },
      { team: 'b', won: 1, breaks: 0, breakPoints: 0 },
    ],
    service: [
      { won: 1, points: 1 },
      { won: 0, points: 1 },
      { won: 0, points: 0 },
      { won: 0, points: 0 },
    ],
  } as Parameters<typeof snapshotMetrics>[0]
}
it('summarizes eight metrics, counts overlapping clutch flags once and distinguishes missing opportunities', () => {
  const data = snapshot()
  expect(snapshotMetrics(data).map((m) => m.values)).toEqual([
    ['1', '1'],
    ['50.0%', '—'],
    ['1 / 1', '—'],
    ['1 / 1', '0 / 1'],
    ['3'],
    ['3.00'],
    ['—'],
    ['1.00'],
  ])
  expect(snapshotMetrics({ ...data, rallySummary: null })).toHaveLength(4)
})

it('provides a path from Overview and shows missing timing as unavailable', () => {
  const summary = sample([undefined])!
  const onOpen = vi.fn()
  render(createElement(MatchSnapshot, { data: snapshot(), scope: '2', players, onOpen }))
  expect(screen.getByText('Set 2')).toBeTruthy()
  expect(screen.getByText('Set highlights')).toBeTruthy()
  expect(screen.getByText('The serving pair saved both break points.').closest('button')).toBeNull()
  const shots = screen.getByRole('button', { name: 'Shots tracked' })
  fireEvent.pointerEnter(shots)
  expect(shots.getAttribute('data-active')).toBe('true')
  expect(shots.contains(screen.getByText('View shot distribution →'))).toBe(true)
  fireEvent.pointerLeave(shots)
  expect(screen.queryByText('View shot distribution →')).toBeNull()
  expect(onOpen).not.toHaveBeenCalled()
  const targets = ['points', 'service', 'breaks', 'clutch', 'shots', 'length', 'pace', 'timing']
  snapshotMetrics(snapshot()).forEach(({ label }, i) => {
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(onOpen).toHaveBeenLastCalledWith(expect.objectContaining({ target: targets[i] }))
  })
  expect(screen.getByRole('region', { name: 'Match snapshot' }).querySelectorAll('img')).toHaveLength(4)
  const clutch = screen.getByRole('button', { name: 'Clutch points won' })
  fireEvent.focus(clutch)
  expect(clutch.contains(screen.getByText('View clutch point review →'))).toBe(true)
  expect(screen.getByText(/Each point counts once/)).toBeTruthy()
  fireEvent.keyDown(clutch, { key: 'Escape' })
  expect(screen.getByText(/1 of 2 rallies tracked/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Shot distribution/ }))
  expect(onOpen).toHaveBeenLastCalledWith(expect.objectContaining({ target: 'shots' }))
  render(createElement(RallyShots, { summary, players, scope: '1', view: 'pace' }))
  expect(screen.getByText('Rally end times unavailable')).toBeTruthy()
})

it('measures adjacent contacts within each rally, independent of the recorded end', () => {
  const s = sample([8, 14, undefined])!
  expect(s.gaps).toMatchObject({ count: 6, rallies: 3, mean: 1, median: 1, bins: [0, 0, 0, 6, 0, 0, 0] })
  expect(s.players[0].gaps).toMatchObject({ count: 0, mean: null, median: null })
  expect(s.players[1].gaps).toMatchObject({ count: 3, mean: 1 })
  expect(s.gaps.lengths[0]).toEqual({ count: 6, mean: 1 })
  expect(s.gaps.lengths[1]).toEqual({ count: 0, mean: null })
})
it('uses the receiving player, counts distinct rallies and handles boundaries on a long video clock', () => {
  const points = [
    {
      id: 'p',
      before: { phase: 'playing' },
      setPoint: { a: false, b: false },
      matchPoint: { a: false, b: false },
      server: 0,
      winner: 'a',
      player: 1,
      outcome: 'winner',
    } as TimelinePoint,
  ]
  const contacts = [0, 2, 1, 3, 1].map((player, i) => ({
    player,
    shot: i === 0 ? ('serve' as const) : ('volley' as const),
    t: 4600.23 + [0, 0.5, 1.25, 2.25, 4][i],
  }))
  const measure = () =>
    rallySummary(
      points,
      [{ id: 'p', contacts, confidence: undefined, changes: undefined, lets: undefined }],
      [{ id: 'p', observations: { version: 1, serve: contacts[0] } }],
      () => false,
    )
  const s = measure()!
  expect(s.gaps.bins).toEqual([0, 1, 1, 1, 0, 0, 1])
  expect(s.gaps.median).toBe(0.875)
  expect(s.players[1].gaps).toMatchObject({ count: 2, rallies: 1, mean: 1.25, median: 1.25 })
  expect(s.players[1].gaps.lengths[1]).toEqual({ count: 2, mean: 1.25 })
  expect(s.pairIntervals).toEqual([{ count: 2, mean: 1.25 }, { count: 2, mean: 0.75 }])
  expect(s.rallyWins[1].pairs).toEqual([{ won: 1, winRate: 100 }, { won: 0, winRate: 0 }])
  contacts[2].t = contacts[1].t
  expect(measure()).toBeNull()
})
it('switches interval and length views and handles a player with only serves', () => {
  render(createElement(RallyShots, { summary: sample([12, 18])!, players, scope: 'all', view: 'pace' }))
  const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  expect(screen.getByText('4 intervals · 2 rallies')).toBeTruthy()
  tap('Rally length')
  expect(screen.getByRole('list', { name: 'Average time by rally length' })).toBeTruthy()
  tap('Coello')
  expect(screen.getByText('2 intervals · 2 rallies')).toBeTruthy()
  tap('Tapia')
  expect(screen.getByText('No consecutive contacts for this selection.')).toBeTruthy()
  tap('All players')
  expect(screen.getByText('4 intervals · 2 rallies')).toBeTruthy()
})

it('inspects intervals by hover and keyboard without losing the player selection', () => {
  render(createElement(RallyShots, { summary: sample([8, 14])!, players, scope: 'all', view: 'pace' }))
  fireEvent.click(screen.getByRole('button', { name: 'Coello' }))
  const detail = '1–1.25 s · 2 of 2 intervals · 100.0%'
  const bar = screen.getByRole('listitem', { name: detail })
  fireEvent.pointerEnter(bar)
  expect(screen.getByText(detail)).toBeTruthy()
  fireEvent.pointerLeave(bar)
  expect(screen.queryByText(detail)).toBeNull()
  fireEvent.focus(bar)
  expect(screen.getByText(detail)).toBeTruthy()
  fireEvent.keyDown(bar, { key: 'Escape' })
  expect(screen.queryByText(detail)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Rally length' }))
  const length = '1–4 shots · 1.00 s average · 2 intervals'
  fireEvent.focus(screen.getByRole('listitem', { name: length }))
  expect(screen.getByText(length)).toBeTruthy()
})

it('compares the selected shot mix against the same set on a stable percentage axis', () => {
  render(createElement(RallyShots, { summary: sample([8, 14])!, players, scope: '1', view: 'shots' }))
  expect(screen.getByText('100%')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Coello' }))
  expect(screen.getByText('100%')).toBeTruthy()
  expect(
    screen.getByRole('group', { name: 'Volley · 2 of 2 shots · 100.0% · All players 33.3%' }),
  ).toBeTruthy()
})

it('keeps distribution totals independent of the selected player', () => {
  render(createElement(RallyShots, { summary: sample([8, 14])!, players, scope: 'all', view: 'pace' }))
  expect(screen.getByRole('listitem', { name: '1–4 shots · 2 rallies · 100.0%' })).toBeTruthy()
  expect(screen.getByRole('listitem', { name: '1–1.25 s · 4 of 4 intervals · 100.0%' })).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Shot distribution' })).toBeNull()
  expect(screen.queryByText(/Lime|Coral/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Lebron' }))
  const bar = screen.getByRole('listitem', { name: '1–4 shots · 2 rallies · 100.0%' })
  fireEvent.pointerEnter(bar)
  expect(screen.getByText('1–4 shots · 2 rallies · 100.0%')).toBeTruthy()
  expect(screen.queryByText(/Lime|Coral/)).toBeNull()
})

it('uses the pre-point game score, adds the closing tiebreak point and scopes the winner count', () => {
  const points = [
    {
      ...snapshot().points[0],
      number: 60,
      winner: 'b',
      before: { phase: 'playing', sets: [{ a: 5, b: 5 }] },
      after: { phase: 'playing', sets: [{ a: 5, b: 6 }] },
      breakConverted: true,
    },
    {
      ...snapshot().points[0],
      number: 152,
      id: 'end',
      winner: 'b',
      before: {
        phase: 'tiebreak',
        sets: [
          { a: 5, b: 7 },
          { a: 6, b: 6 },
        ],
        currentGame: { a: 5, b: 6 },
      },
      after: {
        phase: 'finished',
        sets: [
          { a: 5, b: 7 },
          { a: 6, b: 7 },
        ],
      },
    },
  ] as TimelinePoint[]
  const input = {
    points,
    players,
    stats: [2, 3, 4, 5].map((winners) => ({ winners })),
    summary: sample([12, 18]),
    partial: false,
    fullMatch: true,
    finished: true,
  }
  const recap = matchRecap(input)
  expect(recap).toEqual([
    'Lebron and Augsburger broke at 5–5 in Set 1, the only break of the match.',
    'Lebron and Augsburger won the Set 2 tiebreak 7–5 to close out the match.',
    'Augsburger hit 5 of the pair’s 9 winners.',
    '2 of 2 tracked rallies lasted 1–4 shots (100%).',
  ])
  expect(matchRecap({ ...input, partial: true })[0]).not.toContain('only break')
  expect(matchRecap({ ...input, finished: false })[0]).not.toContain('only break')
  expect(matchRecap({ ...input, points: [] })).toEqual([])
})

it('pools both partners’ incoming contacts and credits points won on errors by rally length', () => {
  const point = {
    id: 'one', before: { phase: 'playing' }, setPoint: { a: false, b: false },
    matchPoint: { a: false, b: false }, server: 0, winner: 'b', player: 1, outcome: 'unforced',
  } as TimelinePoint
  const contacts = [0, 2, 1, 3, 0, 2, 1].map((player, i) => ({
    player, shot: i === 0 ? ('serve' as const) : ('volley' as const), t: [0, 1, 1.5, 2.5, 4.5, 5.5, 6][i],
  }))
  const summary = rallySummary(
    [point], [{ id: 'one', contacts, confidence: undefined, changes: undefined, lets: undefined }],
    [{ id: 'one', observations: { version: 1, serve: contacts[0] } }], () => false,
  )!
  expect(summary.pairIntervals[0]).toEqual({ count: 3, mean: 1 })
  expect(summary.rallyWins[1].pairs).toEqual([{ won: 0, winRate: 0 }, { won: 1, winRate: 100 }])
  render(createElement(RallyShots, { summary, players, scope: '1', view: 'pace' }))
  const band = screen.getByRole('group', { name: '5–9 shots' })
  expect(within(band).getByText('1 rally · 100.0%')).toBeTruthy()
  expect(within(band).getByText('100.0%').parentElement?.textContent).toContain('Lebron / Augsburger')
  expect(within(band).getByText('0.0%').parentElement?.textContent).toContain('Tapia / Coello')
  expect(screen.getByRole('group', { name: '20+ shots' }).textContent).not.toContain('0 won')
  for (const [name, mean] of [['Tapia', '2.00 s'], ['Coello', '0.50 s']]) {
    fireEvent.click(screen.getByRole('button', { name }))
    expect(screen.getByText('Average interval').parentElement?.querySelector('strong')?.textContent).toBe(mean)
    expect(screen.getByText(/Pair average/).textContent).toContain('1.00 s')
    expect(within(band).getByText('100.0%').parentElement?.textContent).toContain('Lebron / Augsburger')
  }
})
