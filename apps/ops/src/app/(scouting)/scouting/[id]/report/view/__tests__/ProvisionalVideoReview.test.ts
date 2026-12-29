// @vitest-environment jsdom
import {createElement} from 'react'
import {render,screen,waitFor,cleanup,fireEvent} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
vi.mock('../ReplayPlayer',()=>({default:({source,command}:any)=>createElement('div',{'data-testid':'player','data-source':source.url,'data-time':command.time,'data-serial':command.serial})}))
vi.mock('../VideoUploadWizard',()=>({default:()=>{throw Error('No upload wizard expected')}}))

vi.mock('../LocalAnalysis',()=>({default:()=>null}))
vi.mock('../ReviewNotes',()=>({default:()=>null}))
vi.mock('../LabVisionMiniature',()=>({default:()=>null}))
vi.mock('../ShotLocationMap',()=>({default:()=>null}))
vi.mock('../CourtMovementMap',()=>({default:()=>null}))
vi.mock('../ReplayMomentum',()=>({default:()=>null}))
vi.mock('../MatchVideoTimeline',()=>({default:()=>null}))
vi.mock('@/lib/scouting/use-movement-series',()=>({useMovementSeries:()=>({data:null,motion:null,progress:0,error:''})}))
import {annotationText} from '@/lib/scouting/review-annotations'
import VideoReview from '../VideoReview'
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('shows only technical notes and seeks in source seconds even when the recorded broadcast offset is nonzero', async () => {
 const videoUrl=null
 const point={id:'point',number:1,before:{sets:[{a:0,b:0}],currentGame:{a:0,b:0},phase:'game'},server:0,player:0,winner:'a',outcome:'winner',shot:'smash',breakPoint:null,setPoint:{a:false,b:false},matchPoint:{a:false,b:false}}
 const data:any={videoUrl,replayAlignment:null,players:[0,1,2,3].map(i=>({id:'player'+i,name:'Player '+i,shortName:'P'+i,avatar:'/placeholder.svg'})),meta:{tournament:'Test match'},sets:[{a:6,b:4}],scopes:{all:{points:[point],taps:[{id:'point',start:200,end:210,touches:[]}]}}}
 data.processedVideoId='video'
 data.scopes.all.points.push({...point,number:2,id:'second'})
 data.scopes.all.taps.push({id:'second',start:251,end:260,touches:[]})
 const video={id:'video',name:'match.mp4',size:10,duration:300,offset:30132,url:'/match.mp4',expiresAt:0}
 const context={matchId:'match',manual:false,userId:'viewer',provisional:{jobId:'pinned',held:[1,2],gaps:[2],notes:{1:{call:'Possible touch'},2:{call:'Possible racket touch',detail:'Serve obscured, strike time estimated'}}}}
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
   if(url.includes('/match-video/'))return Response.json({configured:true,canUpload:false,video})
   return Response.json({videoId:'video',result:null})
 }))
 render(createElement(VideoReview,{data,scope:'all',reviewContext:context}))
 const select=screen.getByRole('combobox',{name:'Select point to review'})
 await waitFor(()=>expect(screen.getByTestId('player').getAttribute('data-source')).toBe(video.url))
 // The source URL may be rendered before the initial seek effect has settled.
 await waitFor(()=>expect(screen.getByTestId('player').getAttribute('data-time')).toBe('197'))
 expect(screen.getByRole('option',{name:/Point 2 .*ⓘ Serve obscured/})).toBeTruthy()
 expect(screen.getByRole('option',{name:/Point 1/}).textContent).not.toMatch(/Judgment|obscured|touch|ⓘ/)
 fireEvent.change(select,{target:{value:'second'}})
 expect(await screen.findByText('ⓘ Serve obscured, strike time estimated')).toBeTruthy()
 expect(screen.queryByText(/Judgment call|Possible racket touch|Possible touch/)).toBeNull()
 await waitFor(()=>expect(screen.getByTestId('player').getAttribute('data-time')).toBe('248'))
})

it('limits public point annotations to technical details, including points with both kinds of evidence', () => {
 expect(annotationText({call:'Possible touch',detail:'Serve obscured'})).toBe('ⓘ Serve obscured')
 expect(annotationText({detail:'Racket side unknown'})).toBe('ⓘ Racket side unknown')
 expect(annotationText({call:'Racket or body'})).toBe('')
 expect(annotationText()).toBe('')
})
