// @vitest-environment jsdom
import {createElement} from 'react'
import {afterEach,beforeEach,it,expect,vi} from 'vitest'
import {render,screen,fireEvent,cleanup,within} from '@testing-library/react'
import SavedScoutingReport from '../../app/(scouting)/scouting/[id]/report/SavedScoutingReport'
import {freshDoc} from '../scouting/model'
vi.mock('next/navigation',()=>({useRouter:()=>({refresh:vi.fn()}),usePathname:()=>'/scouting/test/report',useSearchParams:()=>new URLSearchParams()}))
vi.mock('next/link',()=>({default:(props:Record<string,unknown>)=>createElement('a',props)}))
const players=['One','Two','Three','Four'].map((name,i)=>({id:String(i),name}))
const snap=(time:number)=>({tabId:1,documentId:'d',videoId:'v',mediaId:'m',page:'https://youtube.com/watch?v=v',time,seekEpoch:0,readyState:4,paused:false,seeking:false,at:'2026-10-06T00:00:00Z'})
const row={players,revision:1,updated_at:'2026-10-06T00:00:00Z',document:{version:1,label:'Test',cancelled:[],pending:null,setup:{names:players.map(p=>p.name),firstServer:0,otherServer:2,rule:'star-point',startingScore:{completed:[{a:6,b:4}],games:{a:5,b:4},points:{a:40,b:0},server:0,near:'a',advantageReturns:0}},rallies:[{id:'last',varReviewed:true,start:snap(100),end:snap(110),point:{player:0,outcome:'winner',shot:'smash',smashType:'power',x4:true}}]}}
beforeEach(()=>{
 sessionStorage.clear()
 Object.assign(HTMLDialogElement.prototype,{showModal(this:HTMLDialogElement){this.open=true},close(this:HTMLDialogElement){this.open=false}})
 vi.stubGlobal('IntersectionObserver',class {observe(){} disconnect(){}});vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}});vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null)})
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks()})
it('opens the saved extension insights without posting or creating admin scouting',async()=>{
 const fetch=vi.fn(async(_url:unknown,_options?:RequestInit)=>Response.json({session:row}));vi.stubGlobal('fetch',fetch)
 render(createElement(SavedScoutingReport,{matchId:'match',canShare:true,canViewCoverage:true}))
 await screen.findByText('1 observed points');expect(screen.getByText(/One \/ Two won/)).toBeTruthy()
 expect(screen.queryByRole('button',{name:'Publish LabVision Ultra'})).toBeNull()
 expect(screen.queryByRole('link',{name:'View public match report'})).toBeNull()
 expect(screen.queryByText(/The score includes a starting score/)).toBeNull()
 expect(document.querySelector('.rm-score-point')?.tagName).toBe('DIV')
 expect(document.querySelector('.rm-score-point')?.getAttribute('title')).toBeNull()
 expect(screen.queryByRole('button',{name:'Reports'})).toBeNull()
 const settings=screen.getByRole('button',{name:'Report settings'}).closest('details')!
 expect(settings.open).toBe(false)
 expect(within(screen.getByRole('group',{name:'Match report sections'})).queryByText('Data coverage')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Report settings'}))
 const coverage=within(settings).getByRole('button',{name:'Data coverage'})
 expect(coverage.getAttribute('aria-haspopup')).toBe('dialog')
 fireEvent.click(coverage)
 expect(settings.open).toBe(false)
 expect(screen.getByRole('dialog',{name:'Data quality'})).toBeTruthy()
 expect(screen.getByText(/The score includes a starting score/)).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Close data quality'}))
 expect(screen.queryByRole('dialog',{name:'Data quality'})).toBeNull()
 expect(screen.getByRole('button',{name:'Overview'}).getAttribute('aria-pressed')).toBe('true')
 fireEvent.click(screen.getByLabelText('Export match data'));expect(screen.getByRole('button',{name:'All match data (JSON)'})).toBeTruthy()
 expect(screen.getByRole('button',{name:'Player performance (CSV)'})).toBeTruthy()
 fireEvent.click(screen.getByLabelText('Export match data'))
 expect(fetch.mock.calls.map(c=>c[0]).filter(url=>url!=='/api/internal/lab-vision/results/match?kind=canonical')).toEqual(['/api/internal/video-scouting/match'])
 for(const c of fetch.mock.calls)expect(c[1]?.method??'GET').toBe('GET')
 fireEvent.click(screen.getByRole('button',{name:'Report settings'}))
 fireEvent.click(screen.getByRole('button',{name:'Refresh server copy'}));await screen.findByText('1 observed points');expect(fetch.mock.calls.filter(c=>c[0]==='/api/internal/video-scouting/match')).toHaveLength(2)
 for(const c of fetch.mock.calls)expect(c[1]?.method??'GET').toBe('GET')
})
it('falls back to the existing admin insights when no extension session exists',async()=>{
 const fetch=vi.fn(async(url:string,_options?:RequestInit)=>Response.json({session:url.includes('video-scouting')?null:{...row,document:freshDoc()}}));vi.stubGlobal('fetch',fetch)
 render(createElement(SavedScoutingReport,{matchId:'native'}));await screen.findByText('0 observed points')
 expect(screen.getByText(/Statistics cover saved observations/)).toBeTruthy()
 expect(fetch.mock.calls.map(c=>c[0]).filter(url=>url!=='/api/internal/lab-vision/results/native?kind=canonical')).toEqual(['/api/internal/video-scouting/native','/api/internal/scouting/native'])
 for(const c of fetch.mock.calls)expect(c[1]?.method??'GET').toBe('GET')
})
it('shows sync guidance for empty sessions and a retry for server failures',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({session:null})))
 render(createElement(SavedScoutingReport,{matchId:'empty'}));await screen.findByText('No saved scouting for this match')
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:'Sign in to admin as an operator.'},{status:401})))
 fireEvent.click(screen.getByRole('button',{name:'Report settings'}))
 fireEvent.click(screen.getByRole('button',{name:'Refresh server copy'}))
 expect(await screen.findByRole('alert')).toHaveProperty('textContent','Sign in to admin as an operator.')
})
it('reads private scouting insights and metadata without querying public matches or creating records',async()=>{
 const fetch=vi.fn(async(_url:string,_options?:RequestInit)=>Response.json({session:row,match:{match_date:'2018-10-08',tournament_label:'Historical replay'}}));vi.stubGlobal('fetch',fetch)
 render(createElement(SavedScoutingReport,{matchId:'private',manual:true}));await screen.findByText('1 observed points')
 expect(screen.getByText('Historical replay')).toBeTruthy()
 expect(screen.getByText('Private scouting · 2018-10-08')).toBeTruthy()
 expect(screen.getByRole('link',{name:'Matches'})).toBeTruthy()
 expect(fetch.mock.calls.map(c=>c[0]).filter(url=>url!=='/api/internal/lab-vision/results/private?kind=manual')).toEqual(['/api/internal/manual-video-scouting/private'])
 for(const c of fetch.mock.calls)expect(c[1]?.method??'GET').toBe('GET')
 expect(screen.queryByRole('link',{name:'Open admin scouting'})).toBeNull()
})
it('opens PBP-only insights and marks scouting widgets unavailable without creating a session',async()=>{
 const context={meta:{duration:'01:30',round:'Final',category:'men',tournament:'Example',scheduled_at:null},avatars:{},players,sets:[{a:6,b:4}],status:'finished',winnerPair:1,pbp:[{id:'point',game_id:'game',set_number:1,game_number:1,point_number:1,winner_pair:1,score_after:'15-0',server_player_id:null}],games:[{id:'game',set_number:1,game_number:1,winner_pair:1,server_player_id:null,is_tiebreak:false}]}
 const fetch=vi.fn(async(_url:unknown,_options?:RequestInit)=>Response.json({session:null}));vi.stubGlobal('fetch',fetch)
 sessionStorage.setItem('pn-pbp-view:'+location.pathname,JSON.stringify({tab:'Data coverage'}))
 render(createElement(SavedScoutingReport,{matchId:'pbp',context,canShare:true,canViewCoverage:true}));await screen.findByText('1 PBP records · No scouting')
 expect(screen.getByRole('button',{name:'Publish LabVision Ultra'})).toBeTruthy()
 expect(screen.getByRole('heading',{name:'Match momentum'})).toBeTruthy();expect(screen.queryByText('No saved scouting for this match')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Player performance'}));expect(screen.getAllByText('Not available')).toHaveLength(2)
 expect(within(screen.getByRole('group',{name:'Match report sections'})).queryByText('Data coverage')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Report settings'}))
 fireEvent.click(screen.getByRole('button',{name:'Data coverage'}))
 expect(screen.getByRole('dialog',{name:'Data coverage'}).textContent).toContain('Official PBP records')
 fireEvent.click(screen.getByRole('button',{name:'Close data coverage'}))
 expect(screen.getByRole('button',{name:'Player performance'}).getAttribute('aria-pressed')).toBe('true')
 fireEvent.click(screen.getByLabelText('Export match data'));expect(screen.getByRole('button',{name:'Scouted points (CSV)'})).toHaveProperty('disabled',true);expect(screen.getByRole('button',{name:'Official PBP (CSV)'})).toHaveProperty('disabled',false)
 expect(fetch).toHaveBeenCalledTimes(2);for(const call of fetch.mock.calls)expect(call[1]).not.toHaveProperty('method')
})
it('previews a frozen file before permitting a save, then blocks a conflicting scout',async()=>{
 const UltraImport=(await import('../../app/(scouting)/scouting/[id]/report/UltraImport')).default
 const preview={digest:'a'.repeat(64),matchId:'target',saved:false,names:players.map(p=>p.name),sets:[{a:6,b:0}],points:48,contacts:120,attempts:24,file:'test.mp4'}
 const fetch=vi.fn(async(url:string,_opts:RequestInit)=>url.endsWith('preview')?Response.json(preview):Response.json({error:'Already scouted'},{status:409}))
 vi.stubGlobal('fetch',fetch)
 const {container}=render(createElement(UltraImport,{matchId:'target'}))
 const dialog=container.querySelector('dialog')!
 dialog.showModal=()=>{dialog.open=true}
 fireEvent.click(screen.getByRole('button',{name:'Publish LabVision Ultra'}))
 const save=screen.getByRole('button',{name:'Publish first report'})
 expect(save).toHaveProperty('disabled',true)
 fireEvent.change(screen.getByLabelText('Ultra report package'),{target:{files:[new File(['{}'],'report.json')]}})
 await screen.findByText(preview.digest)
 expect(fetch.mock.calls.map(c=>c[0])).toEqual(['/api/internal/lab-vision/ultra/target?action=preview'])
 fireEvent.click(save)
 await screen.findByText('Already scouted')
 expect(save).toHaveProperty('disabled',true)
 expect(fetch.mock.calls[1][0]).toBe('/api/internal/lab-vision/ultra/target?action=publish')
 expect(new Headers(fetch.mock.calls[1][1].headers).get('X-Ultra-Digest')).toBe(preview.digest)
})

it('uses the server session without repeating either scouting request',async()=>{
 const fetch=vi.fn(async(_url:string)=>Response.json({}));vi.stubGlobal('fetch',fetch)
 render(createElement(SavedScoutingReport,{matchId:'match',initialReport:{source:'video',session:row,canResume:false}}))
 await screen.findByText('1 observed points')
 expect(fetch.mock.calls.filter(([url])=>url.includes('scouting/'))).toHaveLength(0)
})
it('opens an unscouted match without requesting fallback sessions',async()=>{
 const fetch=vi.fn();vi.stubGlobal('fetch',fetch)
 render(createElement(SavedScoutingReport,{matchId:'match',initialReport:null}))
 await screen.findByText('No saved scouting for this match')
 expect(fetch).not.toHaveBeenCalled()
})

it.each(['Data coverage','Reports'])('ignores retired tab %s for viewers including saved navigation',async tab=>{
 sessionStorage.setItem('pn-report-view:'+location.pathname,JSON.stringify({tab}))
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({session:row})))
 render(createElement(SavedScoutingReport,{matchId:'viewer'}))
 await screen.findByText('1 observed points')
 fireEvent.click(screen.getByRole('button',{name:'Report settings'}))
 expect(screen.getByRole('button',{name:'Overview'}).getAttribute('aria-pressed')).toBe('true')
 expect(within(screen.getByRole('group',{name:'Match report sections'})).queryByText('Data coverage')).toBeNull()
 expect(screen.queryByRole('button',{name:'Data coverage'})).toBeNull()
 expect(screen.queryByRole('dialog',{name:'Data coverage'})).toBeNull()
 expect(screen.queryByText('Reports')).toBeNull()
})

