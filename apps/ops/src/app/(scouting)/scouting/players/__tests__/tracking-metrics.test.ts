// @vitest-environment jsdom
import { createElement } from 'react'
import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import TrackingMetrics from '../TrackingMetrics'

afterEach(cleanup)
const facts = {
  pilotMatches: 1,
  pilotPoints: 129,
  pilotSeconds: 849.3,
  obs: 767.071,
  net: 220.144,
  full: 35,
  metres: 153.21,
  smH: 6,
  smO: 6,
  shot_smash_H: 7,
}
it('exposes all 19 tracking explanations with a flag and the relevant sample', () => {
  const { container } = render(createElement(TrackingMetrics, { facts: [facts], totalMatches: 41 }))
  expect(screen.getByText('1 of 41 scouted matches')).toBeTruthy()
  expect(screen.getByText('28.7%')).toBeTruthy()
  const labels = new Set<string>()
  for (const button of screen.getAllByRole('button')) {
    fireEvent.click(button)
    for (const summary of container.querySelectorAll('summary')) {
      fireEvent.click(summary)
      expect(summary.parentElement?.textContent).toContain('Pending validation')
      labels.add(summary.textContent!)
    }
  }
  expect(labels.size).toBe(19)
  expect(screen.getByText(/6 \/ 7 smashes located/)).toBeTruthy()
})
it('honours the selected player and hides the panel without an eligible sample', () => {
  const players = ['Player A', 'Player B', 'Player C', 'Player D'].map((name) => ({ name }))
  const { rerender, container } = render(
    createElement(TrackingMetrics, { facts: [facts, facts, facts, facts], players, focused: 0 }),
  )
  expect(screen.getByText('Full match · Player A')).toBeTruthy()
  expect(screen.getAllByText('28.7%')).toHaveLength(1)
  rerender(createElement(TrackingMetrics, { facts: [{}] }))
  expect(container.textContent).toBe('')
})
