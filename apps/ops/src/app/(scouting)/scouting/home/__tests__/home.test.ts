// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { projectDetails, projectDescription } from '../project-summary'
import { summarize } from '../briefing'
import { captureTotal, captureBreakdown } from '../capture-totals'
import { catalog } from '../catalog'
import { QualityCard } from '../QualityCard'
import { PlayExample } from '../PlayExample'
import { Home } from '../Home'
import { scouterRouteAllowed, staffLanding } from '@/lib/scouting-permissions'

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => nav }))
const project = {
  id: 'shared-abc',
  name: 'Barcelona',
  scope: 'Final',
  access: 'Shared with you',
  counts: { total: 14, completed: 8, in_progress: 3, needs_review: 2, not_started: 1 },
}
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('routes staff to Home while retaining read-only viewer limits', () => {
  expect(staffLanding({ isOperator: true })).toBe('/scouting/home')
  expect(staffLanding({ isScouter: true })).toBe('/scouting/home')
  expect(staffLanding({ isViewer: true })).toBe('/scouting')
  expect(scouterRouteAllowed('/scouting/home', 'GET')).toBe(true)
  expect(scouterRouteAllowed('/scouting/home', 'GET', true)).toBe(false)
  expect(scouterRouteAllowed('/scouting/home', 'POST')).toBe(false)
  expect(scouterRouteAllowed('/scouting/home/examples', 'GET')).toBe(true)
  expect(scouterRouteAllowed('/scouting/home/examples', 'GET', true)).toBe(false)
  expect(scouterRouteAllowed('/scouting/home/examples', 'POST')).toBe(false)
})
function withProject() {
  const details = projectDetails(
    [
      { id: 'b', duration: '1:12', scheduled_at: '2026-03-20' },
      { id: 'a', duration: '0:00', scheduled_at: '2026-01-03' },
    ],
    new Map([
      ['a', 'completed'],
      ['b', 'needs_review'],
    ]),
  )
  const { container } = render(createElement(Home, { projects: [{ ...project, details }] }))
  const dialog = container.querySelector<HTMLDialogElement>('dialog[aria-labelledby="project-title"]')!
  dialog.showModal = () => {
    dialog.open = true
  }
  dialog.close = () => {
    dialog.open = false
  }
}
it('summarizes the project and its stages in place', () => {
  withProject()
  expect(screen.getByText('57%')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Project summary for Barcelona' }))
  expect(screen.getByRole('dialog', { name: 'Barcelona' })).toBeTruthy()
  expect(screen.getByText('3 Jan 2026 – 20 Mar 2026')).toBeTruthy()
  expect(screen.getByText('1h 12m')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Completed 8' }))
  expect(screen.getByText('Match duration unavailable.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Close project summary' }))
  fireEvent.click(screen.getByRole('button', { name: /2 Needs review/ }))
  expect(screen.getByText('Needs review · 2 matches')).toBeTruthy()
  expect(screen.getByText('20 Mar 2026')).toBeTruthy()
  expect(nav.push).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Close project summary' }))
  fireEvent.click(screen.getByRole('button', { name: /Scouting progress/ }))
  expect(screen.queryByRole('button', { name: /2 Needs review/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Refresh progress' }))
  expect(nav.refresh).toHaveBeenCalled()
})
it('summarizes one matching project or searches the match catalog', () => {
  withProject()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'barce' } })
  fireEvent.submit(screen.getByRole('search'))
  expect(nav.push).not.toHaveBeenCalled()
  expect(screen.getByRole('dialog', { name: 'Barcelona' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Close project summary' }))
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Coello & Tapia' } })
  fireEvent.submit(screen.getByRole('search'))
  expect(nav.push).toHaveBeenCalledWith('/scouting?view=all&q=Coello%20%26%20Tapia')
})
it('shows updates even when a project cannot load', () => {
  render(createElement(Home, { projects: null }))
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(screen.getByRole('button', { name: /Switch between shots/ })).toBeTruthy()
})

it('rounds percentages the same way as the full project view', () => {
  const counts = { total: 16, completed: 15, in_progress: 0, needs_review: 0, not_started: 1 }
  render(createElement(Home, { projects: [{ ...project, counts }] }))
  expect(screen.getByText('94%')).toBeTruthy()
})
it('opens and cycles examples without routing away or clearing a search', () => {
  const { container } = render(createElement(Home, { projects: [project] }))
  // jsdom has no native dialog methods. Limit the shim to this instance.
  const dialog = container.querySelector('dialog')!
  dialog.showModal = () => {
    dialog.open = true
  }
  dialog.close = () => {
    dialog.open = false
  }
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'barce' } })
  fireEvent.click(screen.getByRole('button', { name: /Switch between shots/ }))
  expect(screen.getByRole('dialog', { name: /Switch between/ })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Full rally' }))
  expect(screen.getByText(/lob before/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Next update/ }))
  expect(screen.getByRole('dialog', { name: /Rally pace/ })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '20+ shots' }))
  expect(screen.getByText(/Pair B won/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Next update/ }))
  expect(screen.getByRole('dialog', { name: /Sort by rally/ })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Close update' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(nav.push).not.toHaveBeenCalled()
  expect(screen.getByDisplayValue('barce')).toBeTruthy()
})
it('counts overlapping matches once for project coverage', () => {
  const summary = summarize([
    {
      name: 'Pair',
      states: new Map([
        ['1', 'completed'],
        ['2', 'in_progress'],
        ['3', 'needs_review'],
        ['4', 'not_started'],
      ]),
    },
    {
      name: 'Finals',
      states: new Map([
        ['1', 'completed'],
        ['5', 'not_started'],
      ]),
    },
  ])
  expect(summary.ids).toHaveLength(5)
  expect(summary.completedIds).toEqual(['1'])
})
it('shows player coverage, removes match queues, and filters to thin samples', () => {
  const people = ['Coello', 'Tapia', 'Libaak'].map((name, i) => ({
    name,
    id: '00000000-0000-4000-8000-00000000000' + i,
    avatar_url: null,
    country: null,
    category: null,
    ranking: null,
    total: 2,
    completed: i,
  }))
  const { container } = render(
    createElement(Home, { projects: [project], overview: { total: 2, completed: 2, projects: 1, people } }),
  )
  const dialog = container.querySelector('dialog')!
  dialog.showModal = () => {
    dialog.open = true
  }
  expect(screen.queryByText('Up next')).toBeNull()
  expect(screen.queryByText('Open match')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Explore player coverage' }))
  fireEvent.click(screen.getByRole('button', { name: /0–1 matches/ }))
  expect(screen.getByText('Coello')).toBeTruthy()
  expect(screen.queryByText('Libaak')).toBeNull()
  expect(nav.push).not.toHaveBeenCalled()
})
it('groups current metrics and expands matches on search', () => {
  const names = catalog.flatMap((g) => g.items.map((m) => m.name))
  expect(new Set(names).size).toBe(names.length)
  expect(catalog.some((g) => g.scope === 'Reference')).toBe(false)
  const { container } = render(
    createElement(Home, {
      projects: [],
      catalog,
    }),
  )
  const dialog = container.querySelector('dialog')!
  dialog.showModal = () => {
    dialog.open = true
  }
  fireEvent.click(screen.getByRole('button', { name: 'Explore the metric library' }))
  const assists = screen.getByRole('button', { name: /^Assists / })
  expect(assists.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(assists)
  expect(screen.getByRole('button', { name: 'Setup assists' })).toBeTruthy()
  fireEvent.click(assists)
  expect(screen.queryByRole('button', { name: 'Setup assists' })).toBeNull()
  expect(screen.queryByRole('slider')).toBeNull()
  fireEvent.change(screen.getByRole('searchbox', { name: 'Find a metric' }), {
    target: { value: 'Setup assists' },
  })
  expect(screen.getByRole('heading', { name: 'Setup assists' })).toBeTruthy()
  expect(screen.queryByText(/saved stats/i)).toBeNull()
  expect(screen.getByRole('button', { name: 'Setup assists' })).toBeTruthy()
})
it('shows target and compares against scored matches only', () => {
  const { container } = render(
    createElement(QualityCard, {
      average: 93.9,
      total: 88,
      count: 57,
      meeting: 45,
      projects: [],
      target: 90,
      band: 'high',
    }),
  )
  const dialog = container.querySelector('dialog')!
  dialog.showModal = () => {
    dialog.open = true
  }
  expect(screen.getByText('Target 90%')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'View average data quality' }))
  expect(screen.getByText('3.9 percentage points above target')).toBeTruthy()
  expect(screen.getByText(/45 of 57 scored matches/)).toBeTruthy()
})
it('distinguishes all profiles from project coverage and averages recorded fields by report', () => {
  const capture = { reports: 2, outcomes: 5, timing: 10, contacts: 80, annotations: 20, openings: 5 }
  expect(captureTotal(capture)).toBe(120)
  const { container } = render(
    createElement(Home, {
      projects: [],
      directory: { total: 6400, countries: 100, ranked: 3000, men: 4000, women: 2200, faces: [] },
      capture,
    }),
  )
  expect(
    screen.getByRole('heading', { name: 'Player directory' }).closest('article')?.querySelector('strong')
      ?.textContent,
  ).toBe('6,400')
  expect(screen.getByText('100 countries')).toBeTruthy()
  expect(screen.getByText('60')).toBeTruthy()
  expect(container.querySelector('#capture-heading')).toBeNull()
  expect(screen.queryByText('Pose tracking')).toBeNull()
})