it('opens full-match quality from Scouted, loads evidence on demand and links only timed gaps', async () => {
  const matchId = 'c087ef11-0737-4311-b381-d5d116eabe36'
  const video = 'ff03d90e-0b16-43f3-a70e-b9bc36b39019'
  const run = '144ab864-139e-4164-818b-a13e1861affa'
  const uploaded = (time: number) => ({ ...snap(time), documentId: run, videoId: video, mediaId: 'upload:' + video })
  const session = { ...row, document: { ...row.document, captureMode: 'video', label: 'LabVision Ultra 1.4 / ' + run,
    setup: { ...row.document.setup, processedVideoId: video },
    rallies: [{ ...row.document.rallies[0], start: uploaded(100), end: uploaded(110) }],
  } }
  const fetch = vi.fn(async (url: string) => {
    if (url.includes('/quality?')) return Response.json({
      video: true, tracking: true, source: 'ultra14', sample: [{ label: 'Winning pair', known: 7, total: 7 }, { label: 'Ending type', known: 5, total: 7 }],
    })
    return Response.json({ result: null })
  })
  vi.stubGlobal('fetch', fetch)
  render(createElement(SavedScoutingReport, {
    matchId, canViewCoverage: true, initialReport: { session, source: 'video', canResume: false },
  }))
  const trigger = await screen.findByRole('button', { name: /Scouted · Ultra 1.4 · View data quality/ })
  expect(within(trigger).getByText('Ultra 1.4')).toBeTruthy()
  expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
  const requests = () => fetch.mock.calls.filter(([url]) => url.includes('/quality?'))
  expect(requests()).toHaveLength(0)
  fireEvent.click(trigger)
  const dialog = within(screen.getByRole('dialog', { name: 'Data quality' }))
  const agreement = await dialog.findByText('Sample agreement', { selector: 'summary span' })
  expect(dialog.queryByText('Compare with official records')).toBeNull()
  expect(dialog.queryByText('Data sources')).toBeNull()
  const guideButton = dialog.getByRole('button', { name: 'How to read data quality' })
  fireEvent.click(guideButton)
  const guide = screen.getByRole('dialog', { name: 'Reading data quality' })
  for (const range of ['90 and above', '75 to under 90', 'Below 75']) expect(within(guide).getByText(range)).toBeTruthy()
  fireEvent.click(within(guide).getByRole('button', { name: 'Got it' }))
  expect(guide.hasAttribute('open')).toBe(false)
  fireEvent.click(guideButton)
  fireEvent(guide, new Event('cancel', { cancelable: true }))
  expect(guide.hasAttribute('open')).toBe(false)
  expect(screen.getByRole('dialog', { name: 'Data quality' })).toBeTruthy()
  const fields = dialog.getByText('Field coverage', { selector: 'summary span' })
  const classification = dialog.getByText(/Shot classifications ·/)
  expect(dialog.getByRole('button', { name: 'About Shots classified' })).toBeTruthy()
  expect(dialog.getByRole('button', { name: 'About Minutes covered' })).toBeTruthy()
  for (const control of [agreement, fields, classification]) expect(control.closest('details')?.open).toBe(false)
  expect(classification.closest('details')?.parentElement?.closest('details')).toBe(fields.closest('details'))
  fireEvent.click(agreement)
  expect(agreement.closest('details')?.open).toBe(true)
  expect(dialog.getByText('71.4%')).toBeTruthy()
  expect(dialog.getByText('5 / 7')).toBeTruthy()
  const hint = dialog.getByRole('button', { name: 'About Winning pair' })
  fireEvent.focus(hint)
  expect(dialog.getByRole('tooltip').textContent).toContain('7 of 7 sampled rallies matched')
  fireEvent.blur(hint)
  expect(dialog.queryByRole('tooltip')).toBeNull()
  expect(dialog.getByText('Tracking complete')).toBeTruthy()
  expect(requests()).toHaveLength(1)
  fireEvent.click(fields)
  expect(fields.closest('details')?.open).toBe(true)
  expect(classification.closest('details')?.open).toBe(false)
  fireEvent.click(dialog.getByText(/Missing fields/))
  expect(dialog.getByRole('link', { name: /Review point 1 · Serve direction/ }).getAttribute('href'))
    .toBe('/scouting/' + matchId + '/report?point=last')
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('button', { name: 'Overview' }).getAttribute('aria-pressed')).toBe('true')
})

