// @vitest-environment jsdom
import {createElement} from 'react'
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'
import AIReviewQueue from '@/app/(scouting)/lab-vision/AIReviewQueue'
import {AI_REVIEW_PROMPT_VERSION, type AIReview} from '../ai-review-types'
import {taxonomyVersion} from '../shot-taxonomy'

const sample = {id:'a',jobId:'j',videoId:'v',matchId:'m',time:4,start:2,end:6,duration:10,box:null,player:'Player A',shot:'Groundstroke'}
const snapshot = {id:'s',name:'Review collection',samples:[sample],classMapping:'review-taxonomy-v1',split:{m:'review'}}
const review: AIReview = {id:'r',snapshotId:'s',snapshotSha256:'hash',annotationId:'a',sample,split:'review',status:'queued',createdAt:'2026-12-04T20:00:00Z',updatedAt:'2026-12-04T20:00:00Z',createdBy:'operator',attempts:0,promptVersion:AI_REVIEW_PROMPT_VERSION,taxonomyVersion,model:'fixture',evidenceTimes:[3.3,3.65,4,4.35,4.7],priorityReason:'Class disagreement'}
const result = {summary:'Check the shot label.',priority:'high' as const,box:{verdict:'uncertain' as const,reason:'No saved box.',evidenceTimes:[4]},shot:{verdict:'mismatch' as const,reason:'Trajectory suggests a lob.',suggestedLabel:'Lob',evidenceTimes:[4.7]},timing:{verdict:'supported' as const,reason:'Contact is visible.',evidenceTimes:[4]}}
const response = (value: unknown) => Promise.resolve({ok:true,json:async()=>value} as Response)
const workspace = {source:{jobId:'j',videoId:'v'},video:{url:'/source.mp4',duration:10},annotations:[sample],players:[{name:'Player A',id:'p'}]}

