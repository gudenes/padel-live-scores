// @vitest-environment jsdom
import { createElement } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { parseDirectorySort } from '@/lib/scouting/intelligence/directory-sort'
import { metricKeys } from '@/lib/scouting/intelligence/player-metrics'
import { aggregate } from '@/lib/scouting/intelligence/model'
import type { Row } from '../Intelligence'
import PlayerMetrics from '../PlayerMetrics'
import PlayerFilters from '../PlayerFilters'
import PlayerViews from '../PlayerViews'

vi.mock('@/components/scouting/ProfileAvatar', () => ({
  Avatar: () => null,
  Country: ({ code }: { code: string }) => createElement('i', { 'aria-label': code }),
}))
const rows: Row[] = ['Ari', 'Bea', 'Caro', 'Dani'].map((name, i) => ({
  id: name,
  people: [{ name, id: name, country: null, ranking: null, avatar_url: null, category: null }],
  recentForm: [],
  totalMatches: 8,
  summary: {
    ...aggregate([], []),
    matches: i ? 6 : 2,
    wins: i,
    losses: 1,
    breakSaved: i,
    breakFaced: 4,
    points: 100,
    winners: 2,
    smashes: i ? 4 : 0,
    smashWinners: i ? 3 : 0,
    unforced: 1,
    impact: 5,
  },
}))
const props = {
  userId: 'viewer',
  sort: parseDirectorySort('scouted'),
  onSort: vi.fn(),
  profileHref: (id: string) => '/' + id,
  renderForm: () => null,
  rows,
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k),
    setItem: (k: string, v: string) => store.set(k, v),
  })
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('searches, adds, removes, reorders and saves columns for just this viewer', () => {
  const first = render(createElement(PlayerMetrics, props))
  click('Pressure')
  click('Sort by Breaks saved, descending')
  expect(props.onSort).toHaveBeenCalledWith('saved:desc')
  click('Metrics 6')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'volley' } })
  fireEvent.click(screen.getByLabelText('Volley winners'))
  click('Remove Deciders won')
  click('Move Volley winners up')
  fireEvent.change(screen.getByPlaceholderText('Set name'), { target: { value: 'Attack' } })
  expect(screen.getByRole('button', { name: 'Save & apply' }).hasAttribute('disabled')).toBe(true)
  fireEvent.change(screen.getByPlaceholderText('Set name'), { target: { value: 'My set' } })
  click('Save & apply')
  first.unmount()
  const second = render(createElement(PlayerMetrics, props))
  expect(screen.getByRole('button', { name: 'My set' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getAllByRole('columnheader').at(-2)?.textContent).toContain('Volley winners')
  expect(screen.queryByLabelText('About Deciders won')).toBeNull()
  second.unmount()
  render(createElement(PlayerMetrics, { ...props, userId: 'second' }))
  expect(screen.queryByRole('button', { name: 'My set' })).toBeNull()
})
it('selects up to three players in the popup and lets you edit a comparison', () => {
  const view = render(createElement(PlayerMetrics, { ...props, rows: rows.slice(0, 1) }))
  expect(screen.queryByRole('checkbox')).toBeNull()
  click('Compare')
  fireEvent.click(screen.getByLabelText('Compare Ari'))
  view.rerender(createElement(PlayerMetrics, { ...props, rows: rows.slice(1) }))
  fireEvent.click(screen.getByLabelText('Compare Bea'))
  fireEvent.click(screen.getByLabelText('Compare Caro'))
  expect(screen.getByLabelText('Compare Dani').hasAttribute('disabled')).toBe(true)
  click('Compare 3 players')
  click('All metrics · ' + metricKeys.length)
  const modal = within(screen.getByRole('dialog'))
  expect(modal.getAllByRole('button', { name: /^About / })).toHaveLength(metricKeys.length)
  expect(modal.getByText('Small sample')).toBeTruthy()
  expect(modal.getByText('✓ 50.0%')).toBeTruthy()
  click('Edit players')
  click('Remove Ari')
  expect(screen.getByText('2 of 3 selected')).toBeTruthy()
  click('Clear')
  expect(screen.getByRole('button', { name: 'Compare players' }).hasAttribute('disabled')).toBe(true)
  click('Close')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('checkbox')).toBeNull()
})

it('searches beyond the current filtered list, preserves season and cancels stale requests', async () => {
  const request = vi
    .fn()
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ rows: [rows[2]], count: 1 }) })
  vi.stubGlobal('fetch', request)
  render(createElement(PlayerMetrics, { ...props, season: '2026', rows: [rows[0]] }))
  click('Compare')
  const field = screen.getByRole('searchbox', { name: 'Search all players' })
  expect(document.activeElement).toBe(field)
  click('Compare Ari')
  fireEvent.change(field, { target: { value: 'Be' } })
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
  fireEvent.change(field, { target: { value: 'Caro' } })
  await screen.findByRole('button', { name: 'Compare Caro' })
  expect(request.mock.calls[0][1].signal.aborted).toBe(true)
  const query = new URL(request.mock.calls[1][0], 'https://example.test').searchParams
  expect(query.get('q')).toBe('Caro')
  expect(query.get('year')).toBe('2026')
  expect(query.has('gender')).toBe(false)
  fireEvent.keyDown(field, { key: 'Enter' })
  click('Compare 2 players')
  const modal = within(screen.getByRole('dialog'))
  expect(modal.getByText('Ari')).toBeTruthy()
  expect(modal.getByText('Caro')).toBeTruthy()
})

