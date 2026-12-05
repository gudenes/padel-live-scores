// @vitest-environment jsdom
import {renderHook,waitFor,cleanup,act} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {analysisResultUrl,shotMapUrl,sharedReportDataBase} from '../review-context'
import {useSharedVideo} from '../use-shared-video'
import {useAnalysisResult} from '../use-analysis-result'
import {useShotMap} from '../use-shot-map'
const token='abcdefghijklmnopqrstuv'
const context={matchId:'match',manual:true,shareToken:token}
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('keeps short and legacy report reads inside their visitor cookie paths',()=>{
 expect(sharedReportDataBase(token)).toBe(`/s/${token}/data`)
 const legacy='a'.repeat(43)
 expect(sharedReportDataBase(legacy)).toBe(`/shared/report/${legacy}/data`)
 expect(analysisResultUrl(context,'video')).toBe(`/s/${token}/data/analysis?video=video`)
 expect(shotMapUrl(context,'analysis')).toBe(`/s/${token}/data/shot-map/analysis`)
 expect(analysisResultUrl({matchId:'match',manual:true},'video')).toBe('/api/internal/lab-vision/results/match?kind=manual&video=video')
})
it('loads shared video, analysis, and shot locations without asking admin endpoints',async()=>{
 const video={id:'video',name:'match.mp4',url:`/s/${token}/data/video/playback?video=video`,offset:42}
 const analysis={id:'analysis',videoId:'video',updatedAt:'now',assetBase:`/s/${token}/data/assets/analysis/`,manifest:{}}
 const fetcher=vi.fn(async (url:string)=>{
  if(url.endsWith('/video'))return Response.json({configured:true,canUpload:false,video})
  if(url.includes('/data/analysis'))return Response.json({result:analysis,videoId:video.id})
  if(url.includes('/shot-map/'))return Response.json({events:[]})
  throw Error(`Unexpected request ${url}`)
 })
 vi.stubGlobal('fetch',fetcher)
 const v=renderHook(()=>useSharedVideo(token))
 const a=renderHook(()=>useAnalysisResult(context,'video'))
 const s=renderHook(()=>useShotMap(analysis as any,context))
 await waitFor(()=>{expect(v.result.current.video?.id).toBe('video');expect(a.result.current.result?.id).toBe('analysis');expect(s.result.current.data?.events).toEqual([])})
 expect(fetcher.mock.calls.every(([url])=>url.startsWith(`/s/${token}/data/`))).toBe(true)
})
it('clears inaccessible video and supports retry through the same shared scope',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(Response.json({error:'Verify your email again.'},{status:401})).mockResolvedValueOnce(Response.json({video:{id:'ready'}}))
 vi.stubGlobal('fetch',fetcher)
 const hook=renderHook(()=>useSharedVideo(token))
 await waitFor(()=>expect(hook.result.current.error).toBe('Verify your email again.'))
 expect(hook.result.current.video).toBeNull()
 act(()=>hook.result.current.retry())
 await waitFor(()=>expect(hook.result.current.video?.id).toBe('ready'))
 expect(hook.result.current.error).toBe('')
 expect(fetcher.mock.calls.every(([url])=>url===`/s/${token}/data/video`)).toBe(true)
})