describe('AI review queue decisions and navigation', () => {
  afterEach(() => {cleanup(); vi.unstubAllGlobals()})

  it('requeues old rubric examples and prevents evaluating them under a new rubric', async () => {
    const fetch = vi.fn((url: string, options?: RequestInit) => {
      if (url.includes('/workspace')) return response(workspace)
      if (options?.method === 'POST') return response({added:1})
      return response({reviews:[{...review,promptVersion:'old-rubric'}],configured:true,model:'fixture'})
    })
    vi.stubGlobal('fetch', fetch)
    render(createElement(AIReviewQueue, {snapshot,evaluations:[]}))
    await screen.findByText('This finding uses an earlier review rubric. Its evidence is preserved.')
    expect((screen.getByRole('button',{name:'Review boxes & class with AI'}) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Shot class'), {target:{value:'Groundstroke'}})
    fireEvent.click(screen.getByRole('button',{name:'Queue up to 20 examples'}))
    await waitFor(() => expect(fetch.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(true))
    const post = fetch.mock.calls.find(([, options]) => options?.method === 'POST')!
    expect(JSON.parse(post[1]!.body as string)).toEqual({action:'enqueue',snapshotId:'s',annotationIds:['a']})
  })

  it('records an accepted finding without calling the annotation write endpoint', async () => {
    const fetch = vi.fn((url: string, options?: RequestInit) => {
      if (url.includes('/workspace')) return response(workspace)
      if (options?.method === 'POST') return response({review})
      return response({reviews:[{...review,status:'complete',result}],configured:true,model:'fixture'})
    })
    vi.stubGlobal('fetch', fetch)
    render(createElement(AIReviewQueue, {snapshot,evaluations:[]}))
    fireEvent.click(await screen.findByRole('button',{name:'Accept finding'}))
    await screen.findByText('Finding accepted. The saved label and dataset snapshot are unchanged.')
    const posts = fetch.mock.calls.filter(([, options]) => options?.method === 'POST')
    expect(posts).toHaveLength(1)
    expect(posts[0][0]).toBe('/api/internal/lab-vision/ai-review')
    expect(JSON.parse(posts[0][1]!.body as string)).toEqual({action:'adjudicate',reviewId:'r',decision:'accept',notes:''})
  })

  it('loads later queue pages and refreshes the same loaded pages', async () => {
    const later = {...review,id:'r2',annotationId:'a2',sample:{...sample,id:'a2',shot:'Volley'}}
    const fetch = vi.fn((url: string) => {
      if (url.includes('/workspace')) return response(workspace)
      return response({reviews:url.includes('&after=')?[later]:[review],nextCursor:url.includes('&after=')?null:'r',configured:true,model:'fixture'})
    })
    vi.stubGlobal('fetch', fetch)
    render(createElement(AIReviewQueue, {snapshot:{...snapshot,samples:[sample,later.sample]},evaluations:[]}))
    fireEvent.click(await screen.findByRole('button',{name:'Load more reviews'}))
    await screen.findByRole('button',{name:/Volley · 0:04.00/})
    fireEvent.click(screen.getByRole('button',{name:'Refresh queue'}))
    await waitFor(() => expect(fetch.mock.calls.filter(([url]) => url.includes('&after=r'))).toHaveLength(2))
    expect(screen.getByRole('button',{name:/Volley · 0:04.00/})).toBeTruthy()
  })

  it('does not enable AI review when source identity differs from the frozen example', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => response(url.includes('/workspace')?{...workspace,source:{jobId:'other',videoId:'v'}}:{reviews:[review],configured:true,model:'fixture'})))
    render(createElement(AIReviewQueue, {snapshot,evaluations:[]}))
    await screen.findByText('The loaded source does not match this saved review.')
    expect((screen.getByRole('button',{name:'Review boxes & class with AI'}) as HTMLButtonElement).disabled).toBe(true)
  })

  it('checks unloaded pages before selecting the next batch of a detailed class', async () => {
    const later = {...review,id:'r2',annotationId:'a2',sample:{...sample,id:'a2'}}
    const fresh = {...sample,id:'a3'}
    const fetch = vi.fn((url: string, options?: RequestInit) => {
      if (url.includes('/workspace')) return response(workspace)
      if (options?.method === 'POST') return response({added:1,skipped:[]})
      return response({reviews:url.includes('&after=')?[later]:[review],nextCursor:url.includes('&after=')?null:'r',configured:true,model:'fixture'})
    })
    vi.stubGlobal('fetch', fetch)
    render(createElement(AIReviewQueue, {snapshot:{...snapshot,samples:[sample,later.sample,fresh]},evaluations:[]}))
    fireEvent.change(await screen.findByLabelText('Shot class'), {target:{value:'Groundstroke'}})
    fireEvent.click(screen.getByRole('button',{name:'Queue up to 20 examples'}))
    await screen.findByText('1 example added to the queue. No AI model was called.')
    const post = fetch.mock.calls.find(([, options]) => options?.method === 'POST')!
    expect(JSON.parse(post[1]!.body as string)).toEqual({action:'enqueue',snapshotId:'s',annotationIds:['a3']})
    expect(fetch.mock.calls.some(([url]) => url.includes('&after=r'))).toBe(true)
  })

  it('shows invalid-source skips instead of reporting an empty successful batch', async () => {
    const fetch = vi.fn((url: string, options?: RequestInit) => {
      if (options?.method === 'POST') return response({added:0,skipped:[{annotationId:'a',reason:'Invalid clip bounds.'}]})
      return response({reviews:[],configured:true,model:'fixture'})
    })
    vi.stubGlobal('fetch', fetch)
    render(createElement(AIReviewQueue, {snapshot,evaluations:[]}))
    fireEvent.click(await screen.findByRole('button',{name:'Queue up to 20 examples'}))
    await screen.findByText('Groundstroke at 0:04.00: Invalid clip bounds.')
    expect(screen.getByText('0 examples added to the queue. 1 skipped because the saved source needs correction. No AI model was called.')).toBeTruthy()
  })
})
