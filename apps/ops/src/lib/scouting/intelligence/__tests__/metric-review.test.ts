import { expect, it } from 'vitest'
import { columns, distinct, primary, repeats, crosswalk, areas, forArea } from '../metric-review'
import { guideKeys } from '../guide-metrics'
import { groups, inScope, metricKeys, presets } from '../player-metrics'

it('removes six repeated slots while keeping the original Overview', () => {
  expect(columns).toHaveLength(24)
  expect(distinct).toHaveLength(18)
  expect([...repeats].sort()).toEqual(['rank', 'smash', 'unforced', 'winners'])
  const current = primary.flatMap((name) => presets[name])
  expect(current).toHaveLength(24)
  expect(new Set(current).size).toBe(24)
  expect(new Set([...current, ...presets.Assists]).size).toBe(30)
  expect(presets.Overview).toEqual(['rank', 'winners', 'smash', 'unforced', 'winRate', 'impact'])
})
it('accounts for all 44 active guide metrics and treats different denominators separately', () => {
  expect(areas.flatMap(forArea).sort()).toEqual([...guideKeys].sort())
  expect(guideKeys.filter((k) => crosswalk[k].decision === 'Reuse counts')).toEqual(['M01', 'M02', 'M03'])
  expect(crosswalk.M06.decision).toBe('Keep separate')
  expect(crosswalk.M44.decision).toBe('Keep separate')
})

it('gives every column one home and preserves the earlier formulas for existing views', () => {
  expect(groups.flatMap((g) => g.keys).sort()).toEqual([...metricKeys].sort())
  const active = groups.filter((g) => inScope(g, 'Current')).flatMap((g) => g.keys)
  const reference = groups.filter((g) => inScope(g, 'Reference')).flatMap((g) => g.keys)
  expect(reference).toEqual(['assists', 'assistsRate', 'M10', 'M11', 'rally', 'smashEffect', 'M21'])
  for (const key of [...primary, 'Assists']) expect(presets[key].every((k) => active.includes(k))).toBe(true)
  expect(groups.find((g) => g.keys.includes('M44'))?.scope).toBe('Match & pair')
  expect(groups.find((g) => g.keys.includes('M45'))?.scope).toBe('Player')
})
