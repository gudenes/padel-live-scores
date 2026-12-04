// @vitest-environment jsdom
import {createElement} from 'react'
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import AIReviewQueue from '@/app/(scouting)/lab-vision/AIReviewQueue'
import {AI_REVIEW_PROMPT_VERSION, type AIReview} from '../ai-review-types'
import {taxonomyVersion} from '../shot-taxonomy'

const capture = vi.hoisted(() => vi.fn())
vi.mock('../capture-review-frames', () => ({captureReviewFrames:capture}))
vi.mock('@/app/(scouting)/lab-vision/QuickShotReview', () => ({default:({onSaved}:{onSaved:()=>void}) => createElement('button',{onClick:onSaved},'Save corrected annotation')}))
const sample = {id:'a',jobId:'j',videoId:'v',matchId:'m',time:4,start:2,end:6,duration:10,box:null,player:'Player A',shot:'Groundstroke'}
const review: AIReview = {id:'r',annotationSha256:'hash',annotationId:'a',sample,sourceStatus:'verified',status:'queued',createdAt:'2026-12-04T20:00:00Z',updatedAt:'2026-12-04T20:00:00Z',createdBy:'operator',attempts:0,promptVersion:AI_REVIEW_PROMPT_VERSION,taxonomyVersion,model:'fixture',evidenceTimes:[3.3,3.65,4,4.35,4.7],priorityReason:'Unreviewed annotation'}
const result = {summary:'Check the shot label.',priority:'high' as const,box:{verdict:'uncertain' as const,reason:'No saved box.',evidenceTimes:[4]},shot:{verdict:'mismatch' as const,reason:'Trajectory suggests a lob.',suggestedLabel:'Lob',evidenceTimes:[4.7]},timing:{verdict:'supported' as const,reason:'Contact is visible.',evidenceTimes:[4]}}
const response = (value: unknown, status = 200) => Promise.resolve({ok:status<400,status,json:async()=>value} as Response)
const workspace = {source:{jobId:'j',videoId:'v'},video:{url:'/source.mp4',duration:10},annotations:[sample],players:[{name:'Player A',id:'p'}]}
const frames = review.evidenceTimes.map(time => ({time,dataUrl:'data:image/jpeg;base64,fixture'}))
const queue = (reviews: AIReview[] = [review], nextCursor: string | null = null) => ({reviews,nextCursor,configured:true,model:'fixture',annotations:{total:5,classes:[{name:'Groundstroke',count:5}],unreviewed:4,queued:1,running:0,failed:0,complete:0}})
const batchRows = (count:number) => Array.from({length:count}, (_, index) => ({...review,id:`r${index}`,annotationId:`a${index}`,sample:{...sample,id:`a${index}`}}))
const body = (options?: RequestInit) => options?.method === 'POST' ? JSON.parse(options.body as string) : null

function backend(rows:AIReview[], evaluate?: (row:AIReview,index:number)=>Promise<Response>) {
  let evaluated = 0
  const fetch = vi.fn((url:string, options?:RequestInit) => {
    if (url.includes('/workspace')) return response(workspace)
    const action = body(options)
    if (action?.action === 'enqueue') return response({batch:rows,added:rows.length,skipped:[]})
    if (action?.action === 'evaluate') {
      const row = rows.find(row=>row.id === action.reviewId)!
      return evaluate ? evaluate(row,evaluated++) : response({review:{...row,status:'complete',result}})
    }
    if (action?.action === 'capture-failed') return response({review:{...review,status:'failed'}})
    return response(queue(rows))
  })
  vi.stubGlobal('fetch',fetch)
  return fetch
}