it('supports retrying a comparison search and clearing an empty result', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ rows: [], count: 0 }) })
  vi.stubGlobal('fetch', request)
  render(createElement(PlayerMetrics, props))
  click('Compare')
  const field = screen.getByRole('searchbox', { name: 'Search all players' })
  fireEvent.change(field, { target: { value: 'unknown' } })
  fireEvent.click(await screen.findByRole('button', { name: 'Retry search' }))
  expect(await screen.findByText(/No players found/)).toBeTruthy()
  fireEvent.keyDown(field, { key: 'Escape' })
  expect(screen.getByText('On this page')).toBeTruthy()
})

it('replaces previously stored Overview defaults with the compact performance columns', () => {
  localStorage.setItem(
    'padel.player-metrics.v1:viewer',
    JSON.stringify({
      active: { name: 'Overview', keys: ['scouted', 'winRate', 'impact', 'winners', 'unforced'] },
      saved: [],
    }),
  )
  render(createElement(PlayerMetrics, props))
  expect(screen.queryByRole('columnheader', { name: /scouted/i })).toBeNull()
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(screen.getByLabelText('Sort by Winners / 100, descending')).toBeTruthy()
  click('Sort by Smash efficiency, descending')
  expect(props.onSort).toHaveBeenCalledWith('smash:desc')
  expect(screen.getAllByText('3 / 4')).toHaveLength(3)
  expect(screen.queryByText('0 / 0')).toBeNull()
})

function dragMetric(source: HTMLElement, from: number, to: number, vertical = false, cancel = false) {
  const box = source.closest<HTMLElement>('[data-reorder]')!
  const items = Array.from(box.querySelectorAll<HTMLElement>('[data-metric]'))
  const widths = items.map((_, index) => 80 + index * 15)
  const rect = (index: number) =>
    vertical
      ? new DOMRect(0, index * 40, 100, 40)
      : new DOMRect(
          widths.slice(0, index).reduce((a, b) => a + b, 0),
          0,
          widths[index],
          40,
        )
  items.forEach((item, i) => {
    item.getBoundingClientRect = () => rect(i)
  })
  box.getBoundingClientRect = () =>
    new DOMRect(0, 0, vertical ? 100 : widths.reduce((a, b) => a + b, 0), vertical ? items.length * 40 : 200)
  const pointer = (i: number) => ({
    pointerId: 1,
    isPrimary: true,
    pointerType: vertical ? 'touch' : 'mouse',
    button: 0,
    clientX: rect(i).x + rect(i).width / 2,
    clientY: rect(i).y + 20,
  })
  fireEvent.pointerDown(source, pointer(from))
  fireEvent.pointerMove(window, pointer(to))
  expect(items[to].dataset.drop).toBe(from < to ? 'after' : 'before')
  if (!vertical) {
    expect(items[from].dataset.moving).toBe('true')
    const shift = widths[from] * (from < to ? -1 : 1)
    expect(items[to].style.transform).toBe('translateX(' + shift + 'px)')
    const left = from < to ? rect(to).right - widths[from] : rect(to).left
    expect((box.lastElementChild as HTMLElement).style.transform).toBe(
      'translateX(' + (left - rect(from).left) + 'px)',
    )
    const rows = Array.from(box.querySelectorAll<HTMLTableRowElement>('tbody tr'))
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      expect(row.cells[from + 1].dataset.moving).toBe('true')
      expect(row.cells[from + 1].style.transform).toBe(items[from].style.transform)
      expect(row.cells[to + 1].style.transform).toBe(items[to].style.transform)
      expect(row.cells[0].style.transform).toBe('')
    }
    expect(box.lastElementChild?.getAttribute('aria-hidden')).toBe('true')
  }
  if (cancel) fireEvent.keyDown(window, { key: 'Escape' })
  fireEvent.pointerUp(window, pointer(to))
  expect(box.querySelector('[data-drop]')).toBeNull()
}
const headers = () =>
  screen
    .getAllByRole('columnheader')
    .map((el) => el.querySelector('button')!.getAttribute('aria-label')!.split(',')[0])
const column = (label: string) =>
  screen.getByRole('columnheader', { name: new RegExp('^' + label + ', position') })