it('orders open projects first without changing the order within a group', () => {
  const done = {
    ...project,
    id: 'done',
    name: 'Completed',
    counts: { ...project.counts, total: 8, in_progress: 0, needs_review: 0, not_started: 0 },
  }
  const list = [done, project, { ...project, id: 'other', name: 'Second open' }]
  const { container } = render(createElement(Home, { projects: list }))
  expect(
    [...container.querySelectorAll('article[data-done]')].map(
      (a) => a.querySelector('button')?.textContent?.split(' ⓘ')[0],
    ),
  ).toEqual(['Barcelona', 'Second open', 'Completed'])
  expect(list[0].id).toBe('done')
})
it('adds coordinates and fields on the same set of matches', () => {
  const capture = {
    reports: 2,
    outcomes: 5,
    timing: 10,
    contacts: 80,
    annotations: 20,
    openings: 5,
    tracking: { reports: 2, poses: 400000, playerSeconds: 16000, minHz: 25, maxHz: 25 },
  }
  const { container } = render(
    createElement(Home, {
      projects: [],
      capture,
      catalog,
      overview: { completed: 2, total: 3, people: [], projects: 1 },
    }),
  )
  expect(screen.queryByText('Scouting coverage')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Metric library' }).closest('article')).toBe(
    screen.getByText('≈6.8M').closest('article'),
  )
  expect(screen.getByText('≈6.8M')).toBeTruthy()
  expect(screen.getByText('Estimated average')).toBeTruthy()
  expect(container.querySelector('#capture-heading')).toBeNull()
  expect(captureBreakdown({ ...capture, reports: 3 }).total).toBe(40)
})

