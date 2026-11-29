import {expect,it} from 'vitest'
import {mexicoWeekDate,mexicoWeekOffset,MEXICO_WEEK_RESULT,loadMexicoWeek} from '../mexico-major-week'
import type {SupabaseClient} from '@supabase/supabase-js'
it('attributes delayed Mexico results permanently while preserving other weeks',()=>{
 const ids=new Set(['mexico'])
 expect(mexicoWeekDate('mexico','2026-11-30T15:00:00Z',ids)).toBe(MEXICO_WEEK_RESULT)
 expect(mexicoWeekDate('other','2026-11-30T15:00:00Z',ids)).toBe('2026-11-30T15:00:00Z')
 expect(mexicoWeekDate('mexico','2026-11-21T15:00:00Z',ids)).toBe('2026-11-21T15:00:00Z')
 expect(mexicoWeekOffset(new Date('2026-11-29T22:59:59Z'))).toBe(0)
 expect(mexicoWeekOffset(new Date('2026-11-29T23:00:00Z'))).toBe(1)
 expect(mexicoWeekOffset(new Date('2026-12-07T00:00:00Z'))).toBe(2)
})
function database(finals:boolean,status:string) {
 const matches=finals?['men','women'].map(category=>({id:category,round:'Final',status:'finished',category})):[{id:'semi',round:'SemiFinals',status:'finished',category:'men'}]
 return {from:(table:string)=>{const q:Record<string,unknown>={then:(resolve:(v:unknown)=>unknown)=>Promise.resolve({data:table==='matches'?matches:[{id:'market',status,settled_at:null}],error:null}).then(resolve)};for(const name of ['select','eq','order','range','or'])q[name]=()=>q;return q}} as unknown as SupabaseClient
}
it('waits for both finals even between market generation cycles',async()=>{
 expect((await loadMexicoWeek(database(false,'settled'))).pending).toBe(true)
})
it('waits for held plays and closes only with terminal plays and both finals complete',async()=>{
 expect((await loadMexicoWeek(database(true,'held'))).pending).toBe(true)
 expect((await loadMexicoWeek(database(true,'void'))).pending).toBe(false)
 expect((await loadMexicoWeek(database(true,'settled'))).pending).toBe(false)
})