it('moves all rows of the existing table without sorting, remembers order and pins Player', () => {
  const fullPage = Array.from({ length: 24 }, (_, i) => ({ ...rows[i % rows.length], id: 'player-' + i }))
  const first = render(createElement(PlayerMetrics, { ...props, rows: fullPage }))
  const originalTable = screen.getByRole('table')
  props.onSort.mockClear()
  const original = headers()
  expect(screen.getAllByRole('columnheader')[0].querySelector('[data-grip]')).toBeNull()
  expect(document.querySelector('[data-grip]')).toBeNull()
  click('Arrange columns')
  expect(screen.getByText('Pinned')).toBeTruthy()
  expect(screen.getByRole('table')).toBe(originalTable)
  expect(screen.getAllByRole('row')).toHaveLength(25)
  dragMetric(column('Smash efficiency'), 2, 0)
  expect(column('Smash efficiency').getAttribute('aria-label')).toContain('position 1')
  click('Done')
  expect(headers().slice(0, 4)).toEqual([original[0], original[3], original[1], original[2]])
  expect(props.onSort).not.toHaveBeenCalled()
  click('Attack')
  expect(headers()[1]).toContain('Production')
  click('Overview')
  expect(headers()[1]).toBe(original[3])
  first.unmount()
  render(createElement(PlayerMetrics, props))
  expect(headers()[1]).toBe(original[3])
  click('Arrange columns')
  dragMetric(column('Smash efficiency'), 0, 2, false, true)
  expect(column('Smash efficiency').getAttribute('aria-label')).toContain('position 1')
  click('Reset order')
  expect(column('Rank').getAttribute('aria-label')).toContain('position 1')
  click('Cancel')
  expect(headers()[1]).toBe(original[3])
  click('Arrange columns')
  fireEvent.keyDown(column('Smash efficiency'), { key: 'ArrowRight' })
  click('Done')
  expect(headers()[2]).toBe(original[3])
  click('Sort by Smash efficiency, descending')
  expect(props.onSort).toHaveBeenCalledWith('smash:desc')
})
it('previews vertical drag in the editor until Apply and preserves a named set', () => {
  const first = render(createElement(PlayerMetrics, props))
  const original = headers()
  const dragRank = () => {
    click('Metrics 6')
    const row = screen.getByLabelText('Move Rank down').parentElement!
    dragMetric(row.querySelector('[data-grip]')!, 0, 2, true)
  }
  dragRank()
  click('Cancel')
  expect(headers()).toEqual(original)
  dragRank()
  fireEvent.change(screen.getByPlaceholderText('Set name'), { target: { value: 'My order' } })
  click('Save & apply')
  expect(headers()[3]).toBe(original[1])
  click('Arrange columns')
  dragMetric(column('Rank'), 2, 1)
  click('Done')
  click('Overview')
  expect(headers()).toEqual(original)
  click('My order')
  first.unmount()
  render(createElement(PlayerMetrics, props))
  expect(headers()[2]).toBe(original[1])
})

it('applies filters, switches saved views and clears the search and rules', () => {
  const navigate = vi.fn(),
    choose = vi.fn(),
    edit = vi.fn()
  render(
    createElement(PlayerFilters, {
      search: { q: 'Ari', year: '2026', filter: 'all', gender: 'men', sort: 'rank:asc' },
      views: [{ id: 'one', name: 'My region' }],
      years: ['2025', '2026'],
      value: 'all',
      busy: false,
      navigate,
      choose,
      edit,
    }),
  )
  expect(screen.getByRole('button', { name: 'Men' }).dataset.gender).toBe('men')
  expect(screen.getByRole('button', { name: 'Women' }).dataset.gender).toBe('women')
  click('Women')
  expect(navigate).toHaveBeenCalledWith({ gender: 'women', q: 'Ari', page: null })
  click('Season 2026 season')
  fireEvent.click(screen.getByRole('menuitemradio', { name: '2025 season' }))
  expect(navigate).toHaveBeenCalledWith({ year: '2025', q: 'Ari', page: null })
  click('Player view All players')
  fireEvent.click(screen.getByRole('menuitemradio', { name: /My region/ }))
  expect(choose).toHaveBeenCalledWith('one')
  click('Filters')
  expect(edit).toHaveBeenCalled()
  click('Reset filters')
  expect(navigate).toHaveBeenCalledWith({
    gender: null,
    q: null,
    year: null,
    page: null,
    savedView: null,
    rules: null,
    filter: null,
  })
})

