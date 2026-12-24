// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { it, expect, afterEach } from 'vitest'
import MovementWave, { ribbonPaths } from '../MovementWave'
import MovementEfforts, { accelerationLanes } from '../MovementEfforts'
import type { Sprint } from '@/lib/scouting/movement-efforts'

afterEach(cleanup)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const sprint = (start: number, direction: string): Sprint => ({
  start,
  end: start + 1,
  direction,
  from: [1, 15],
  to: [2, 12],
  peak: 14,
  distance: 3.2,
})
const saved = {
  first: 0,
  last: 75,
  count: 30,
  acceleration: 7,
  braking: 6,
  bins: [
    { min: -2, max: 7, time: 0 },
    { min: -6, max: 3, time: 75 },
  ],
  sprints: [sprint(8, 'Toward net'), sprint(61, 'Lateral')],
}

it('keeps zeroes, missing spans and the partial final interval separate', () => {
  const paths = ribbonPaths([0, 40, null, 20], 30 / 100, 100)
  expect(paths).toHaveLength(2)
  expect(paths[0].ridge).toContain('M0 100H150')
  expect(paths[0].right).toBe(600)
  expect(paths[1].left).toBeCloseTo(900)
  expect(paths[1].right).toBe(1000)
  expect(ribbonPaths([null, null], 0.5, 100)).toEqual([])
})

it('preserves both acceleration extrema without filling missing samples', () => {
  const { lanes } = accelerationLanes(saved)
  expect(lanes[0].values).toHaveLength(420)
  expect(lanes[0].values[0]).toBe(7)
  expect(lanes[1].values[0]).toBe(2)
  expect(lanes[1].values[419]).toBe(6)
  expect(lanes[1].values[320]).toBeNull()
})

it('compares the same interval on both ribbons and in flat mode', () => {
  render(
    createElement(MovementWave, {
      lanes: [
        { label: 'Team A', values: [40, null, 45] },
        { label: 'Team B', values: [41, 0, 50] },
      ],
      step: 30,
      start: 60,
      end: 130,
    }),
  )
  const slider = screen.getByRole('slider')
  fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(slider.getAttribute('aria-valuetext')).toContain('Team A No data, Team B 0.0 m/min')
  fireEvent.keyDown(slider, { key: 'End' })
  click('Flat')
  expect(slider.getAttribute('aria-valuetext')).toBe('2:00–2:10, Team A 45.0 m/min, Team B 50.0 m/min')
  fireEvent.keyDown(slider, { key: 'Escape' })
  expect(screen.queryByText('Clear interval')).toBeNull()
})

it('pins saved sprints to the map, follows direction filters and resets on measure changes', () => {
  render(
    createElement(MovementEfforts, {
      saved,
      interval: 'Set 1',
      motion: [],
      start: 0,
      end: 75,
      intensity: [40, 45, 50].map((value, i) => ({
        time: i * 30 + 15,
        value,
        seconds: 10,
        distance: value / 6,
      })),
      events: [{ time: 9, number: 8, converted: true, role: 'winning' }],
    }),
  )
  click('Next sprint →')
  expect(screen.getByText('Point 8 · Returning · Break converted')).toBeTruthy()
  expect(screen.getByRole('img', { name: 'Sprint directions, 1 effort' })).toBeTruthy()
  click('Toward net 1')
  expect(screen.getByRole('button', { name: 'Toward net 1' }).getAttribute('aria-pressed')).toBe('true')
  click('Next sprint →')
  expect(screen.getByRole('button', { name: 'Lateral 1' })).toBeTruthy()
  expect(screen.getByText('Lateral · 3.2 m · 14.0 km/h')).toBeTruthy()
  click('Acceleration & braking')
  expect(screen.getByRole('img', { name: 'Sprint directions, 2 efforts' })).toBeTruthy()
  expect(screen.queryByText('Clear interval')).toBeNull()
})