it('keeps the Scouted status read-only for a viewer without coverage access', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ result: null })))
  render(createElement(SavedScoutingReport, {
    matchId: 'viewer', initialReport: { session: row, source: 'video', canResume: false },
  }))
  expect(await screen.findByText('Scouted')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /View data quality/ })).toBeNull()
})

it('opens the nine-zone smash view from player performance and keeps the selected player',async()=>{
 vi.stubGlobal('fetch',vi.fn(async (url:string)=>Response.json(url.includes('lab-vision/results')?{result:null}:{session:row})))
 render(createElement(SavedScoutingReport,{matchId:'smash-navigation'}))
 fireEvent.click(await screen.findByRole('button',{name:/Analyze One in this match/}))
 fireEvent.click(screen.getByRole('button',{name:/Open smash map/}))
 expect(screen.getByRole('button',{name:'Smash map'}).getAttribute('aria-pressed')).toBe('true')
 const panel=within(screen.getByRole('region',{name:'Smash map'}))
 expect(panel.getByRole('button',{name:'One'}).getAttribute('aria-pressed')).toBe('true')
 expect(panel.getByText('100.0%')).toBeTruthy()
 expect(await panel.findByText(/No contact positions/)).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Performance'}))
 expect(screen.getByRole('region',{name:'One analysis'})).toBeTruthy()
})

