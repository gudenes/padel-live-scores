import type { SupabaseClient } from '@supabase/supabase-js'
import { paginatedSelect } from './db-paginate'
import { leaderboardWeek } from './leaderboard-week'

// One-off rain postponement. Preserve this attribution after the event closes.
export const MEXICO_MAJOR_ID = 'c858f931-48a5-4ab5-89a8-931c8be0b4f1'
export const MEXICO_WEEK_START = '2026-11-22T23:00:00.000Z'
export const MEXICO_WEEK_END = '2026-11-29T23:00:00.000Z'
export const MEXICO_WEEK_RESULT = '2026-11-29T22:59:59.999Z'
export interface MexicoMarket { id: string; status: string; settled_at: string | null }
export interface MexicoWeek { markets: MexicoMarket[]; pending: boolean }

export function mexicoWeekDate(id: string, date: string, marketIds: ReadonlySet<string>) {
  return marketIds.has(id) && Date.parse(date) >= Date.parse(MEXICO_WEEK_END) ? MEXICO_WEEK_RESULT : date
}
export function mexicoWeekOffset(now = new Date()) {
  return Math.round((Date.parse(leaderboardWeek(0,now).labelStart) - Date.parse('2026-11-23T00:00:00Z')) / 604800000)
}
export async function loadMexicoWeek(db: SupabaseClient): Promise<MexicoWeek> {
  const matches = await paginatedSelect<{id:string;round:string;status:string;category:string}>((a,b)=>db.from('matches')
    .select('id,round,status,category').eq('tournament_id',MEXICO_MAJOR_ID).order('id').range(a,b),{what:'Mexico Major matches'})
  const markets = new Map<string,MexicoMarket>()
  const read = async (filter:string) => {
    const rows=await paginatedSelect<MexicoMarket>((a,b)=>db.from('markets').select('id,status,settled_at').or(filter).order('id').range(a,b),{what:'Mexico Major plays'})
    for(const row of rows) markets.set(row.id,row)
  }
  const filters=[`tournament_id.eq.${MEXICO_MAJOR_ID}`]
  for(let i=0;i<matches.length;i+=50) {
    const ids=matches.slice(i,i+50).map(m=>m.id).join(',')
    filters.push(`match_id.in.(${ids}),bound_match_id.in.(${ids})`)
  }
  await Promise.all(filters.map(read))
  // Both finals must exist and finish, including markets generated after the semis.
  const finals=matches.filter(m=>/^finals?$/i.test(m.round))
  const finalsDone=['men','women'].every(category=>finals.some(m=>m.category===category && ['finished','cancelled'].includes(m.status)))
  return {markets:[...markets.values()],pending:!finalsDone || [...markets.values()].some(m=>!['settled','void'].includes(m.status))}
}
