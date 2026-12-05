// @vitest-environment jsdom
import {createElement} from 'react'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import PbpInsightsView from '../PbpInsightsView'
import type {ReportContext} from '@/lib/scouting/report-view'

const context:ReportContext={meta:{duration:null,round:null,category:null,tournament:'Test',scheduled_at:null},
 avatars:{},pbp:[],players:['A','B','C','D'].map((name,i)=>({name,id:String(i)}))}
afterEach(()=>{cleanup();sessionStorage.clear();vi.unstubAllGlobals()})

it('opens real video setup from a match with four players and no points',async()=>{
 HTMLDialogElement.prototype.showModal=function(){this.open=true}
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({configured:true,canUpload:true,notes:[],video:null,result:null})))
 render(createElement(PbpInsightsView,{context,matchId:'match',reviewContext:{matchId:'match',manual:false,userId:'operator'},onScopeChange:()=>{}}))
 fireEvent.click(screen.getByRole('button',{name:'Video review'}))
 fireEvent.click(await screen.findByRole('button',{name:'Add video'}))
 expect(await screen.findByText('Drop your match video here')).toBeTruthy()
})
