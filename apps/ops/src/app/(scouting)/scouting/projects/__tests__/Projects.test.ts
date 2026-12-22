// @vitest-environment jsdom
import {createElement} from 'react'
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react'
import {it,expect,vi,afterEach} from 'vitest'
vi.mock('next/navigation',()=>({useRouter:()=>({replace:vi.fn()}),useSearchParams:()=>new URLSearchParams()}))
vi.mock('next/link',()=>({useLinkStatus:()=>({pending:false}),default:({children,...props}:Record<string,unknown>)=>createElement('a',props,children as never)}))
import Projects from '../Projects'
const a={id:'00000000-0000-4000-8000-000000000001',name:'Agustín Tapia'},b={id:'00000000-0000-4000-8000-000000000002',name:'Arturo Coello'}
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('creates a pair project from real player selections, previews, saves, and refreshes membership',async()=>{
 let saved:unknown[]=[];let total=2
 const fetcher=vi.fn(async(url:string,init?:RequestInit)=>{
  if(url.includes('scouting-player-search'))return Response.json({players:url.includes('Tap')?[a]:[b]})
  if(!init?.body)return Response.json({projects:saved,local:true})
  const body=JSON.parse(String(init.body))
  if(body.action==='save'){saved=[{...body.project,revision:1}];return Response.json({projects:saved,local:true})}
  if(body.action==='results'||body.action==='preview')return Response.json({counts:{total,completed:1,in_progress:0,not_started:total-1,needs_review:0},matches:[],page:1,pages:1,filteredTotal:total})
  throw Error('Unexpected request')
 })
 vi.stubGlobal('fetch',fetcher)
 render(createElement(Projects,{userId:a.id,canScout:true}))
 await screen.findByRole('button',{name:'Create a project'})
 fireEvent.click(screen.getByRole('button',{name:'Create a project'}))
 fireEvent.change(screen.getByLabelText('Project name'),{target:{value:'Tapia & Coello'}})
 fireEvent.change(screen.getByLabelText('Player 1'),{target:{value:'Tapia'}})
 fireEvent.click(await screen.findByRole('button',{name:'Agustín Tapia'}))
 fireEvent.change(screen.getByLabelText('Player 2'),{target:{value:'Coello'}})
 fireEvent.click(await screen.findByRole('button',{name:'Arturo Coello'}))
 fireEvent.click(screen.getByRole('button',{name:'Preview matching matches'}))
 await screen.findByRole('heading',{name:'Preview · Scouting progress'})
 expect(saved).toHaveLength(0)
 fireEvent.click(screen.getByRole('button',{name:/^Create project$/}))
 await screen.findByRole('heading',{name:'Tapia & Coello'})
 await waitFor(()=>expect(screen.getByRole('progressbar').getAttribute('max')).toBe('2'))
 expect(saved).toMatchObject([{rules:[{field:'pair',players:[a,b]}]}])
 fireEvent.change(screen.getByLabelText('Duration'),{target:{value:'long'}})
 await waitFor(()=>expect(fetcher.mock.calls.some(([,init])=>init?.body&&JSON.parse(String(init.body)).filters?.duration==='long')).toBe(true))
 total=3;fireEvent.click(screen.getByRole('button',{name:'Refresh matches'}))
 await waitFor(()=>expect(screen.getByRole('progressbar').getAttribute('max')).toBe('3'))
},10000)

it('labels a shared project and leaves saved rule and access controls with its owner',async()=>{
 const shared={id:'shared-'+b.id,shared:true,name:'Finals',match:'all',rules:[{field:'tier',value:'finals'}],revision:1}
 vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>Response.json(init?.body?
  {counts:{total:2,completed:0,in_progress:0,not_started:2,needs_review:0},matches:[],page:1,pages:1,filteredTotal:2}:
  {projects:[shared],local:false})))
 render(createElement(Projects,{userId:a.id,canScout:true,canShare:true}))
 await screen.findByText('Shared with you')
 fireEvent.click(screen.getByRole('button',{name:/Open project/}))
 await screen.findByRole('progressbar')
 expect(screen.queryByRole('button',{name:/Edit rules|^Share|Delete/})).toBeNull()
 expect(screen.getByRole('button',{name:'Refresh matches'})).toBeTruthy()
})

it('allows an administrator to share their own project and remove access',async()=>{
 const owned={id:a.id,name:'Finals',match:'all',rules:[{field:'tier',value:'finals'}],revision:1}
 const member={id:b.id,email:'scout@example.org'}
 const fetcher=vi.fn(async(_url:string,init?:RequestInit)=>{
  const body=init?.body?JSON.parse(String(init.body)):null
  if(body?.action==='results')return Response.json({counts:{total:1,completed:0,in_progress:0,not_started:1,needs_review:0},matches:[],page:1,pages:1,filteredTotal:1})
  return Response.json({projects:[body?.action==='share'?{...owned,shares:[member]}:owned],local:false})
 })
 vi.stubGlobal('fetch',fetcher)
 render(createElement(Projects,{userId:a.id,canScout:true,canShare:true}))
 fireEvent.click(await screen.findByRole('button',{name:/Open project/}))
 fireEvent.click(await screen.findByRole('button',{name:'Share'}))
 fireEvent.change(screen.getByLabelText('Team member email'),{target:{value:member.email}})
 fireEvent.click(screen.getByRole('button',{name:'Give access'}))
 fireEvent.click(await screen.findByRole('button',{name:/Remove access for/}))
 await screen.findByText('Access removed.')
 expect(screen.queryByText(member.email)).toBeNull()
 const calls=fetcher.mock.calls.flatMap(([,init])=>init?.body?[JSON.parse(String(init.body))]:[])
 expect(calls).toContainEqual({action:'share',id:a.id,email:member.email})
 expect(calls).toContainEqual({action:'revoke',id:a.id,shareId:b.id})
})