it('switches the saved report to v2.0 and back with explicit coverage for missing sequences',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({session:row})))
 render(createElement(SavedScoutingReport,{matchId:'sequence-review'}))
 await screen.findByText('1 observed points')
 fireEvent.click(screen.getByRole('button',{name:'Report settings'}))
 function choose(name: RegExp){
  fireEvent.click(screen.getByRole('button',{name:/Report methodology/}))
  fireEvent.click(screen.getByRole('menuitemradio',{name}))
 }
 choose(/v2\.0/)
 expect(screen.getByText(/0\/1 finishes verified/).textContent).toContain('1 scored with v1.5')
 fireEvent.click(screen.getByText('Compare with v1.5'))
 expect(within(screen.getByRole('table',{name:'Player results from v1.5 to v2.0'})).getAllByRole('row')).toHaveLength(5)
 choose(/v1\.5/)
 expect(screen.queryByText('Compare with v1.5')).toBeNull()
})

it('opens the snapshot breakdown and restores focus on return', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ session: row })))
  render(createElement(SavedScoutingReport, { matchId: 'snapshot-review' }))
  await screen.findByText('1 observed points')
  for (const [name, target] of [
    ['Points won', 'points'],
    ['Service points won', 'service'],
    ['Clutch points won', 'clutch'],
  ]) {
    fireEvent.click(screen.getByRole('button', { name }))
    expect(document.activeElement?.getAttribute('data-breakdown')).toBe(target)
    const back = screen.getByRole('button', { name: /Back to snapshot/ })
    expect(back.closest('.report-controls')?.querySelector('[role=status]')?.textContent).toContain(name)
    if (target === 'service') fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    else fireEvent.click(back)
    expect(screen.queryByRole('button', { name: /Back to snapshot/ })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name }))
  }
})

