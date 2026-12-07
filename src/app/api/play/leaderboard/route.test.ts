import {beforeEach,expect,it,vi} from 'vitest'
const m=vi.hoisted(()=>({access:vi.fn(),from:vi.fn(),season:vi.fn(),sim:vi.fn(),mexico:vi.fn(),rows:{} as Record<string,unknown[]>,calls:[] as Array<[string,string,unknown[]]>}))
const awards = vi.hoisted(() => vi.fn())
vi.mock('@/lib/weekly-awards', () => ({readWeeklyAwards: awards}))
vi.mock('@/lib/play-access',()=>({requirePlayAccess:m.access}))
vi.mock('../_shared',()=>({getActiveSeason:m.season,playNotFound:()=>Response.json({}, {status:404})}))
vi.mock('@/lib/local-simulation-leaders',()=>({loadSimulationLeaderboard:async()=>({activityDates:[],leaders:m.sim})}))
vi.mock('@/lib/mexico-major-week',async(importOriginal)=>({...await importOriginal<typeof import('@/lib/mexico-major-week')>(),loadMexicoWeek:m.mexico}))
import {leaderboardWeek} from '@/lib/leaderboard-week'
import {GET} from './route'
beforeEach(()=>{
 vi.useRealTimers();vi.clearAllMocks();awards.mockResolvedValue([]);m.calls=[];m.mexico.mockResolvedValue({markets:[],pending:false})
 m.rows={markets:[],market_trades:[{user_id:'pending',created_at:new Date().toISOString()},{user_id:'pending',created_at:new Date().toISOString()}],profiles:[]}
 m.from.mockImplementation((table:string)=>{
  const q:Record<string,unknown>={then:(resolve:(value:unknown)=>unknown)=>Promise.resolve({data:m.rows[table]??[],error:null}).then(resolve)}
  for(const method of ['select','eq','not','order','range','gte','lt','in'])q[method]=(...args:unknown[])=>{m.calls.push([table,method,args]);return q}
  return q
 })
 m.access.mockResolvedValue({supabase:{from:m.from},userId:'pending'})
 m.season.mockResolvedValue({id:'season'});m.sim.mockReturnValue([])
})
it('includes a weekly participant once at zero before any result settles',async()=>{
 const data=await(await GET(new Request('https://test/api/play/leaderboard?period=week'))).json()
 expect(data.rows).toHaveLength(1)
 expect(data.me).toMatchObject({userId:'pending',netWinnings:0,rank:1})
 expect(m.calls).toContainEqual(['market_trades','eq',['direction','buy']])
 expect(m.calls).toContainEqual(['market_trades','gte',['created_at',leaderboardWeek().start]])
 expect(m.calls).toContainEqual(['market_trades','lt',['created_at',leaderboardWeek().end]])
})
it('keeps settled gains and losses when adding weekly participants',async()=>{
 m.rows.markets=[{id:'match',settled_at:new Date().toISOString()}]
 m.rows.market_positions=[{user_id:'winner',market_id:'match',cost_basis:100},{user_id:'loser',market_id:'match',cost_basis:100}]
 m.rows.market_payouts=[{user_id:'winner',market_id:'match',yes_paid:250,no_paid:0},{user_id:'loser',market_id:'match',yes_paid:0,no_paid:0}]
 m.rows.market_trades=[{user_id:'winner',created_at:new Date().toISOString()},{user_id:'loser',created_at:new Date().toISOString()},{user_id:'pending',created_at:new Date().toISOString()}]
 const data=await(await GET(new Request('https://test/api/play/leaderboard?period=week'))).json()
 expect(data.rows.map((r:{userId:string;netWinnings:number})=>[r.userId,r.netWinnings])).toEqual([['winner',150],['pending',0],['loser',-100]])
})
it('preserves season eligibility based on settlement',async()=>{
 const data=await(await GET(new Request('https://test/api/play/leaderboard?period=season'))).json()
 expect(data.rows).toEqual([])
 expect(m.from).not.toHaveBeenCalledWith('market_trades')
})

it('returns the latest active week and skips empty gaps in history',async()=>{
 m.rows.market_trades = [{user_id:'pending',created_at:leaderboardWeek(2).start},{user_id:'pending',created_at:leaderboardWeek(5).start}]
 const data = await (await GET(new Request('https://test/api/play/leaderboard?period=week'))).json()
 expect(data).toMatchObject({weekOffset:2,previousWeek:5,nextWeek:null})
 expect(m.calls).toContainEqual(['market_trades','gte',['created_at',leaderboardWeek(2).start]])
 const older = await (await GET(new Request('https://test/api/play/leaderboard?period=week&week=5'))).json()
 expect(older).toMatchObject({weekOffset:5,previousWeek:null,nextWeek:2})
})
it('returns bounded empty history when nobody has played',async()=>{
 m.rows.market_trades=[]
 const data=await(await GET(new Request('https://test/api/play/leaderboard?period=week'))).json()
 expect(data).toMatchObject({weekOffset:0,previousWeek:null,nextWeek:null,rows:[]})
})

