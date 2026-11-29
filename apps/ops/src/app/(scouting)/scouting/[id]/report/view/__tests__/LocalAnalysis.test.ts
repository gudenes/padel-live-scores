// @vitest-environment jsdom
import {createElement} from 'react'
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react'
import {it,expect,vi,afterEach} from 'vitest'
import LocalAnalysis from '../LocalAnalysis'
import AnalysisActivity from '../AnalysisActivity'
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('defaults off, sends explicit choices, and resets for a different video',async()=>{
 const sent:any[]=[];const video:any={id:'one',name:'match.mp4',size:100,duration:100};const setup:any={confirmed:true,file:{name:'match.mp4',size:100},analysisSeconds:100};
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  if(url.includes('calibration'))return Response.json({setup});
  if(init?.body)sent.push(JSON.parse(String(init.body)));
  return Response.json({job:null,workers:[]});
 }));
 const props={video,setup,onPrepare:vi.fn()};const view=render(createElement(LocalAnalysis,props));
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