it('consolidates shot and pace views under player performance and keeps point review separate', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ session: row })))
  sessionStorage.setItem('pn-report-view:' + location.pathname, JSON.stringify({tab:'Points & shots'}))
  render(createElement(SavedScoutingReport, { matchId: 'player-sections' }))
  const button = (name: string) => screen.getByRole('button', { name })
  await screen.findByRole('button', { name: 'Shot mix' })
  expect(button('Player performance').getAttribute('aria-pressed')).toBe('true')
  expect(button('Shot mix').getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByRole('button', {name:'Points & shots'})).toBeNull()
  fireEvent.click(button('Rally pace'))
  expect(button('Rally pace').getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByRole('region',{name:'Shot distribution'})).toBeNull()
  const top = within(screen.getByRole('group',{name:'Match report sections'}))
  fireEvent.click(top.getByRole('button',{name:'Movement load'}))
  expect(button('Movement load').getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByRole('group',{name:'Player performance sections'})).toBeNull()
  expect(screen.queryByRole('group',{name:'Movement load sections'})).toBeNull()
  fireEvent.click(button('Point review'))
  expect(screen.getByText('1 point found')).toBeTruthy()
  expect(screen.queryByRole('button',{name:'Shot direction'})).toBeNull()
})

it('shows serve placement and depth for the selected server, independently of rally direction', async () => {
  const rally = row.document.rallies[0]
  const point = { ...rally.point, opening: { servePlacement: 'wide', serveDepth: 'short' } }
  const session = { ...row, document: { ...row.document, rallies: [{ ...rally, point }] } }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ session })))
  render(createElement(SavedScoutingReport, { matchId: 'serve-view' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Player performance' }))
  fireEvent.click(screen.getByRole('button', { name: 'Serve & return' }))
  const picker = within(screen.getByRole('group', { name: 'Serve and return player' }))
  expect(screen.getByText('1 of 1 identified')).toBeTruthy()
  fireEvent.click(picker.getByRole('button', { name: 'One' }))
  const left = within(screen.getByRole('group', { name: 'Left serve' }))
  expect(left.getByRole('button', { name: /Wide, mix 100%, 1 of 1, win rate 100%/ })).toBeTruthy()
  expect(screen.getByText(/1 short · 0 medium · 0 deep/)).toBeTruthy()
  fireEvent.click(picker.getByRole('button', { name: 'Two' }))
  expect(screen.getByText('No eligible serves')).toBeTruthy()
})

it('preserves point outcomes without inferring placement from a missing observation', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ session: row })))
  render(createElement(SavedScoutingReport, { matchId: 'missing-serve' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Player performance' }))
  fireEvent.click(screen.getByRole('button', { name: 'Serve & return' }))
  const left = within(screen.getByRole('group', { name: 'Left serve' }))
  expect(left.getByText('Direction not recorded')).toBeTruthy()
  expect(left.getByText('1/1')).toBeTruthy()
  expect(left.queryByText('0%')).toBeNull()
})

it('restores the previous movement section as a top-level report tab', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({session:row})))
  sessionStorage.setItem('pn-report-view:' + location.pathname, JSON.stringify({
    tab:'Players', performanceTab:'movement', focusedPlayer:1,
  }))
  render(createElement(SavedScoutingReport,{matchId:'previous-movement'}))
  expect(await screen.findByRole('button',{name:'Movement load', pressed:true})).toBeTruthy()
  expect(screen.queryByRole('button',{name:'Movement & pace'})).toBeNull()
})

