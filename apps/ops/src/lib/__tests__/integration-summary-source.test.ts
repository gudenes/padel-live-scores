import { expect, it, vi } from 'vitest'
vi.mock('@/lib/db', () => ({ pgPool: vi.fn() }))
import { historyFromSummaries, type SummaryHour } from '../integration-history-source'
import { feedsFromHistory } from '../integration-monitor'
import { historyPoints } from '../integration-history'
const now = Date.parse('2026-11-29T16:15:00Z')
const summaries = (hours:number): SummaryHour[] => Array.from({length:hours},(_,i)=>({
  hour: new Date(Date.parse('2026-11-29T16:00:00Z')-i*3600000), refreshed_at:new Date(now), rows:[],
}))
it('distinguishes empty hours from incomplete backfill and stale refreshes',()=>{
  expect(historyFromSummaries(summaries(24),24,now).rows).toEqual([])
  expect(()=>historyFromSummaries(summaries(23),24,now)).toThrow('incomplete')
  expect(()=>historyFromSummaries(summaries(24),24,now+6*60000)).toThrow('stale')
  expect(historyFromSummaries(summaries(168),168,now).hours).toBe(168)
})
it('cards and charts count the same completed jobs, excluding pending attempts',()=>{
  const data=summaries(24)
  const row={hour:'2026-11-29T16:00:00Z',feed:'fip' as const,job:'profile',reason:null,duration_total:100,duration_count:1,latest:'2026-11-29T16:14:00Z'}
  data[0].rows=[{...row,status:'success',runs:10},{...row,status:'failed',runs:2,latest:'2026-11-29T16:14:30Z'},{...row,status:'running',runs:4}]
  const history=historyFromSummaries(data,24,now)
  const cards=feedsFromHistory(history,now)
  const points=historyPoints(history.rows,'fip',24,history.fetchedAt)
  expect(cards[0]).toMatchObject({runs:12,failures:2,status:'error'})
  expect(points.reduce((n,p)=>n+p.success+p.failed,0)).toBe(cards[0].runs)
  expect(points.reduce((n,p)=>n+p.pending,0)).toBe(4)
  expect(cards[1]).toMatchObject({runs:0,failures:0,status:'unknown'})
})