it('switches player examples without changing the season average', async () => {
  const players = ['Agustin Tapia', 'Arturo Coello'].map((name, i) => ({
    person: { id: String(i), name, country: null, ranking: null, avatar_url: null, category: 'men' },
    matches: 6,
    plays: {
      M05: {
        players: ['a', 'b', 'c', 'd'],
        slot: 1,
        winner: 'a',
        match: 'test',
        names: ['Tapia', 'Coello', 'Galán', 'Chingotto'],
        round: 'Final',
        tournament: 'Barcelona',
        note: 'One winner.',
        point: {
          number: 3,
          id: 'third',
          ending: 'Winner',
          steps: [
            { slot: 0, shot: 'Serve' },
            { slot: 2, shot: 'Return' },
            { slot: 1, shot: 'Smash' },
          ],
        },
      },
    },
    values: { M05: { value: i ? '11.1' : '9.8', context: '6 scouted matches', calc: '' } },
  }))
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ year: '2026', players, portraits: {} })),
  )
  try {
    const { container } = render(createElement(Home, { projects: [], catalog }))
    const dialog = container.querySelector('dialog')!
    dialog.showModal = () => {
      dialog.open = true
    }
    fireEvent.click(screen.getByRole('button', { name: 'Explore the metric library' }))
    expect(await screen.findByText('9.8')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Arturo Coello' }))
    expect(screen.getByText('11.1')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Open point/ }).getAttribute('href')).toBe(
      '/scouting/test/report?point=third',
    )
    expect(screen.getByText('Shot 3 · Coello')).toBeTruthy()
    expect(screen.getByText('Winner')).toBeTruthy()
    fireEvent.click(screen.getByText('All 3 shots'))
    expect(screen.getByRole('list').children.length).toBe(3)
    expect(screen.getByText('11.1')).toBeTruthy()
  } finally {
    vi.unstubAllGlobals()
  }
})
it('filters recent projects by status and searches across filters', () => {
  const done = {
    ...project,
    id: 'done',
    name: 'Past final',
    counts: { ...project.counts, total: 8, in_progress: 0, needs_review: 0, not_started: 0 },
  }
  const future = {
    ...project,
    id: 'next',
    name: 'New season',
    upcoming: true,
    counts: { total: 0, completed: 0, in_progress: 0, needs_review: 0, not_started: 0 },
  }
  render(createElement(Home, { projects: [done, future, project] }))
  for (const [status, name] of [
    ['Open', 'Barcelona'],
    ['Finished', 'Past final'],
    ['Upcoming', 'New season'],
  ]) {
    fireEvent.click(screen.getByRole('button', { name: status + ' 1' }))
    expect(screen.getByText(name).closest('button')).toBeTruthy()
  }
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Barcelona' } })
  expect(screen.getByText('Barcelona')).toBeTruthy()
})