it('links to movement, keeps the selected player and separates full-match tracking from set load', async () => {
  const initial = location.href
  try {
    history.replaceState(null,'','?section=movement&playerSlot=1')
    const trackingFacts = players.map((_,i)=>({pilotMatches:1, pilotPoints:1, obs:10, net:i+1}))
    render(createElement(SavedScoutingReport, {
      matchId:'tracked', initialReport:{source:'video',session:row,canResume:false},trackingFacts,
    }))
    expect(await screen.findByRole('button',{name:'Movement load',pressed:true})).toBeTruthy()
    expect(screen.getByRole('button',{name:'Load & density',pressed:true})).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'Tracking metrics'}))
    const picker=within(screen.getByRole('group',{name:'Tracking metrics player'}))
    expect(picker.getByRole('button',{name:'Two',pressed:true})).toBeTruthy()
    expect(screen.getByText('Full match · Two')).toBeTruthy()
    fireEvent.click(picker.getByRole('button',{name:'One'}))
    expect(screen.getByText('Full match · One')).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'Set 2'}))
    expect(screen.queryByRole('region',{name:'Tracking metrics'})).toBeNull()
    expect(screen.getByText(/Select Full match to see/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'Full match'}))
    expect(screen.getByText('Full match · One')).toBeTruthy()
  } finally { history.replaceState(null,'',initial) }
})

