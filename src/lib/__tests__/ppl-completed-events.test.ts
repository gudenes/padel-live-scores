import { describe, expect, it } from 'vitest'
import { sortCompletedPplEvents } from '../ppl-completed-events'
describe('completed PPL event ordering', () => {
  it('orders by end, then start, then stable id without mutating the input', () => {
    const rows = [{id:'z',starts_at:'2025-01-01',ends_at:'2025-02-01'},{id:'b',starts_at:'2026-01-01',ends_at:'2026-02-01'},{id:'a',starts_at:'2026-01-01',ends_at:'2026-02-01'},{id:'c',starts_at:'2026-01-02',ends_at:'2026-02-01'}]
    expect(sortCompletedPplEvents(rows).map(r => r.id)).toEqual(['c','a','b','z'])
    expect(rows[0].id).toBe('z')
  })
})