it('stages drawer filters, cancels cleanly and applies the gender together with the season', async () => {
  const navigate = vi.fn()
  const request = vi.fn(async () => ({ ok: true, json: async () => ({ views: [] }) }))
  vi.stubGlobal('fetch', request)
  render(
    createElement(PlayerViews, {
      years: ['2025', '2026'],
      userId: 'viewer',
      active: '',
      activeId: '',
      search: { q: '', year: '2026', filter: 'all', gender: 'women', sort: 'rank:asc' },
      onNavigate: navigate,
    }),
  )
  click('Filters')
  const drawer = within(await screen.findByRole('dialog', { name: 'Player filters' }))
  expect(drawer.getByRole('button', { name: 'Women' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(drawer.getByRole('button', { name: 'Men' }))
  fireEvent.click(drawer.getByRole('button', { name: 'Cancel' }))
  expect(navigate).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()
  click('Filters')
  const next = within(screen.getByRole('dialog'))
  expect(next.getByRole('button', { name: 'Women' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(next.getByRole('button', { name: 'Men' }))
  fireEvent.change(next.getByLabelText('Season'), { target: { value: '2025' } })
  fireEvent.click(next.getByRole('button', { name: 'Apply filters' }))
  expect(navigate).toHaveBeenCalledWith(
    expect.objectContaining({ gender: 'men', year: '2025', sort: 'rank:asc', page: null }),
  )
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(request).toHaveBeenCalledTimes(1)
})

it('opens real row previews without a request and navigates to the correct filtered profile', () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const directory = rows.map((r, i) =>
    i === 0
      ? {
          ...r,
          recentForm: [
            { id: 'one', manual: false, date: '2026-03-04', tournament: 'Open', score: '6–2 6–4', won: true },
          ],
        }
      : r,
  )
  render(
    createElement(PlayerMetrics, {
      ...props,
      season: '2026',
      rows: directory,
      profileHref: (id) => '/scouting/players?year=2026&gender=women&player=' + id,
    }),
  )
  const link = screen.getByRole('link', { name: 'Preview Ari' })
  fireEvent.click(link)
  const drawer = within(screen.getByRole('dialog', { name: 'Player preview' }))
  expect(drawer.getByText('Open')).toBeTruthy()
  expect(drawer.getByText('Team 1').parentElement?.textContent).toBe('Team 166')
  expect(drawer.getByText('Team 2').parentElement?.textContent).toBe('Team 224')
  expect(drawer.getByRole('button', { name: 'Previous player' }).hasAttribute('disabled')).toBe(true)
  click('Next player')
  expect(drawer.getByText('Bea')).toBeTruthy()
  expect(drawer.getByRole('link', { name: /Open full profile/ }).getAttribute('href')).toBe(
    '/scouting/players?year=2026&gender=women&player=Bea',
  )
  fireEvent.keyDown(window, { key: 'ArrowLeft' })
  expect(drawer.getByText('Ari')).toBeTruthy()
  click('Close')
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getAllByRole('cell')[1])
  expect(screen.getByRole('dialog', { name: 'Player preview' })).toBeTruthy()
  expect(request).not.toHaveBeenCalled()
})

it('preserves the table during refresh and disables outdated rows until results arrive', () => {
  const view = render(createElement(PlayerMetrics, props))
  const table = screen.getByRole('table')
  view.rerender(createElement(PlayerMetrics, { ...props, updating: true }))
  expect(screen.getByRole('table')).toBe(table)
  expect(table.querySelector('tbody')?.hasAttribute('inert')).toBe(true)
  view.rerender(createElement(PlayerMetrics, { ...props, rows: rows.slice(1) }))
  expect(table.querySelector('tbody')?.hasAttribute('inert')).toBe(false)
  expect(screen.queryByRole('link', { name: 'Preview Ari' })).toBeNull()
})

it('previews both teams and their set scores on hover or focus and links to the correct report and metric', () => {
  const directoryHref = '/scouting/players?year=2026&gender=women'
  const match = {
    id: 'final',
    manual: true,
    date: '2026-03-04 15:10:00+00',
    tournament: 'Madrid',
    round: 'Final',
    score: '6–3 2-6 7–5',
    won: false,
    winner: 1,
    countries: ['ES', 'AR', 'ES', 'ES'],
    names: ['Isa', 'Val', 'Ari', 'Bea'],
  }
  render(
    createElement(PlayerMetrics, {
      ...props,
      directoryHref,
      profileHref: (id) => directoryHref + '&player=' + id,
      rows: [{ ...rows[0], recentForm: [match] }],
    }),
  )
  fireEvent.click(screen.getByRole('link', { name: 'Preview Ari' }))
  const dialog = within(screen.getByRole('dialog'))
  const badge = dialog.getByRole('link', { name: /^Loss · Madrid/ })
  const expected = '/scouting/manual/final/report?returnTo=' + encodeURIComponent(directoryHref)
  expect(badge.getAttribute('href')).toBe(expected)
  expect(dialog.getByText('Madrid').closest('a')?.getAttribute('href')).toContain('tournamentLabel=Madrid')
  expect(dialog.getByText('Isa / Val').closest('a')?.getAttribute('href')).toBe(expected)
  expect(dialog.getByText('Final · 4 Mar 2026')).toBeTruthy()
  expect(dialog.getByText('Winners / 100').closest('a')?.getAttribute('href')).toBe(
    directoryHref + '&player=Ari&section=scouting&outcome=winner&points=1',
  )
  expect(dialog.getByText(/View all/).getAttribute('href')).toBe(
    directoryHref + '&player=Ari&section=matches',
  )
  fireEvent.mouseEnter(badge)
  const preview = within(dialog.getByRole('tooltip'))
  expect(preview.getByText('Isa / Val').parentElement?.textContent).toBe('Isa / Val627')
  const second = preview.getByText('Ari / Bea').parentElement!
  expect(second.dataset.winner).toBe('false')
  expect(preview.getByText('Isa / Val').parentElement?.dataset.winner).toBe('true')
  expect(Array.from(second.querySelectorAll('b'), (b) => [b.textContent, b.dataset.set])).toEqual([
    ['3', 'lost'],
    ['6', 'won'],
    ['5', 'lost'],
  ])
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(dialog.queryByRole('tooltip')).toBeNull()
  fireEvent.focus(badge)
  expect(dialog.getByRole('link', { name: 'Open match report' }).getAttribute('href')).toBe(expected)
  fireEvent.blur(badge)
  expect(dialog.queryByRole('tooltip')).toBeNull()
})

it('groups matches, keeps winning pair two in place and shows only recorded tiebreak points', () => {
  const match = {
    id: 'final',
    manual: false,
    date: '2026-12-13',
    round: 'Final',
    tournament: 'PADEL FINALS',
    tournamentId: 'event',
    score: '5–7 7–6 6–7',
    winner: 2,
    won: false,
    names: ['Agustin Tapia', 'Arturo Coello', 'Juan Lebron', 'Leo Augsburger'],
    tiebreaks: { '2': '6', '3': '5' },
  }
  render(
    createElement(PlayerMetrics, {
      ...props,
      rows: [
        {
          ...rows[0],
          recentForm: [
            match,
            { ...match, id: 'semi', round: 'Semifinals', won: true, winner: 1, tiebreaks: undefined },
          ],
        },
      ],
    }),
  )
  fireEvent.click(screen.getByRole('link', { name: 'Preview Ari' }))
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getAllByText('Padel Finals')).toHaveLength(1)
  const group = within(dialog.getByRole('group', { name: /Recent form/ }))
  expect(group.getAllByRole('link').map((a) => a.dataset.latest)).toEqual(['false', 'true'])
  const matchLink = dialog.getByText(/Final · 13 Dec/).closest('a')!
  const teams = matchLink.querySelectorAll<HTMLElement>('[data-winner]')
  expect(Array.from(teams, (team) => team.dataset.winner)).toEqual(['false', 'true'])
  expect(teams[0].textContent).toContain('A. Tapia / A. Coello')
  expect(teams[1].textContent).toContain('J. Lebron / L. Augsburger')
  expect(Array.from(matchLink.querySelectorAll('sup'), (el) => el.textContent)).toEqual(['5', '6'])
  expect(
    dialog
      .getByText(/SF · 13 Dec/)
      .closest('a')
      ?.querySelector('sup'),
  ).toBeNull()
})

it('slides only the metric cells, waits for sorted data, and honors reduced motion', () => {
  const original = Element.prototype.animate
  const animate = vi.fn(() => ({ cancel: vi.fn() }))
  Object.defineProperty(Element.prototype, 'animate', { value: animate, configurable: true })
  const width = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')
  Object.defineProperty(Element.prototype, 'clientWidth', { get: () => 950, configurable: true })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  try {
    const view = render(createElement(PlayerMetrics, props))
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40)
    click('Attack')
    expect(animate).toHaveBeenCalled()
    expect(
      animate.mock.contexts.every(
        (el) =>
          ['TH', 'TD'].includes((el as unknown as HTMLElement).tagName) &&
          (el as unknown as HTMLTableCellElement).cellIndex > 0,
      ),
    ).toBe(true)
    animate.mockClear()
    const changed = { ...props, sort: parseDirectorySort('smash:desc') }
    view.rerender(createElement(PlayerMetrics, { ...changed, updating: true }))
    expect(animate).not.toHaveBeenCalled()
    view.rerender(createElement(PlayerMetrics, { ...changed, rows: [...rows].reverse() }))
    expect(animate).toHaveBeenCalledTimes(rows.length)
    animate.mockClear()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    click('Defense')
    expect(animate).not.toHaveBeenCalled()
    height.mockRestore()
  } finally {
    vi.restoreAllMocks()
    if (width) Object.defineProperty(Element.prototype, 'clientWidth', width)
    if (original) Object.defineProperty(Element.prototype, 'animate', { value: original, configurable: true })
    else Reflect.deleteProperty(Element.prototype, 'animate')
  }
})

it('explains a metric on full-header hover using real values, then dismisses on sorting', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const sort = vi.fn()
  render(createElement(PlayerMetrics, { ...props, onSort: sort }))
  const button = screen.getByRole('button', { name: 'Sort by Smash efficiency, descending' })
  fireEvent.mouseEnter(button.closest('th')!)
  const guide = await screen.findByRole('tooltip')
  expect(guide.textContent).toContain('Higher is better')
  expect(guide.textContent).toContain('Bea')
  expect(guide.textContent).toContain('3 ÷ 4 = 75.0%')
  expect(button.getAttribute('aria-describedby')).toBe(guide.id)
  expect(request).not.toHaveBeenCalled()
  expect(sort).not.toHaveBeenCalled()
  fireEvent.click(button)
  expect(sort).toHaveBeenCalledWith('smash:desc')
  expect(screen.queryByRole('tooltip')).toBeNull()
})

it('pins one explanation, supports dismissal and clears when switching the preset', () => {
  render(createElement(PlayerMetrics, props))
  const about = screen.getByRole('button', { name: 'About UE / 100' })
  fireEvent.click(about)
  expect(about.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('tooltip').textContent).toContain('Lower is better')
  fireEvent.mouseLeave(about.closest('th')!)
  fireEvent.mouseEnter(screen.getByRole('button', { name: 'About Rank' }))
  expect(screen.getByRole('tooltip').textContent).toContain('UE / 100')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
  fireEvent.click(about)
  fireEvent.pointerDown(document.body)
  expect(screen.queryByRole('tooltip')).toBeNull()
  fireEvent.click(about)
  click('Attack')
  expect(screen.queryByRole('tooltip')).toBeNull()
})

it('colors the actual rate, keeps missing benchmarks neutral and separates bar help from the row preview', () => {
  const withReference = { ...rows[1], benchmarks: { winRate: { numerator: 2, denominator: 5 } } }
  render(createElement(PlayerMetrics, { ...props, rows: [rows[0], withReference] }))
  const bar = screen.getByRole('button', { name: /40.0% peer benchmark for Bea · Better than peers/ })
  expect(bar.parentElement?.dataset.tone).toBe('better')
  expect((bar.previousElementSibling as HTMLElement).style.width).toBe('50%')
  expect(screen.getByLabelText('No peer benchmark available').dataset.tone).toBe('unavailable')
  expect(screen.getAllByRole('button', { name: /peer benchmark/ })).toHaveLength(1)
  fireEvent.click(bar)
  expect(screen.getByRole('tooltip').textContent).toContain('2 / 5')
  expect(screen.getByRole('tooltip').textContent).toContain('10 percentage points above')
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
})

it('explains colors on rate columns and keeps zero wins at zero width', () => {
  const withPeer = { ...rows[0], benchmarks: { winRate: { numerator: 1, denominator: 2 } } }
  render(createElement(PlayerMetrics, { ...props, rows: [withPeer] }))
  const bar = screen.getByRole('button', { name: /peer benchmark for Ari · Worse than peers/ })
  expect(bar.parentElement?.dataset.tone).toBe('worse')
  expect((bar.previousElementSibling as HTMLElement).style.width).toBe('0%')
  fireEvent.focus(bar)
  expect(screen.getByRole('tooltip').textContent).toContain('50 percentage points below')
  fireEvent.blur(bar)
  click('About Win rate')
  expect(screen.getByRole('tooltip').textContent).toContain('Within 5 pp of peers')
  click('About Smash efficiency')
  expect(screen.getByRole('tooltip').textContent).not.toContain('Within 5 pp of peers')
})

it('opens guide groups, shows an individual breakdown and keeps missing tracking separate from zero', () => {
  const sample = {
    ...rows[0],
    summary: {
      ...rows[0].summary,
      guide: { points: 100, classified: 98, winners: 2, created: 4, production: 6, ue: 1 },
    },
  }
  render(createElement(PlayerMetrics, { ...props, rows: [sample] }))
  click('Guide')
  const cell = screen.getByText('5')
  fireEvent.focus(cell)
  expect(screen.getByRole('tooltip').textContent).toContain('6 − 1')
  expect(screen.getByRole('tooltip').textContent).toContain('98 / 100')
  fireEvent.blur(cell)
  click('Court position')
  click('About Net time')
  expect(screen.getByRole('tooltip').textContent).toContain('No eligible tracking')
  expect(screen.getByRole('tooltip').textContent).toContain('Pending validation')
})

it('opens the guide from a local review link and shows all active definitions on demand', () => {
  const original = location.href
  try {
    history.replaceState(null, '', '?metrics=guide')
    render(createElement(PlayerMetrics, props))
    expect(screen.getByRole('button', { name: 'Finishing' }).getAttribute('aria-pressed')).toBe('true')
    click('All 44')
    expect(screen.getAllByRole('columnheader')).toHaveLength(45)
    click('About Target share')
    expect(screen.getByRole('tooltip').textContent).toContain('Target unavailable')
  } finally {
    history.replaceState(null, '', original)
  }
})

it('combines guide and legacy metrics in Filters, previews the count and applies without saving', async () => {
  const navigate = vi.fn()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => ({
      ok: true,
      json: async () => (path.includes('countOnly=1') ? { count: 11 } : { views: [] }),
    })),
  )
  render(
    createElement(PlayerViews, {
      years: ['2026'],
      userId: 'viewer',
      active: '',
      activeId: '',
      search: { q: '', year: '2026', filter: 'all', gender: '', sort: 'rank:asc' },
      onNavigate: navigate,
    }),
  )
  click('Filters')
  await screen.findByRole('dialog', { name: 'Player filters' })
  click('+ Add metric')
  fireEvent.change(screen.getByLabelText('Search performance metrics'), { target: { value: 'scouted' } })
  click('Choose Scouted')
  fireEvent.change(screen.getByLabelText('Value'), { target: { value: '5' } })
  click('+ Add metric')
  fireEvent.change(screen.getByLabelText('Metric group'), { target: { value: 'Pressure' } })
  expect(screen.getByRole('button', { name: 'Choose Breaks won' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Choose M44 · Clutch won' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Choose Scouted' })).toBeNull()
  fireEvent.change(screen.getByLabelText('Search performance metrics'), { target: { value: 'M44' } })
  click('Choose M44 · Clutch won')
  fireEvent.change(screen.getByLabelText('Value (%)'), { target: { value: '50' } })
  expect(await screen.findByText('11 matching players')).toBeTruthy()
  click('Apply filters')
  const params = navigate.mock.calls[0][0]
  expect(JSON.parse(params.rules)).toEqual({
    match: 'all',
    rules: [
      { field: 'scouted', operator: 'gte', value: '5' },
      { field: 'M44', operator: 'gte', value: '50' },
    ],
  })
  expect(params.page).toBeNull()
  expect(params.savedView).toBeNull()
})
it('shows unique columns from applied filters without replacing the chosen table', () => {
  const appliedRules = JSON.stringify({
    match: 'all',
    rules: [
      { field: 'M44', operator: 'gte', value: '50' },
      { field: 'M44', operator: 'lte', value: '75' },
      { field: 'scouted', operator: 'gte', value: '5' },
    ],
  })
  render(createElement(PlayerMetrics, { ...props, appliedRules }))
  click('Filter metrics')
  expect(screen.getAllByRole('columnheader')).toHaveLength(3)
  expect(screen.getByRole('button', { name: 'About Clutch won' })).toBeTruthy()
  click('Filter metrics')
  expect(screen.getByRole('button', { name: 'Overview' }).getAttribute('aria-pressed')).toBe('true')
})