describe('annotation-only AI review', () => {
  beforeEach(() => {capture.mockReset(); capture.mockResolvedValue(frames); vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{})})
  afterEach(() => {cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks()})

  it('loads the annotation library without snapshot inputs and does not start AI automatically', async () => {
    const fetch = backend([review])
    render(createElement(AIReviewQueue))
    await screen.findByRole('button',{name:'Review next 5'})
    expect(fetch.mock.calls[0][0]).toBe('/api/internal/lab-vision/ai-review')
    expect(fetch.mock.calls.every(([, options])=>!options?.method)).toBe(true)
    expect(capture).not.toHaveBeenCalled()
  })

  it('reviews the next five sequentially from verified source video and never retries batch calls', async () => {
    const rows = batchRows(5)
    let inFlight = 0, maximum = 0
    const fetch = backend(rows,async row=>{
      inFlight++; maximum = Math.max(maximum,inFlight)
      await new Promise(resolve=>setTimeout(resolve,1))
      inFlight--; return response({review:{...row,status:'complete',result}})
    })
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText('5 completed · 0 failed · 0 skipped.')
    expect(maximum).toBe(1)
    expect(capture).toHaveBeenCalledTimes(5)
    expect(capture.mock.calls[0][0]).toBe('/source.mp4')
    const posts = fetch.mock.calls.map(([, options])=>body(options)).filter(Boolean)
    expect(posts[0]).toEqual({action:'enqueue',limit:5})
    expect(posts.filter(row=>row.action==='evaluate').map(row=>row.reviewId)).toEqual(rows.map(row=>row.id))
    expect(posts.filter(row=>row.action==='evaluate').every(row=>row.retry===undefined)).toBe(true)
  })

  it('passes the selected class to server batch selection', async () => {
    const fetch = backend([])
    render(createElement(AIReviewQueue))
    fireEvent.change(await screen.findByLabelText('Shot class'),{target:{value:'Groundstroke'}})
    await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.endsWith('?shot=Groundstroke'))).toBe(true))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText(/No new or queued annotations match this class/)
    expect(fetch.mock.calls.map(([, options])=>body(options)).find(row=>row?.action==='enqueue')).toEqual({action:'enqueue',limit:5,shot:'Groundstroke'})
  })

  it('continues past one failed provider call without retrying it', async () => {
    const fetch = backend(batchRows(3),async (row,index)=>index===1?response({error:'Provider unavailable.'},502):response({review:{...row,status:'complete',result}}))
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText('2 completed · 1 failed · 0 skipped.')
    expect(screen.getByText('Groundstroke at 0:04.00: Provider unavailable.')).toBeTruthy()
    expect(fetch.mock.calls.map(([, options])=>body(options)).filter(row=>row?.action==='evaluate').map(row=>row.reviewId)).toEqual(['r0','r1','r2'])
    expect(fetch.mock.calls.map(([, options])=>body(options)).some(row=>row?.action==='capture-failed')).toBe(false)
  })

  it.each([502,200])('reports a non-JSON HTTP %s response clearly without counting the review as complete or retrying', async status => {
    const fetch = backend(batchRows(2),async (row,index)=>index===0
      ? new Response('<html><body>Proxy failure details</body></html>',{status,headers:{'Content-Type':'text/html'}})
      : response({review:{...row,status:'complete',result}}))
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText('1 completed · 1 failed · 0 skipped.')
    expect(screen.getByText(`Groundstroke at 0:04.00: The review server returned an unreadable response (HTTP ${status}). Refresh reviews to check whether the request completed before retrying.`)).toBeTruthy()
    expect(screen.queryByText(/Proxy failure details|Unexpected token/)).toBeNull()
    const posts = fetch.mock.calls.map(([, options])=>body(options)).filter(Boolean)
    expect(posts.filter(row=>row.action==='evaluate').map(row=>row.reviewId)).toEqual(['r0','r1'])
    expect(posts.some(row=>row.retry || row.action==='capture-failed')).toBe(false)
    expect(fetch.mock.calls.filter(([url,options])=>url==='/api/internal/lab-vision/ai-review'&&!options?.method)).toHaveLength(2)
  })

  it('stops after an HTML 429 response instead of treating it as a generic parsing failure', async () => {
    const fetch = backend(batchRows(3),async()=>new Response('<html>Rate limit page</html>',{status:429,headers:{'Content-Type':'text/html'}}))
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText('0 completed · 0 failed · 0 skipped. Stopped at the AI usage limit. Remaining annotations stay queued.')
    expect(fetch.mock.calls.map(([, options])=>body(options)).filter(row=>row?.action==='evaluate')).toHaveLength(1)
    expect(capture).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/Rate limit page|Unexpected token/)).toBeNull()
  })

  it('shows the JSON validation error for HTTP 422 and continues without retrying that review', async () => {
    const fetch = backend(batchRows(2),async (row,index)=>index===0
      ? response({error:'AI review output could not be validated.',review:{...row,status:'failed'}},422)
      : response({review:{...row,status:'complete',result}}))
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText('1 completed · 1 failed · 0 skipped.')
    expect(screen.getByText('Groundstroke at 0:04.00: AI review output could not be validated.')).toBeTruthy()
    const posts = fetch.mock.calls.map(([, options])=>body(options)).filter(Boolean)
    expect(posts.filter(row=>row.action==='evaluate').map(row=>row.reviewId)).toEqual(['r0','r1'])
    expect(posts.some(row=>row.retry || row.action==='capture-failed')).toBe(false)
  })

  it('stops the batch at a rate limit and leaves later annotations queued', async () => {
    const fetch = backend(batchRows(3),async()=>response({error:'Hourly review limit reached.'},429))
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText('0 completed · 0 failed · 0 skipped. Stopped at the AI usage limit. Remaining annotations stay queued.')
    expect(fetch.mock.calls.map(([, options])=>body(options)).filter(row=>row?.action==='evaluate')).toHaveLength(1)
    expect(capture).toHaveBeenCalledTimes(1)
  })

  it('counts provider throttling as a failed review while stopping later calls', async () => {
    const fetch = backend(batchRows(3),async row=>response({error:'Provider throttled the review.',review:{...row,status:'failed'}},429))
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText('0 completed · 1 failed · 0 skipped. Stopped at the AI usage limit. Remaining annotations stay queued.')
    expect(fetch.mock.calls.map(([, options])=>body(options)).filter(row=>row?.action==='evaluate')).toHaveLength(1)
    expect(screen.getByText('Groundstroke at 0:04.00: Provider throttled the review.')).toBeTruthy()
  })

  it('saves a decode failure, continues the batch, and does not call the provider for that annotation', async () => {
    capture.mockRejectedValueOnce(Error('Video could not be decoded.')).mockResolvedValue(frames)
    const fetch=backend(batchRows(2))
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText('1 completed · 1 failed · 0 skipped.')
    const posts=fetch.mock.calls.map(([, options])=>body(options)).filter(Boolean)
    expect(posts.filter(row=>row.action==='capture-failed')).toEqual([{action:'capture-failed',reviewId:'r0',error:'Video could not be decoded.'}])
    expect(posts.filter(row=>row.action==='evaluate').map(row=>row.reviewId)).toEqual(['r1'])
  })

  it('cancels frame capture before any AI call and never starts the next annotation', async () => {
    capture.mockImplementation((_src,_times,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')))))
    const fetch = backend(batchRows(3))
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await waitFor(()=>expect(capture).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button',{name:'Cancel review'}))
    await screen.findByText('0 completed · 0 failed · 0 skipped. Cancelled. Remaining annotations stay queued.')
    expect(fetch.mock.calls.map(([, options])=>body(options)).filter(row=>row?.action==='evaluate'||row?.action==='capture-failed')).toHaveLength(0)
  })

  it('explains that a submitted review may finish after cancellation', async () => {
    const rows=batchRows(2)
    const fetch=vi.fn((url:string,options?:RequestInit)=>{
      if(url.includes('/workspace'))return response(workspace)
      const action=body(options)
      if(action?.action==='enqueue')return response({batch:rows,added:2,skipped:[]})
      if(action?.action==='evaluate')return new Promise<Response>((_,reject)=>options?.signal?.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError'))))
      return response(queue(rows))
    })
    vi.stubGlobal('fetch',fetch)
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText('Review 1 of 2 · AI is checking the class and box…')
    fireEvent.click(screen.getByRole('button',{name:'Cancel review'}))
    await screen.findByText(/The submitted review may still finish; refresh to check/)
    expect(capture).toHaveBeenCalledTimes(1)
  })

  it('shows invalid annotation skip reasons without calling an empty batch successful', async () => {
    vi.stubGlobal('fetch',vi.fn((_url:string,options?:RequestInit)=>response(body(options)?{batch:[],added:0,skipped:[{annotationId:'a',reason:'Invalid clip bounds.'}]}:queue([]))))
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Review next 5'}))
    await screen.findByText('0 completed · 0 failed · 1 skipped.')
    expect(screen.getByText('Example 1: Invalid clip bounds.')).toBeTruthy()
    expect(capture).not.toHaveBeenCalled()
  })

  it('records an accepted finding without calling the annotation write endpoint', async () => {
    const fetch=vi.fn((url:string,options?:RequestInit)=>response(url.includes('/workspace')?workspace:body(options)?{review}:queue([{...review,status:'complete',result}])))
    vi.stubGlobal('fetch',fetch)
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Accept finding'}))
    await screen.findByText('Finding accepted. The saved annotation is unchanged.')
    const posts=fetch.mock.calls.filter(([, options])=>options?.method==='POST')
    expect(posts).toHaveLength(1)
    expect(posts[0][0]).toBe('/api/internal/lab-vision/ai-review')
    expect(body(posts[0][1])).toEqual({action:'adjudicate',reviewId:'r',decision:'accept',notes:''})
  })

  it('hides earlier revisions by default and prevents evaluating them in history', async () => {
    vi.stubGlobal('fetch',vi.fn((url:string)=>response(url.includes('/workspace')?workspace:queue([{...review,superseded:true,promptVersion:'old'}]))))
    render(createElement(AIReviewQueue))
    await screen.findByText('No reviews match these filters.')
    fireEvent.change(screen.getByLabelText('Status'),{target:{value:'history'}})
    await screen.findByText(/Earlier annotation revision. This review preserves/)
    expect((screen.getByRole('button',{name:'Review this annotation'}) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/This review uses an earlier class rubric/)).toBeTruthy()
  })

  it('loads later review pages and retains them on refresh', async () => {
    const later={...review,id:'r2',annotationId:'a2',sample:{...sample,shot:'Volley'}}
    const fetch=vi.fn((url:string)=>response(url.includes('/workspace')?workspace:queue(url.includes('after=')?[later]:[review],url.includes('after=')?null:'r')))
    vi.stubGlobal('fetch',fetch)
    render(createElement(AIReviewQueue))
    fireEvent.click(await screen.findByRole('button',{name:'Load more reviews'}))
    await screen.findByRole('button',{name:/Volley · 0:04.00/})
    fireEvent.click(screen.getByRole('button',{name:'Refresh reviews'}))
    await waitFor(()=>expect(fetch.mock.calls.filter(([url])=>url.includes('after=r'))).toHaveLength(2))
    expect(screen.getByRole('button',{name:/Volley · 0:04.00/})).toBeTruthy()
  })

  it('refuses mismatched source identity and marks capture failure without calling AI', async () => {
    const fetch=vi.fn((url:string,options?:RequestInit)=>response(url.includes('/workspace')?{...workspace,source:{jobId:'other',videoId:'v'}}:body(options)?.action==='enqueue'?{batch:[review],added:1,skipped:[]}:body(options)?.action==='capture-failed'?{review:{...review,status:'failed'}}:queue()))
    vi.stubGlobal('fetch',fetch)
    render(createElement(AIReviewQueue))
    await screen.findByText('The loaded source does not match this saved review.')
    expect((screen.getByRole('button',{name:'Review this annotation'}) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button',{name:'Review next 5'}))
    await screen.findByText('0 completed · 1 failed · 0 skipped.')
    expect(capture).not.toHaveBeenCalled()
    const posts=fetch.mock.calls.map(([,options])=>body(options)).filter(Boolean)
    expect(posts.at(-1)).toEqual({action:'capture-failed',reviewId:'r',error:'The loaded source does not match this saved review.'})
    expect(posts.some(row=>row.action==='evaluate')).toBe(false)
  })

  it('requires an explicit single-item retry for failed reviews', async () => {
    const failed={...review,status:'failed' as const,attempts:1,error:'Provider unavailable.'}
    const fetch=backend([failed])
    render(createElement(AIReviewQueue))
    const retry=await screen.findByRole('button',{name:'Retry AI review'})
    await waitFor(()=>expect((retry as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(retry)
    await screen.findByText(/AI findings saved/)
    expect(fetch.mock.calls.map(([,options])=>body(options)).find(row=>row?.action==='evaluate')).toMatchObject({reviewId:'r',retry:true})
  })

  it('refreshes source and review history after a human correction', async () => {
    let saved=false
    const fetch=vi.fn((url:string)=>response(url.includes('/workspace')?workspace:queue([{...review,status:'complete',result,superseded:saved}])))
    vi.stubGlobal('fetch',fetch)
    render(createElement(AIReviewQueue))
    const editor=await screen.findByRole('button',{name:'Open annotation editor'})
    await waitFor(()=>expect((editor as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(editor); saved=true
    fireEvent.click(await screen.findByRole('button',{name:'Save corrected annotation'}))
    await screen.findByText(/Correction saved as a new annotation revision/)
    await screen.findByText(/Earlier annotation revision. This review preserves/)
    expect(fetch.mock.calls.filter(([url])=>url.includes('/workspace')).length).toBeGreaterThanOrEqual(2)
  })
})