it('includes inactive friends at zero without changing global ranks or caller rank',async()=>{
 m.rows.play_member_follows=[{following_id:'inactive'},{following_id:'pending'}]
 m.rows.profiles=[{id:'inactive',display_name:'Inactive friend'},{id:'pending',display_name:'Me'}]
 const data=await(await GET(new Request('https://test/api/play/leaderboard?period=week'))).json()
 expect(data.rows.map((r:{userId:string})=>r.userId)).toEqual(['pending'])
 expect(data.me).toMatchObject({userId:'pending',rank:1})
 expect(data.friendRows).toHaveLength(2)
 expect(data.friendRows.find((r:{userId:string})=>r.userId==='inactive')).toMatchObject({netWinnings:0,displayName:'Inactive friend',humanRank:null,prizeEligible:false})
 expect(m.calls).toContainEqual(['play_member_follows','eq',['follower_id','pending']])
})
it('returns friends when the global ladder is empty and batches their saved appearances',async()=>{
 m.rows.market_trades=[]
 m.rows.play_member_follows=[{following_id:'inactive'}]
 m.rows.profiles=[{id:'inactive',display_name:'Friend'}]
 m.rows.play_access=[{user_id:'inactive'}]
 m.rows.play_wardrobes=[{user_id:'inactive',avatar:'face-06',equipped:{shirt:'invalid-item'}}]
 const response=await GET(new Request('https://test/api/play/leaderboard?period=week'))
 const data=await response.json()
 expect(response.headers.get('Cache-Control')).toBe('private, no-store')
 expect(data.rows).toEqual([])
 expect(data.me).toBeNull()
 expect(data.friendRows.find((r:{userId:string})=>r.userId==='inactive')).toMatchObject({netWinnings:0,appearance:{avatar:'face-06',equipped:{}}})
 expect(m.calls).toContainEqual(['play_wardrobes','in',['user_id',['inactive']]])
})

it('keeps Mexico selected on Monday and includes the delayed final payout',async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-30T16:00:00Z'))
 m.mexico.mockResolvedValue({pending:true,markets:[{id:'final',status:'settled',settled_at:'2026-11-30T15:00:00Z'},{id:'other-final',status:'locked',settled_at:null}]})
 m.rows.markets=[]
 m.rows.market_trades=[{user_id:'pending',created_at:'2026-11-25T12:00:00Z'}]
 m.rows.market_positions=[{user_id:'pending',market_id:'final',cost_basis:100}]
 m.rows.market_payouts=[{user_id:'pending',market_id:'final',yes_paid:250,no_paid:0}]
 const data=await(await GET(new Request('https://test/api/play/leaderboard?period=week'))).json()
 expect(data).toMatchObject({weekOffset:1,weekProvisional:true})
 expect(data.me.netWinnings).toBe(150)
 vi.useRealTimers()
})
it('returns to the current week when Mexico finishes without counting its final twice',async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-30T16:00:00Z'))
 m.mexico.mockResolvedValue({pending:false,markets:[{id:'final',status:'settled',settled_at:'2026-11-30T15:00:00Z'}]})
 m.rows.markets=[{id:'final',settled_at:'2026-11-30T15:00:00Z'}]
 m.rows.market_trades=[{user_id:'pending',market_id:'unrelated',created_at:'2026-11-30T12:00:00Z'}]
 const data=await(await GET(new Request('https://test/api/play/leaderboard?period=week'))).json()
 expect(data).toMatchObject({weekOffset:0,weekProvisional:false})
 expect(m.calls.filter(([table,method])=>table==='market_payouts'&&method==='in')).toEqual([])
 const old=await(await GET(new Request('https://test/api/play/leaderboard?period=week&week=1'))).json()
 expect(old).toMatchObject({weekOffset:1,weekProvisional:false})
 expect(m.calls).toContainEqual(['market_payouts','in',['market_id',['final']]])
 vi.useRealTimers()
})

it('returns a champion only for the selected, closed week with a confirmed award', async () => {
 vi.useFakeTimers()
 try {
  vi.setSystemTime(new Date('2026-12-07T12:00:00Z'))
  const winnerUserId = '11111111-1111-4111-8111-111111111111'
  const award = {id:'award',status:'confirmed',weekStart:'2026-11-30',winnerUserId,prize:{en:'Prize'},winningReason:{en:'Result'}}
  awards.mockResolvedValue([award])
  m.rows.market_trades = [0,1,2].map(offset=>({user_id:winnerUserId,created_at:leaderboardWeek(offset).start}))
  const winner = async (period:string,week:number) => (await (await GET(new Request('https://test/api/play/leaderboard?period='+period+'&week='+week))).json()).confirmedWinnerId
  expect(await winner('week',0)).toBeNull()
  expect(await winner('week',1)).toBe(winnerUserId)
  expect(await winner('week',2)).toBeNull()
  expect(await winner('season',1)).toBeNull()
  awards.mockResolvedValue([{...award,status:'draft'}])
  expect(await winner('week',1)).toBeNull()
  awards.mockResolvedValue([{...award,closedAt:'2026-12-08T12:00:00Z'}])
  expect(await winner('week',1)).toBeNull()
 } finally { vi.useRealTimers() }
})