it('removes just one applied rule and retains OR, without touching saved views', async () => {
  const navigate = vi.fn()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({ views: [] }) })),
  )
  const rules = [
    { field: 'scouted', operator: 'gte', value: '5' },
    { field: 'M44', operator: 'gte', value: '50' },
  ]
  render(
    createElement(PlayerViews, {
      years: ['2026'],
      userId: 'viewer',
      active: JSON.stringify({ match: 'any', rules }),
      activeId: '',
      search: { q: '', year: '2026', filter: 'all', gender: '', sort: 'rank:asc' },
      onNavigate: navigate,
    }),
  )
  click('Remove Clutch won ≥ 50%')
  expect(navigate).toHaveBeenCalledWith({
    rules: JSON.stringify({ match: 'any', rules: rules.slice(0, 1) }),
    page: null,
  })
})

it('compares previous and current columns and previews them without saving changes', async () => {
  const sample = {
    ...rows[0],
    summary: {
      ...rows[0].summary,
      guide: { points: 100, classified: 98, winners: 2, created: 4, production: 6, ue: 1, errors: 3 },
    },
  }
  render(createElement(PlayerMetrics, { ...props, rows: [sample] }))
  click('Guide')
  const saved = localStorage.getItem('padel.player-metrics.v1:viewer')
  click('Compare metrics')
  const modal = within(await screen.findByRole('dialog', { name: 'Compare metrics' }))
  expect(modal.getByText('18 → 24 distinct metrics')).toBeTruthy()
  expect(modal.getByText('6 repeated slots removed')).toBeTruthy()
  expect(modal.getByText(/6 − 1 =/).textContent).toBe('6 − 1 = 5')
  fireEvent.click(modal.getByRole('button', { name: 'All 44' }))
  expect(modal.getByText('· 44 measures')).toBeTruthy()
  fireEvent.click(modal.getByRole('button', { name: 'Pressure' }))
  expect(modal.getByRole('table', { name: 'Pressure consolidation' })).toBeTruthy()
  fireEvent.click(modal.getByRole('button', { name: 'Try Pressure columns' }))
  expect(screen.getByRole('button', { name: 'About Clutch won' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'About Breaks won' })).toBeTruthy()
  click('End preview')
  expect(screen.getByRole('button', { name: 'Guide' }).getAttribute('aria-pressed')).toBe('true')
  expect(localStorage.getItem('padel.player-metrics.v1:viewer')).toEqual(saved)
})

