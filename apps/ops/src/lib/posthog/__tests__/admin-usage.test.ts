// @vitest-environment jsdom
import { createElement as h, StrictMode } from 'react'
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react'
import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import { capture, choose, permission, screenName } from '../admin-usage'
import {
  AdminAnalytics,
  PreferencesItem,
  useFeatureView,
  useUsage,
} from '@/components/analytics/AdminAnalytics'
vi.mock('next/navigation', () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
}))
const config = { role: 'admin', token: 'phc_test', distinctId: 'ops_test' } as const
const send = vi.fn(async (_url: string, _options: RequestInit) => ({ ok: true }))
const events = () => send.mock.calls.map(([, options]) => JSON.parse(String(options.body)))
beforeEach(() => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    clear: () => storage.clear(),
  })
  vi.stubGlobal('fetch', send)
  history.replaceState(null, '', '/scouting/players?player=confidential123&search=user@example.com#sensitive')
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})
it.each([
  ['admin.padelnachos.com', 'admin.padelnachos.com'],
  ['admin.padellabs.tech', 'admin.padellabs.tech'],
  ['private.example.com', 'other'],
])('labels page and feature events on %s without sending the URL', (host, expected) => {
  vi.stubGlobal('location', new URL(`https://${host}/scouting/home?q=private#detail`))
  choose(config.distinctId, true)
  capture(config)
  capture(config, 'home', 'library_opened')
  expect(events().map(({ event, properties }) => [event, properties.$host])).toEqual([
    ['admin_page_viewed', expected],
    ['admin_feature_used', expected],
  ])
  expect(JSON.stringify(events())).not.toMatch(/https:|scouting\/|private|#detail/)
})

it('allows only normalized screens and explicitly defined actions', () => {
  const params = new URLSearchParams('player=id~second&point=secret')
  expect(screenName('/scouting/players', params)).toBe('pair_profile')
  expect(screenName('/scouting/secret/report', params)).toBe('match_report')
  expect(screenName('/scouting/manual/secret/report', params)).toBe('manual_report')
  expect(screenName('/players/secret', params)).toBe('ops_players')
  expect(screenName('/shared/report/secret', params)).toBeNull()
  expect(screenName('/reset-password', params)).toBeNull()
  choose(config.distinctId, true)
  capture(config, 'report', 'secret')
  capture(config, 'report', 'shots')
  expect(send).toHaveBeenCalledTimes(1)
  const [url, options] = send.mock.calls[0]
  expect(url).toBe('https://eu.i.posthog.com/i/v0/e/')
  expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', method: 'POST' })
  expect(events()[0]).toMatchObject({
    api_key: 'phc_test',
    event: 'admin_feature_used',
    distinct_id: config.distinctId,
    properties: {
      role: 'admin',
      screen: 'player_profile',
      feature: 'report',
      action: 'shots',
      app_surface: 'admin',
      $process_person_profile: false,
    },
  })
  expect(options.body).not.toMatch(
    /confidential|@|sensitive|secret|signing-key|private-user|phx_|current_url|scouting\//,
  )
})
it('fails closed on missing, expired, opted-out or blocked consent, even with shared-report consent', () => {
  localStorage.setItem(
    'pn_consent',
    JSON.stringify({ analytics: true, decided_at: new Date().toISOString() }),
  )
  capture(config)
  choose('another', true)
  capture(config)
  choose(config.distinctId, true)
  localStorage.setItem('pn_analytics_opt_out', '1')
  capture(config)
  localStorage.clear()
  const now = vi.spyOn(Date, 'now')
  now.mockReturnValueOnce(1)
  choose(config.distinctId, true)
  expect(permission(config.distinctId)).toBeNull()
  capture(config)
  now.mockRestore()
  const read = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
    throw Error('blocked')
  })
  capture(config)
  read.mockRestore()
  expect(send).not.toHaveBeenCalled()
})
function Tools() {
  const usage = useUsage()
  useFeatureView('profile', 'overview')
  return h(
    'div',
    null,
    h(PreferencesItem, { close: () => {} }),
    h('button', { onClick: () => usage?.('matches', 'filters_opened') }, 'Test action'),
  )
}
const app = () => h(StrictMode, null, h(AdminAnalytics, { config, children: h(Tools) }))
it('counts navigation once, ignores filter edits, stops on withdrawal and tolerates a blocked network', async () => {
  const { rerender } = render(app())
  expect(send).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Allow analytics'))
  expect(
    events()
      .map((e) => e.event)
      .sort(),
  ).toEqual(['admin_feature_used', 'admin_page_viewed'])
  history.replaceState(null, '', '/scouting/players?player=confidential123&q=updated')
  rerender(app())
  expect(send).toHaveBeenCalledTimes(2)
  history.replaceState(null, '', '/scouting/players?player=another')
  rerender(app())
  expect(send).toHaveBeenCalledTimes(3)
  send.mockRejectedValueOnce(new Error('blocked'))
  fireEvent.click(screen.getByText('Test action'))
  expect(send).toHaveBeenCalledTimes(4)
  fireEvent.click(screen.getByText('Analytics preferences'))
  fireEvent.click(screen.getByText('Turn off'))
  fireEvent.click(screen.getByText('Test action'))
  expect(send).toHaveBeenCalledTimes(4)
  act(() => {
    choose(config.distinctId, true)
  })
  const before = send.mock.calls.length
  act(() => {
    localStorage.clear()
    window.dispatchEvent(new Event('storage'))
  })
  fireEvent.click(screen.getByText('Test action'))
  expect(send).toHaveBeenCalledTimes(before)
})

it('keeps preferences independent when a second account uses the browser', () => {
  choose(config.distinctId, true)
  const { rerender } = render(app())
  expect(events()).toHaveLength(2)
  const other = { ...config, role: 'viewer' as const, distinctId: 'ops_other' }
  rerender(h(StrictMode, null, h(AdminAnalytics, { config: other, children: h(Tools) })))
  fireEvent.click(screen.getByText('Decline'))
  fireEvent.click(screen.getByText('Test action'))
  expect(events()).toHaveLength(2)
  expect(permission(other.distinctId)).toBe(false)
  expect(permission(config.distinctId)).toBe(true)
})
