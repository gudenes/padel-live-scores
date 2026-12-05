// @vitest-environment jsdom
import {createElement} from 'react'
import {render,screen,waitFor,cleanup,act} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
vi.mock('../ReplayPlayer',()=>({default:({source,command}:any)=>createElement('div',{'data-testid':'player','data-source':source.url,'data-time':command.time,'data-serial':command.serial})}))
vi.mock('../VideoUploadWizard',()=>({default:()=>{throw Error('Shared visitors cannot configure uploads')}}))
vi.mock('../HostedVideoUpload',()=>({default:()=>{throw Error('Shared visitors cannot upload')}}))
vi.mock('../LocalAnalysis',()=>({default:()=>{throw Error('Shared visitors cannot start analysis')}}))
vi.mock('../LabVisionMiniature',()=>({default:()=>null}))
vi.mock('../ShotLocationMap',()=>({default:()=>null}))
vi.mock('../CourtMovementMap',()=>({default:()=>null}))
vi.mock('../ReplayMomentum',()=>({default:()=>null}))
vi.mock('../MatchVideoTimeline',()=>({default:()=>null}))
vi.mock('@/lib/scouting/use-movement-series',()=>({useMovementSeries:()=>({data:null,motion:null,progress:0,error:''})}))
import VideoReview from '../VideoReview'
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it.each([null,'https://example.com/broadcast.mp4'])('plays uploaded shared video with async alignment and no admin requests (broadcast %s)',async(videoUrl)=>{
 const token='abcdefghijklmnopqrstuv',base=`/s/${token}/data`
 const point={id:'point',number:1,before:{sets:[{a:0,b:0}],currentGame:{a:0,b:0},phase:'game'},server:0,player:0,winner:'a',outcome:'winner',shot:'smash',breakPoint:null,setPoint:{a:false,b:false},matchPoint:{a:false,b:false}}
 const data:any={videoUrl,replayAlignment:null,players:[0,1,2,3].map(i=>({id:'player'+i,name:'Player '+i,shortName:'P'+i,avatar:'/placeholder.svg'})),meta:{tournament:'Test match'},sets:[{a:6,b:4}],scopes:{all:{points:[point],taps:[{id:'point',start:200,end:210,touches:[]}]}}}
 const video={id:'video',name:'match.mp4',size:10,duration:300,offset:50,url:`${base}/video/playback?video=video`,expiresAt:0}
 let resolveAnalysis!:(response:Response)=>void
 const pending=new Promise<Response>(resolve=>{resolveAnalysis=resolve})
 const fetcher=vi.fn(async(url:string)=>{
  if(url.startsWith(`${base}/analysis`))return pending
  if(url===`${base}/notes`)return Response.json({notes:[]})
  if(url===`${base}/shot-map/analysis`)return Response.json({events:[]})
  throw Error(`Unexpected request: ${url}`)
 })
 vi.stubGlobal('fetch',fetcher)
 render(createElement(VideoReview,{data,scope:'all',readOnly:true,initialPointId:'point',reviewContext:{matchId:'match',manual:false,userId:'',shareToken:token},sharedVideo:{video,loading:false,error:'',retry:vi.fn()}}))
 expect(screen.getByTestId('player').getAttribute('data-source')).toBe(video.url)
 expect(screen.getByTestId('player').getAttribute('data-time')).toBe('0')
 await act(async()=>resolveAnalysis(Response.json({videoId:'video',result:{id:'analysis',videoId:'video',updatedAt:'now',assetBase:`${base}/assets/analysis/`,manifest:{players:[],start:0,end:300,partial:false,broadcastOffset:50,scoutingAlignment:{version:1,method:'reviewed',offsetSeconds:110}}}})))
 await waitFor(()=>expect(screen.getByTestId('player').getAttribute('data-time')).toBe('87'))
 expect(screen.queryByRole('button',{name:'Add video'})).toBeNull()
 expect(screen.queryByRole('button',{name:'Save alignment to match'})).toBeNull()
 expect(fetcher.mock.calls.every(([url])=>url.startsWith(base+'/'))).toBe(true)
})
