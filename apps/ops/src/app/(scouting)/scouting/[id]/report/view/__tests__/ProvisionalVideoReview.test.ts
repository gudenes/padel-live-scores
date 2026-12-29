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
import {annotationCounts,annotationText} from '@/lib/scouting/review-annotations'
import VideoReview from '../VideoReview'
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('labels flagged points and seeks in source seconds even when the recorded broadcast offset is nonzero', async () => {
 const videoUrl=null
 const point={id:'point',number:1,before:{sets:[{a:0,b:0}],currentGame:{a:0,b:0},phase:'game'},server:0,player:0,winner:'a',outcome:'winner',shot:'smash',breakPoint:null,setPoint:{a:false,b:false},matchPoint:{a:false,b:false}}
 const data:any={videoUrl,replayAlignment:null,players:[0,1,2,3].map(i=>({id:'player'+i,name:'Player '+i,shortName:'P'+i,avatar:'/placeholder.svg'})),meta:{tournament:'Test match'},sets:[{a:6,b:4}],scopes:{all:{points:[point],taps:[{id:'point',start:200,end:210,touches:[]}]}}}
 data.processedVideoId='video'
 data.scopes.all.points.push({...point,number:2,id:'second'})
 data.scopes.all.taps.push({id:'second',start:251,end:260,touches:[]})
 const video={id:'video',name:'match.mp4',size:10,duration:300,offset:30132,url:'/match.mp4',expiresAt:0}
 const context={matchId:'match',manual:false,userId:'viewer',provisional:{jobId:'pinned',held:[2],gaps:[2],notes:{2:{call:'Possible racket touch',detail:'Serve obscured, strike time estimated'}}}}
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
   if(url.includes('/match-video/'))return Response.json({configured:true,canUpload:false,video})
   return Response.json({videoId:'video',result:null})
 }))
 render(createElement(VideoReview,{data,scope:'all',reviewContext:context}))
 const select=screen.getByRole('combobox',{name:'Select point to review'})
 await waitFor(()=>expect(screen.getByTestId('player').getAttribute('data-source')).toBe(video.url))
 expect(screen.getByRole('option',{name:/Point 2 .*Judgment call.*Serve obscured/})).toBeTruthy()
 expect(screen.getByRole('option',{name:/Point 1/}).textContent).not.toMatch(/Judgment|obscured/)
 fireEvent.change(select,{target:{value:'second'}})
 expect(await screen.findByText('Judgment call · Possible racket touch · ⓘ Serve obscured, strike time estimated')).toBeTruthy()
 await waitFor(()=>expect(screen.getByTestId('player').getAttribute('data-time')).toBe('248'))
})

it('counts an overlapping serve note once and separates technical details from judgment calls', () => {
 const notes={27:{detail:'Serve obscured'},35:{detail:'Racket side unknown'},59:{detail:'Serve obscured'},69:{call:'Possible touch',detail:'Serve obscured'},97:{call:'Racket or body'}}
 expect(annotationCounts(notes)).toEqual({calls:2,detailOnly:3})
 expect(annotationText(notes[35])).toBe('ⓘ Racket side unknown')
 expect(annotationText(notes[97])).toBe('Judgment call · Racket or body')
 expect(annotationText()).toBe('')
})