it('separates player and match metrics while retaining access to earlier assist definitions', () => {
  render(createElement(PlayerMetrics, props))
  click('Assists')
  click('Metrics 6')
  const drawer = within(screen.getByRole('dialog'))
  fireEvent.click(drawer.getByRole('button', { name: 'Player' }))
  expect(drawer.getByLabelText('Sequence / 100 shots')).toBeTruthy()
  expect(drawer.queryByLabelText('Saved assists')).toBeNull()
  expect(drawer.queryByLabelText('Breaks won')).toBeNull()
  fireEvent.click(drawer.getByRole('button', { name: 'Match & pair' }))
  expect(drawer.queryByLabelText('Sequence assists')).toBeNull()
  expect(drawer.getByLabelText('Breaks won')).toBeTruthy()
  fireEvent.click(drawer.getByRole('button', { name: 'Reference' }))
  expect(drawer.getByLabelText('Saved assists')).toBeTruthy()
  expect(drawer.getByLabelText(/M10.*Manual assists/)).toBeTruthy()
})

it('stages Premier Padel tiers inside Filters until applied',async()=>{
  const navigate = vi.fn()
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({views:[],levels:['major','p1'],tournaments:[]})})))
  render(createElement(PlayerViews,{years:['2026'],userId:'viewer',active:'',activeId:'',
    search:{q:'',year:'2026',filter:'all',gender:'',sort:'rank:asc'},
    competition:{levels:['major','p1'],tournaments:[]},onNavigate:navigate}))
  expect(screen.queryByText('Major')).toBeNull()
  click('Filters')
  const drawer=within(screen.getByRole('dialog'))
  fireEvent.click(drawer.getByRole('button',{name:'Major'}))
  fireEvent.click(drawer.getByRole('button',{name:'P1'}))
  expect(navigate).not.toHaveBeenCalled()
  fireEvent.click(drawer.getByRole('button',{name:'Apply filters'}))
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({circuit:'premier',tiers:'major,p1',page:null}))
})

