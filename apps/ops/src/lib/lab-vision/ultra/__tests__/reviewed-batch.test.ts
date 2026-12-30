import { describe, expect, it } from 'vitest'
import pins from '../reviewed-batch.json'
import { reviewedBatch } from '../reviewed-batch'

describe('reviewed first deliveries with localized broadcast gaps', () => {
  it('limits the exception to the approved set of versions and jobs', () => {
    const versions = Object.values(pins)
    expect(versions).toHaveLength(10)
    expect(new Set(versions.map(p => p.job)).size).toBe(10)
    expect(versions.filter(p => p.parent)).toHaveLength(2)
    expect(versions.every(p => p.score > 90 && p.points > 0 && p.contacts >= p.points)).toBe(true)
  })
  it.each(['unknown', ...Object.keys(pins)])('rejects a self-asserted or truncated review for %s', matchId => {
    const chart = { matchId, version: '1.4', purpose: 'first-report', fullCoverage: false,
      points: [], source: {}, officeReview: { held: [], partial: [] } }
    expect(() => reviewedBatch(chart as unknown as Parameters<typeof reviewedBatch>[0]))
      .toThrow('Reviewed match evidence changed')
  })
})
