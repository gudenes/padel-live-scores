// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ReportView } from '@/lib/scouting/report-view'
import { matchShotSelection } from '../match-shot-selection'
import MatchShotMap from '../MatchShotMap'

const players = ['One', 'Two', 'Three', 'Four'].map((name, i) => ({ name, shortName: name, id: String(i) }))
const points = [{ id: 'a', number: 9, winner: 'a', outcome: 'winner', smash: true }]
const contacts = {
  log: [
    {
      id: 'a',
      contacts: [
        { player: 0, shot: 'serve', touchIndex: 0 },
        { player: 1, shot: 'smash', touchIndex: 1 },
        { player: 2, shot: 'block', touchIndex: 2 },
        { player: 1, shot: 'smash', touchIndex: 3 },
      ],
    },
  ],
}
const report = {
  points,
  contacts,
  stats: players.map((_, i) => ({
    smashes: i === 1 ? 2 : 0,
    smashWinners: i === 1 ? 1 : 0,
    smashErrorsGenerated: 0,
  })),
} as unknown as ReportView['scopes'][string]
const data = { players, scopes: { all: report } } as unknown as ReportView
const events: Parameters<typeof matchShotSelection>[2] = [1, 3].map((touchIndex) => ({
  touchIndex,
  rallyId: 'a',
  playerId: '1',
  shotType: 'smash',
  status: 'provisional',
  reason: null,
  normalizedM: [5, touchIndex === 1 ? 6 : 9],
}))
vi.mock('@/lib/scouting/use-analysis-result', () => ({
  useAnalysisResult: () => ({ loaded: true, result: {} }),
}))
vi.mock('@/lib/scouting/use-shot-map', () => ({ useShotMap: () => ({ data: { matchId: 'abc', events } }) }))
afterEach(cleanup)

it('keeps repeated attempts distinct and excludes unrelated, conflicting or invalid positions', () => {
  const [first, second] = events
  for (const other of [
    { ...second, playerId: '2' },
    { ...second, shotType: 'volley' },
    { ...second, reason: 'excluded' },
    { ...second, rallyId: 'other' },
    { ...second, normalizedM: [11, 2] as [number, number] },
  ]) {
    const rows = matchShotSelection(report, players, [first, first, other], 1)
    expect(rows.map((r) => [r.type, r.result, r.xy])).toEqual([
      ['smash', 'continued', null],
      ['smash', 'winner', null],
    ])
  }
  expect(matchShotSelection(report, players, events, null).map((r) => r.type)).toEqual(['smash', 'smash'])
})
it('browses individual shots and separates zone and outcome filters from match totals', () => {
  render(
    createElement(MatchShotMap, {
      data,
      scope: 'all',
      player: 1,
      onPlayer: vi.fn(),
      context: { matchId: 'abc', manual: false },
    }),
  )
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Smash map' })).toBeTruthy()
  const button = (name: RegExp) => screen.getByRole('button', { name })
  expect(screen.getAllByText('50.0%')).toHaveLength(2)
  expect(screen.getByRole('group', { name: 'Smash contact zones' }).querySelectorAll('button')).toHaveLength(
    9,
  )
  expect(button(/Transition · middle/).textContent).toContain('0 / 1')
  fireEvent.click(button(/Next smash/))
  expect(screen.getByText(/1.0 m from net/)).toBeTruthy()
  fireEvent.click(button(/Transition · middle/))
  expect(screen.getByText(/4.0 m from net/)).toBeTruthy()
  fireEvent.click(button(/Transition · middle/))
  fireEvent.click(button(/^Winner 1/))
  expect(screen.getAllByRole('button', { name: /select shot/ })).toHaveLength(1)
  expect(screen.getAllByText('50.0%')).toHaveLength(2)
  fireEvent.click(button(/^Winner 1/))
  fireEvent.keyDown(button(/2 of 2, select shot/), { key: 'Enter' })
  expect(screen.getByText(/1.0 m from net/)).toBeTruthy()
})

it('converts an immediate opponent error and keeps unmapped winners in the overall rate', () => {
  const second = { ...points[0], id: 'b', number: 10, outcome: 'forced', smash: false }
  const scope = {
    ...report,
    points: [...report.points, second],
    contacts: {
      log: [
        { ...contacts.log[0], contacts: [{ ...contacts.log[0].contacts[3], touchIndex: 9 }] },
        {
          id: 'b',
          contacts: [
            { player: 1, shot: 'smash', touchIndex: 1 },
            { player: 2, shot: 'block', touchIndex: 2 },
          ],
        },
      ],
    },
    stats: report.stats.map((s, i) => ({ ...s, smashErrorsGenerated: i === 1 ? 1 : 0 })),
  } as unknown as typeof report
  events.push({ ...events[0], rallyId: 'b', normalizedM: [10, 3] })
  try {
    const rows = matchShotSelection(
      scope,
      players,
      events.filter((e) => e.rallyId === 'b'),
      1,
    )
    expect(rows.map((r) => [r.cell, r.result])).toEqual([
      [-1, 'winner'],
      [8, 'created'],
    ])
    render(
      createElement(MatchShotMap, {
        data: { ...data, scopes: { all: scope } },
        scope: 'all',
        player: 1,
        onPlayer: vi.fn(),
        context: { matchId: 'abc', manual: false },
      }),
    )
    expect(screen.getByRole('button', { name: 'Back court · right, 1 of 1 converted' })).toBeTruthy()
    expect(screen.getByText('1 winner + 1 opponent error')).toBeTruthy()
    expect(screen.getByText('1 winner unmapped')).toBeTruthy()
  } finally {
    events.pop()
  }
})

it('does not turn a net-post ruling into a smash outcome', () => {
  const scope = { ...report, points: report.points.map((p) => ({ ...p, outcome: 'net_post' })) }
  expect(matchShotSelection(scope, players, events, null)).toHaveLength(0)
})