it('restores rally and per-shot views without dropping tournament parameters',()=>{
  const original = location.href
  try {
    history.replaceState(null,'','/scouting/players?metrics=rallies&circuit=premier&tiers=p1&tournament=riyadh')
    const props = {userId:'viewer',rows,sort:parseDirectorySort('scouted'),onSort:vi.fn(),profileHref:(id:string)=>'/'+id,renderForm:()=>null}
    const view=render(createElement(PlayerMetrics,props))
    expect(screen.getByText('20+ shots')).toBeTruthy()
    click('Per 100 shots')
    const q = new URLSearchParams(location.search)
    expect(q.get('metrics')).toBe('per-100-shots')
    expect(q.get('tournament')).toBe('riyadh')
    view.unmount()
    render(createElement(PlayerMetrics,props))
    expect(screen.getByRole('button',{name:'Per 100 shots'}).getAttribute('aria-pressed')).toBe('true')
  } finally {history.replaceState(null,'',original)}
})

it('replaces M16 in Rallies and retains the original metric in All 44', () => {
  const guide = {points: 10, complete: 10, completeW: 6, b1: 10, b1W: 6, b1winner1: 3,
    b1Own: 20, b1Direct: 2, own: 20, direct: 2, drawn: 1, finishes: 3}
  const benchmarks = {
    'rallyWins-1': {numerator:5,denominator:10},
    'rallyWinners-1': {numerator:12,denominator:100,side:'right' as const},
    M06: {numerator:11,denominator:100,side:'right' as const},
    completeWins: {numerator:58,denominator:100},
  }
  const sample = {...rows[0], benchmarks, summary:{...rows[0].summary, guide}}
  render(createElement(PlayerMetrics, {...props, rows:[sample]}))
  click('Guide')
  click('Rallies')
  expect(screen.queryByRole('button', {name:'About Winners · 5–9'})).toBeNull()
  const band=screen.getByRole('cell',{name:/5–9 shots · 10 of 10/})
  expect(band.textContent).toContain('60.0%')
  expect(band.textContent).toContain('10.0')
  expect(band.textContent).not.toContain('2 / 20')
  expect(band.querySelector('[data-tone="better"]')).toBeTruthy()
  expect(band.querySelector('[data-tone="worse"]')).toBeTruthy()
  expect(screen.getByRole('cell',{name:/Complete rallies · 10 of 10/}).querySelectorAll('[data-tone="close"]')).toHaveLength(2)
  expect(screen.getByRole('cell',{name:/0–4 shots · 0 of 10/}).querySelector('[data-tone]')).toBeNull()
  fireEvent.focus(band.querySelector('[tabindex]')!)
  expect(screen.getByRole('tooltip').textContent).toContain('2 / 20')
  expect(screen.getByRole('tooltip').textContent).toContain('Above peers · 50.0%')
  expect(screen.getByRole('tooltip').textContent).toContain('Below peers · 12.0 per 100 (-2.0 per 100)')
  fireEvent.blur(band.querySelector('[tabindex]')!)
  click('All 44')
  expect(screen.getByRole('button',{name:'About Winners · 5–9'})).toBeTruthy()
})

