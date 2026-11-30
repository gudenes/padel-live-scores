import {it,expect} from 'vitest'
import {playerSummaries,parseSummaryQuery} from '../player-summaries'
import {aggregate,convertSession,type Person} from '../model'
import {freshDoc} from '../../model'
import type {HistoryMatch} from '../data'
const people=Array.from({length:4},(_,i)=>({id:'p'+i,name:'Player '+i,country:null,ranking:null,avatar_url:null,category:null})) as Person[]
const row:HistoryMatch={id:'m',manual:false,date:'2026-11-01',tournament:'Major',tournamentCountry:'MX',tournamentId:'t',level:'major',round:'Final',status:'finished',winner:1,playerIds:people.map(p=>p.id),names:people.map(p=>p.name),score:'6–4 6–4',scouted:false}
it('reuses canonical calculations and filters unrelated players and seasons',()=>{
 const match=convertSession({match_id:'m',source:'admin',manual:false,date:'2026-11-01',tournament:'Major',round:null,players:people,revision:1,updated_at:'2026-11-01',document:{...freshDoc(),events:[{id:'1',at:'2026-11-01T12:00:00Z',kind:'point',player:0,outcome:'winner',smash:false}]}},new Map())!
 const s=aggregate([match],['p0'])
 const [result]=playerSummaries({people,matches:[match],history:[row,{...row,id:'old',date:'2025-11-01'},{...row,id:'other',playerIds:['x','y','z','w']}]},['p0'],'2026')
 expect(result).toMatchObject({wins:1,losses:0,titles:1,scouting:{impact:s.impact/s.matches,winners:100,unforced:0,smash:null}})
 expect(result.profileMatches[0].tournamentCountry).toBe('MX')
 expect(result.recentMatches).toHaveLength(1)
 expect(JSON.stringify(result)).not.toContain('document')
})
it('bounds recent matches and preserves missing scouting values',()=>{
 const result=playerSummaries({people,matches:[],history:Array.from({length:25},(_,i)=>({...row,id:String(i)}))},['p0'],'2026')[0]
 expect(result.recentMatches).toHaveLength(20)
 expect(result.scouting).toMatchObject({scouted:0,impact:null,winners:null,unforced:null,smash:null})
})
it('rejects invalid selectors and bounds team batches',()=>{
 for(const value of ['','players=bad&year=2026','players=6b0803c4-f0d8-4b26-bcce-853f6089c72f&year=all'])expect(()=>parseSummaryQuery(new URLSearchParams(value))).toThrow()
 expect(parseSummaryQuery(new URLSearchParams('players=6b0803c4-f0d8-4b26-bcce-853f6089c72f&year=2026')).ids).toHaveLength(1)
 const ids=Array.from({length:13},(_,i)=>`00000000-0000-0000-0000-${String(i).padStart(12,'0')}`)
 expect(()=>parseSummaryQuery(new URLSearchParams({players:ids.join(','),year:'2026'}))).toThrow()
})
it('recent form excludes future fixtures while profile history keeps them',()=>{
 const upcoming=Array.from({length:25},(_,i)=>({...row,id:'future'+i,date:'2026-12-01',status:'scheduled',winner:null}))
 const result=playerSummaries({people,matches:[],history:[...upcoming,row]},['p0'],'2026')[0]
 expect(result.recentMatches).toHaveLength(20)
 expect(result.recentForm).toHaveLength(1)
 expect(result.recentForm[0]).toMatchObject({id:'m',score:'6–4 6–4',won:true})
 expect(result.profileMatches).toHaveLength(26)
})
