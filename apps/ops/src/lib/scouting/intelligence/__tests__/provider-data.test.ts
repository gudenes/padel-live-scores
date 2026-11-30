import {it,expect,vi} from 'vitest'
const db=vi.hoisted(()=>({query:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/db',()=>({pgPool:()=>db}))
import {providerSummaries} from '../provider-data'
import {freshDoc} from '../../model'
const ids=['6b0803c4-f0d8-4b26-bcce-853f6089c72f','f15380aa-b5bb-4bc8-94c0-974e787abf8d','c','d']
it('loads only granted sessions and does not inherit another teammate’s scouting grant',async()=>{
 const people=ids.map(id=>({id,name:id,country:null,ranking:null,avatar_url:null,category:null}))
 const match='5c1b4358-7d56-4182-93b0-8947274045a4'
 db.query.mockResolvedValueOnce({rows:people.slice(0,2)}).mockResolvedValueOnce({rows:[{id:match,manual:false,date:'2026-11-01',tournament:'Major',tournamentId:'t',level:'major',round:'Final',status:'finished',winner:1,playerIds:ids,names:ids,score:'6–4 6–4'}]}).mockResolvedValueOnce({rows:[{match_id:match,source:'admin',manual:false,date:'2026-11-01',tournament:'Major',round:'Final',players:people,revision:1,updated_at:'2026-11-01',document:{...freshDoc(),events:[{id:'1',at:'2026-11-01T12:00:00Z',kind:'point',player:0,outcome:'winner',smash:false}]}}]})
 db.query.mockResolvedValueOnce({rows:people})
 const scope={v:1 as const,aud:'padelnachos-player-provider',iss:'vision-hub',iat:100,exp:120,nonce:match,actor:'coach',organization:match,team:match,year:'2026',players:[{id:ids[0],matches:[match]},{id:ids[1],matches:[]}]}
 const result=await providerSummaries(scope)
 expect(result[0].scouting.scouted).toBe(1);expect(result[1].scouting.scouted).toBe(0)
 expect(result[0].details.endings).toHaveLength(1);expect(result[1].details.endings).toHaveLength(0)
 expect(result[0].recentForm[0].score).toBe('6–4 6–4')
 expect(result[0].recentMatches[0].scouted).toBe(true);expect(result[1].recentMatches[0].scouted).toBe(false)
 expect(db.query.mock.calls[2][1]).toEqual([[match]])
 expect(db.query.mock.calls[2][0]).not.toContain('operator_manual')
 expect(JSON.stringify(result)).not.toContain('document')
})