it('sorts rally headers highest first, reverses direction and shows the active column', () => {
  const onSort = vi.fn()
  const guide = {points: 10, complete: 10, completeW: 7, b4: 10, b4W: 7, own: 40, direct: 3}
  const sample = {...rows[0], summary:{...rows[0].summary, guide}}
  const table = (sort: string) => createElement(PlayerMetrics, {...props, rows:[sample], onSort, sort:parseDirectorySort(sort)})
  const view = render(table('scouted'))
  click('Guide')
  click('Rallies')
  expect(screen.getAllByRole('button',{name:/Sort by Pair win rate ·/})).toHaveLength(6)
  click('Sort by Pair win rate · 20+ shots, descending')
  expect(onSort).toHaveBeenLastCalledWith('rallyWin20plus:desc')
  view.rerender(table('rallyWin20plus:desc'))
  expect(screen.getByText('20+ shots').closest('th')?.getAttribute('aria-sort')).toBe('descending')
  expect(screen.getByRole('cell',{name:/20\+ shots · 10 of 10/}).getAttribute('data-sorted')).toBe('true')
  click('Sort by Pair win rate · 20+ shots, ascending')
  expect(onSort).toHaveBeenLastCalledWith('rallyWin20plus:asc')
  view.rerender(table('rallyWin20plus:asc'))
  expect(screen.getByText('20+ shots').closest('th')?.getAttribute('aria-sort')).toBe('ascending')
  click('Sort by Pair win rate · Complete rallies, descending')
  expect(onSort).toHaveBeenLastCalledWith('rallyWinAll:desc')
  click('All 44')
  expect(screen.getByText(/Sorted by Pair win rate · 20\+ shots/)).toBeTruthy()
})