it('describes the project membership rule and date range', () => {
  expect(
    projectDescription(
      {
        match: 'all',
        rules: [
          {
            field: 'pair',
            players: [
              { id: 'a', name: 'Tapia' },
              { id: 'b', name: 'Coello' },
            ],
          },
          { field: 'from', value: '2026-01-01' },
        ],
      },
      () => '',
    ),
  ).toBe('Tracks every match Tapia and Coello play together from 1 Jan 2026 onward.')
})

it('explains a forced finish in two visible shots without needing playback', () => {
  const player = {
    id: 'a',
    name: 'Arturo Coello',
    country: null,
    ranking: null,
    avatar_url: null,
    category: 'men',
  }
  const opponent = { ...player, id: 'b', name: 'Juan Lebron' }
  render(
    createElement(PlayExample, {
      metric: 'M05',
      portraits: { a: player, b: opponent },
      play: {
        match: 'test',
        names: ['Coello', 'Tapia', 'Lebron', 'Augsburger'],
        score: '',
        tournament: 'Finals',
        round: 'Final',
        note: 'Coello hit 2 of the 4 shots.',
        players: ['a', 'c', 'b', 'd'],
        slot: 0,
        winner: 'a',
        point: {
          id: 'p',
          number: 31,
          ending: 'Forced error',
          steps: [
            { slot: 0, shot: 'Serve' },
            { slot: 3, shot: 'Return' },
            { slot: 0, shot: 'Volley' },
            { slot: 2, shot: 'Half-volley' },
          ],
        },
      },
    }),
  )
  expect(screen.getByText('Shot 3 · Coello')).toBeTruthy()
  expect(screen.getByText('Shot 4 · Lebron')).toBeTruthy()
  expect(screen.getByText('+1 finish')).toBeTruthy()
  expect(screen.getByText(/Coello hit 2 of the 4 shots/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Replay' })).toBeNull()
  fireEvent.click(screen.getByText('All 4 shots'))
  expect(screen.getByRole('list').children.length).toBe(4)
})

it('shows the sequence, opponent reply and partner winner in order', () => {
  const { container } = render(
    createElement(PlayExample, {
      metric: 'setupAssists',
      portraits: {},
      play: {
        match: 'test',
        names: ['A', 'B', 'C', 'D'],
        players: ['a', 'b', 'c', 'd'],
        slot: 0,
        winner: 'a',
        score: '',
        round: 'Final',
        tournament: 'Test',
        note: 'Credit saved.',
        point: {
          number: 1,
          id: '1',
          ending: 'Winner',
          steps: [
            { slot: 0, shot: 'Serve' },
            { slot: 2, shot: 'Return' },
            { slot: 1, shot: 'Smash' },
          ],
        },
      },
    }),
  )
  expect(
    [...container.querySelectorAll('[aria-label="Decisive shots"] small')].map((e) => e.textContent),
  ).toEqual(['Shot 1 · A', 'Shot 2 · C', 'Shot 3 · B'])
  expect(screen.getByText('Credited setup')).toBeTruthy()
  expect(screen.getByText('Opponent reply')).toBeTruthy()
  expect(screen.getByText('+1 setup')).toBeTruthy()
})
it('uses a match score and measured sample for tracking, without implying a single rally', () => {
  render(
    createElement(PlayExample, {
      metric: 'M22',
      portraits: {},
      play: {
        match: 'test',
        names: ['A', 'B', 'C', 'D'],
        players: ['a', 'b', 'c', 'd'],
        slot: 2,
        winner: 'b',
        score: '4–6  4–6',
        round: 'Final',
        tournament: 'Test',
        note: 'Tracked',
        measurement: { value: '30%', calc: '30 ÷ 100', coverage: '100 / 120 active seconds tracked' },
      },
    }),
  )
  expect(screen.getByText('C · Match sample')).toBeTruthy()
  expect(screen.getByText('30%')).toBeTruthy()
  expect(screen.getByText(/active seconds tracked/)).toBeTruthy()
  expect(screen.queryByText(/Open point/)).toBeNull()
})
