// @vitest-environment jsdom
import { createElement } from 'react'
import { expect, it, vi } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { ultraCoverage } from '@/lib/scouting/ultra-coverage'
import { scoutingCoverage } from '@/lib/scouting/data-quality'
import { contactLog } from '@/lib/scouting/contact-log'
import type { TimelinePoint } from '@/lib/scouting/tracking'
import { QualityBreakdown } from '../ReportQuality'

it('links a reviewed partial point in both breakdowns while showing a green quality score', () => {
  const points = Array.from({ length: 10 }, (_, i) => ({
    winner: 'a', outcome: 'winner', start: i * 5, end: i * 5 + 4,
    incomplete: i === 0, ending: { unresolved: i === 0 },
    opening: { servePlacement: 'wide' },
    contacts: [{ t: i * 5, player: 1, side: 'forehand', shot: 'serve' }],
  }))
  const frozen = ultraCoverage({
    points, fullCoverage: false, source: { duration: 50 },
    windows: [{ start: 0, end: 50, checked: true, gap: true }],
  }, [1], { accepted: [1], obscuredServes: [1] })
  const timeline = points.map((_, i) => ({
    id: 'hit-' + i, number: i + 1, outcome: 'winner', shot: 'serve', player: 1,
  })) as TimelinePoint[]
  const all = {
    points: timeline, contacts: contactLog(timeline, []),
    taps: points.map(({ start, end }, i) => ({ id: timeline[i].id, start, end, touches: [] })),
  }
  const sample = ['Winning pair', 'Ending type'].map(label => ({ label, known: 2, total: 2 }))
  const view = render(createElement(QualityBreakdown, {
    matchId: 'test', retry: vi.fn(),
    coverage: scoutingCoverage({ source: 'video', scopes: { all } }, frozen),
    evidence: { source: 'ultra14', coverage: frozen, sample, video: true, tracking: true },
  }))
  expect(view.getByRole('img', { name: 'Quality score 95 out of 100' }).getAttribute('data-band')).toBe('high')
  expect(view.getByText('High quality')).toBeTruthy()
  expect(view.getByText('9 of 10 points')).toBeTruthy()
  for (const label of ['Complete points', 'Field coverage', /Missing fields ·/]) {
    fireEvent.click(view.getByText(label))
  }
  for (const label of ['Partial point', 'Serve direction']) {
    expect(view.getByRole('link', { name: 'Review point 1 · ' + label }).getAttribute('href'))
      .toBe('/scouting/test/report?point=hit-0')
  }
  view.unmount()
})
