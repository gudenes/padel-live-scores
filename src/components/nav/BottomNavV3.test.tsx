// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import BottomNavV3 from './BottomNavV3'

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/home',
  Link: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}))
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('./JoystickSprite', () => ({ default: () => null }))
vi.mock('@/hooks/useFeedLastVisit', () => ({ useFeedLastVisit: () => '' }))
vi.mock('@/hooks/useRankingsLastVisit', () => ({ useRankingsLastVisit: () => null }))
vi.mock('@/lib/current-live-matches', () => ({
  fetchCurrentLiveCount: async () => { throw new Error('Live query failed') },
}))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select() { return this },
      not() { return this },
      order() { return this },
      limit() { return this },
      maybeSingle: async () => ({ data: { ranking_date: '2026-12-07' } }),
    }),
  },
}))

afterEach(cleanup)

it('shows a new rankings week even if the live count fails', async () => {
  render(<BottomNavV3 />)
  expect(await screen.findByLabelText('rankUpdated')).toBeTruthy()
})
