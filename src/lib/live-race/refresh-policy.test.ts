import { describe, expect, it } from 'vitest'
import { planRaceRefresh, raceCheckIsStale, reconciliationDay } from './refresh-policy'
import type { RaceSnapshot } from './types'

const now = new Date('2026-11-29T09:00:00Z')
const previous = { refreshState: { reconciledOn: '2026-11-29', premier: {
  match: { signature: 'winner-1', playerIds: ['a', 'b'] },
} } } as unknown as RaceSnapshot
describe('Race refresh policy', () => {
  it('changes the reconciliation day at 08:00 UTC', () => {
    expect(reconciliationDay(new Date('2026-11-29T07:59:59Z'))).toBe('2026-11-28')
    expect(reconciliationDay(new Date('2026-11-29T08:00:00Z'))).toBe('2026-11-29')
  })
  it('catches up when there is no persisted marker', () => {
    expect(planRaceRefresh(null, {}, now).reason).toBe('daily')
  })
  it('recalculates a newly published baseline even without new matches', () => {
    expect(planRaceRefresh(previous, previous.refreshState!.premier, now, true).reason).toBe('baseline')
  })
  it('ignores unchanged completed matches', () => {
    expect(planRaceRefresh(previous, previous.refreshState!.premier, now).reason).toBe('idle')
  })
  it('includes old and new players after a result correction', () => {
    const plan = planRaceRefresh(previous, { match: { signature: 'corrected', playerIds: ['c', 'd'] } }, now)
    expect(plan.reason).toBe('premier')
    expect([...plan.affected].sort()).toEqual(['a', 'b', 'c', 'd'])
  })
  it('recalculates removed results', () => {
    expect(planRaceRefresh(previous, {}, now).reason).toBe('premier')
  })
  it('recalculates changed results even with unidentified players', () => {
    expect(planRaceRefresh(previous, { match: { signature: 'new', playerIds: [] } }, now).reason).toBe('premier')
  })
  it('uses the worker heartbeat rather than calculation age', () => {
    expect(raceCheckIsStale({ computedAt: '2026-11-28T09:00:00Z', checkedAt: now.toISOString() }, +now)).toBe(false)
    expect(raceCheckIsStale({ computedAt: now.toISOString(), checkedAt: '2026-11-29T08:54:59Z' }, +now)).toBe(true)
  })
})