it('restricts corrections to the pinned recording and offers the archived original after publication',async()=>{
 const {ProtectedReportActions}=await import('../../app/(scouting)/scouting/[id]/report/UltraImport')
 const targets=(await import('../lab-vision/ultra/protected-targets.json')).default
 const [matchId,{videoId,revision}]=Object.entries(targets)[0]
 const props={matchId,videoId,revision}
 const {rerender,container}=render(createElement(ProtectedReportActions,{...props,matchId:'other'}))
 expect(container.childElementCount).toBe(0)
 rerender(createElement(ProtectedReportActions,{...props,videoId:'other'}))
 expect(container.childElementCount).toBe(0)
 rerender(createElement(ProtectedReportActions,{...props,revision:revision-1}))
 expect(container.childElementCount).toBe(0)
 rerender(createElement(ProtectedReportActions,{...props,revision:revision+1}))
 expect(screen.queryByText('Publish correction')).toBeNull()
 const form=screen.getByRole('button',{name:'Download original'}).closest('form')
 expect(form?.method).toEqual('post')
 expect(form?.getAttribute('action')).toBe('/api/internal/lab-vision/ultra/'+matchId+'?action=download-original')
})

it('rejects a mismatched preview and submits only the checked revision digest',async()=>{
 const {ProtectedReportActions}=await import('../../app/(scouting)/scouting/[id]/report/UltraImport')
 const targets=(await import('../lab-vision/ultra/protected-targets.json')).default
 const [matchId,{videoId,revision,sessionSHA256}]=Object.entries(targets)[0]
 const preview={digest:'a'.repeat(64),matchId,saved:false,names:players.map(p=>p.name),sets:[{a:6,b:0}],points:48,
  contacts:120,attempts:24,file:'test.mp4',version:'1.4',linkedMeasurements:true,originalRevision:revision,
  originalSHA256:sessionSHA256,revision:revision+1}
 const fetch=vi.fn<typeof globalThis.fetch>()
  .mockResolvedValueOnce(Response.json({...preview,originalSHA256:'wrong'}))
  .mockResolvedValueOnce(Response.json(preview))
  .mockResolvedValueOnce(Response.json({error:'Newer edit'},{status:409}))
 vi.stubGlobal('fetch',fetch)
 render(createElement(ProtectedReportActions,{matchId,videoId,revision}))
 fireEvent.click(screen.getByRole('button',{name:'Publish correction'}))
 const save=screen.getByRole('button',{name:'Confirm correction'})
 const choose=()=>fireEvent.change(screen.getByLabelText('Ultra report package'),{target:{files:[new File(['{}'],'report.json')]}})
 choose()
 await screen.findByText(/Preview unavailable/)
 expect(save).toHaveProperty('disabled',true)
 choose()
 await screen.findByText(preview.digest)
 expect(save).toHaveProperty('disabled',false)
 fireEvent.click(save)
 await screen.findByText('Newer edit')
 expect(save).toHaveProperty('disabled',true)
 const base='/api/internal/lab-vision/ultra/'+matchId+'?action='
 expect(fetch.mock.calls.map(c=>c[0])).toEqual([base+'preview-revision',base+'preview-revision',base+'publish-revision'])
 expect(new Headers(fetch.mock.calls[2][1]?.headers).get('X-Ultra-Digest')).toBe(preview.digest)
})

it('opens correction preview for an operator on a pinned legacy extension session without processedVideoId',async()=>{
 const targets=(await import('../lab-vision/ultra/protected-targets.json')).default
 const [matchId,{revision}]=Object.entries(targets)[0]
 const context={players,meta:{duration:null,round:null,category:null,tournament:null,scheduled_at:null},avatars:{},pbp:[]}
 const props={matchId,context,initialReport:{source:'video' as const,session:{...row,revision},canResume:false}}
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({})))
 const {rerender}=render(createElement(SavedScoutingReport,props))
 await screen.findByText('1 observed points')
 expect(screen.queryByRole('button',{name:'Publish correction'})).toBeNull()
 rerender(createElement(SavedScoutingReport,{...props,canViewCoverage:true,canShare:true}))
 expect(await screen.findByRole('button',{name:'Publish correction'})).toBeTruthy()
})
