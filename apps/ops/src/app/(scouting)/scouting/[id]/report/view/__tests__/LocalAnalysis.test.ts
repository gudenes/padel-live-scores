// @vitest-environment jsdom
import {createElement} from 'react'
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react'
import {it,expect,vi,afterEach} from 'vitest'
import LocalAnalysis from '../LocalAnalysis'
import AnalysisActivity from '../AnalysisActivity'
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('defaults off, sends explicit choices, and resets for a different video',async()=>{
 const sent:any[]=[];const video:any={id:'one',name:'match.mp4',size:100,duration:100};const players=['a','b','c','d'].map(id=>({id,name:id,shortName:id,avatar:'/'+id}));const setup:any={playerIds:players.map(p=>p.id),confirmed:true,file:{name:'match.mp4',size:100},analysisSeconds:100};
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  if(url.includes('calibration'))return Response.json({setup});
  if(init?.body)sent.push(JSON.parse(String(init.body)));
  return Response.json({job:null,workers:[]});
 }));
 const props={video,setup,players,onPrepare:vi.fn()};const view=render(createElement(LocalAnalysis,props));
 const toggle=await screen.findByRole('switch',{name:/Include ball tracking/});expect((toggle as HTMLInputElement).checked).toBe(false);
 fireEvent.click(screen.getByRole('button',{name:'Run analysis locally'}));
 await waitFor(()=>expect(sent).toHaveLength(1));expect(sent[0].includeBallTracking).toBe(false);
 await waitFor(()=>expect((toggle as HTMLInputElement).disabled).toBe(false));
 fireEvent.click(toggle);fireEvent.click(screen.getByRole('button',{name:'Run analysis locally'}));
 await waitFor(()=>expect(sent).toHaveLength(2));expect(sent[1].includeBallTracking).toBe(true);
 view.rerender(createElement(LocalAnalysis,{...props,video:{...video,id:'two'}}));
 await waitFor(()=>expect((screen.getByRole('switch',{name:/Include ball tracking/}) as HTMLInputElement).checked).toBe(false));
});
it('does not mark skipped ball tracking as completed',()=>{
 render(createElement(AnalysisActivity,{job:{status:'complete',stage:'review',setup:{includeBallTracking:false}},online:true}));
 expect(screen.queryByText('Ball tracking')).toBeNull();expect(screen.getByText('Publishing results')).toBeTruthy();
});
it('flags anonymous results and blocks a repeat run with the unlinked setup',async()=>{
 const players=['a','b','c','d'].map(id=>({id,name:id,shortName:id,avatar:'/'+id}))
 const setup={confirmed:true,file:{name:'match.mp4',size:100}}
 const video:any={id:'legacy',name:'match.mp4',size:100,duration:100}
 const manifest={players:['Far left','Far right','Near left','Near right'].map((name,i)=>({name,id:null,team:Math.floor(i/2)}))}
 const job={status:'complete',stage:'review',setup,result:{viewer:{manifest}}}
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({setup,job,workers:[]})))
 const onStatus=vi.fn()
 render(createElement(LocalAnalysis,{video,setup:null,players,onStatus,onPrepare:vi.fn()}))
 expect(await screen.findByText('Player links incomplete')).toBeTruthy()
 expect(screen.queryByText(/Results are ready/)).toBeNull()
 expect((screen.getByRole('button',{name:'Run another analysis'}) as HTMLButtonElement).disabled).toBe(true)
 expect(onStatus).toHaveBeenLastCalledWith('Player links incomplete')
})
