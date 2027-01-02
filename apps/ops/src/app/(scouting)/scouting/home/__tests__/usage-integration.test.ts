// @vitest-environment jsdom
import { createElement as h, StrictMode, type ReactNode } from 'react'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import { AdminAnalytics } from '@/components/analytics/AdminAnalytics'
import { choose } from '@/lib/posthog/admin-usage'
import { catalogFilters } from '@/lib/scouting/match-catalog'
import { Home } from '../Home'
import { catalog } from '../catalog'
import ProfileTabs from '../../players/analysis/ProfileTabs'
import MatchControls from '../../MatchControls'

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
}))
vi.mock('../../find-match-options', () => ({ findMatchOptions: vi.fn() }))
const config = { role: 'scouter', token: 'phc_fixture', distinctId: 'ops_fixture' } as const
const events: Array<{ event: string; properties: Record<string, string> }> = []
function mount(path: string, children: ReactNode) {
  history.replaceState(null, '', path)
  return render(h(StrictMode, null, h(AdminAnalytics, { config, children })))
}
beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  })
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true })
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url === 'https://eu.i.posthog.com/i/v0/e/') {
      events.push(JSON.parse(String(options.body)))
      return Response.json({ status: 1 })
    }
    return new Promise<Response>(() => {})
  })
  choose(config.distinctId, true)
})
afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  events.length = 0
})
const actions = () =>
  events
    .filter((e) => e.event === 'admin_feature_used')
    .map((e) => [e.properties.feature, e.properties.action])
it('tracks opening a Home project and metric library without leaking titles or searches', () => {
  mount(
    '/scouting/home?q=private-search',
    h(Home, {
      catalog,
      projects: [
        {
          id: 'secret-id',
          name: 'Private Finals',
          scope: 'Private scope',
          access: '',
          counts: { total: 1, completed: 1, in_progress: 0, needs_review: 0, not_started: 0 },
        },
      ],
    }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Project summary for Private Finals' }))
  fireEvent.click(screen.getByRole('button', { name: 'Close project summary' }))
  fireEvent.click(screen.getByRole('button', { name: 'Explore the metric library' }))
  expect(events[0]).toMatchObject({
    event: 'admin_page_viewed',
    properties: { role: 'scouter', screen: 'home' },
  })
  expect(actions()).toEqual([
    ['home', 'project_summary'],
    ['home', 'library_opened'],
  ])
  expect(JSON.stringify(events)).not.toMatch(/private|secret-id|scouting\//i)
})
it('tracks the actual profile tabs without the player ID', () => {
  mount(
    '/scouting/players?player=confidential123',
    h(ProfileTabs, { player: 'confidential123', year: '2026', archive: null, children: 'Season' }),
  )
  fireEvent.click(screen.getByRole('tab', { name: 'Movement' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Shot patterns' }))
  expect(actions()).toEqual([
    ['profile', 'overview'],
    ['profile', 'court-movement'],
    ['profile', 'shot-selection'],
  ])
  expect(JSON.stringify(events)).not.toContain('confidential123')
})
it('records opening and applying match filters without logging their values', () => {
  mount(
    '/scouting?view=all&q=private-search',
    h(MatchControls, {
      userId: 'private-id',
      players: [],
      events: [],
      filters: catalogFilters({ q: 'private-search' }),
    }),
  )
  fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
  expect(actions()).toEqual([
    ['matches', 'filters_opened'],
    ['matches', 'filters_applied'],
  ])
  expect(JSON.stringify(events)).not.toContain('private')
})
