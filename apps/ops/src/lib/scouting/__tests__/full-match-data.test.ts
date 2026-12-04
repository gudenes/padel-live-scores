import {afterEach,expect,it,vi} from 'vitest';
import {completeMatchCsvParts,fullMatchVisionData} from '../full-match-data';
import type {AnalysisResult} from '../use-analysis-result';
const result={id:'job',videoId:'video',assetBase:'/assets/',manifest:{start:65,end:125,movement:{version:1}}} as AnalysisResult;
afterEach(()=>vi.unstubAllGlobals());
const ok=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status});
it('embeds every tracking field, published movement and shot exclusions across the whole interval',async()=>{
 const row={source_s:65,players:{p0:{court_m:[1,2],pose:[[1,2,3]],confidence:.7}},ball:{x:1},future:{a:false}};
 const shot={rallyId:'r',time:65,status:'excluded',reason:'contact_rejected'};
 const fetcher=vi.fn(async (url:string)=>url.includes('shot-map')?ok({events:[shot]}):url.includes('movement-')?ok({data:{p0:[{speed:3}]},motion:{p0:[]},version:1}):ok({rows:[row],metadata:'kept'}));
 vi.stubGlobal('fetch',fetcher);
 const out=await fullMatchVisionData('match',true,result);
 expect(fetcher.mock.calls.map(c=>c[0])).toEqual(['/assets/001.json','/assets/movement-001.json','/assets/002.json','/assets/movement-002.json','/api/internal/lab-vision/shot-map/job?match=match&kind=manual']);
 expect(out.trackingRows).toEqual([row,row]);
 expect(out.trackingChunks[0]).toEqual({file:'001.json',metadata:'kept'});
 expect(out.movementChunks).toHaveLength(2);expect(out.shotMap).toEqual({events:[shot]});
});
it('represents no published analysis explicitly without fetching',async()=>{
 const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
 expect(await fullMatchVisionData('m',false,null)).toMatchObject({status:'unavailable',trackingRows:[]});expect(fetcher).not.toHaveBeenCalled();
});
it('rejects failed tracking and incomplete shot maps',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>ok({error:'failed'},503)));
 await expect(fullMatchVisionData('m',false,result)).rejects.toThrow('001.json');
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('shot-map')?ok({events:[{reason:'tracking_file_unavailable'}]}):url.includes('movement-')?ok({data:{},motion:{}}):ok({rows:[]})));
 await expect(fullMatchVisionData('m',false,result)).rejects.toThrow('incomplete');
});
it('allows explicitly absent scouting',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('shot-map')?ok({error:'Saved video scouting is needed to locate shots.'},409):url.includes('movement-')?ok({data:{},motion:{}}):ok({rows:[]})));
 expect((await fullMatchVisionData('m',false,result)).shotMap).toMatchObject({status:'unavailable'});
});
function parse(csv:string){const rows:string[][]=[];let row:string[]=[],value='',quoted=false;for(let i=0;i<csv.length;i++){const c=csv[i];if(c==='"'){if(quoted&&csv[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}else if(c===','&&!quoted){row.push(value);value='';}else if(c==='\r'&&!quoted&&csv[i+1]==='\n'){row.push(value);rows.push(row);row=[];value='';i++;}else value+=c;}return rows;}
it('exports typed records, escaped paths, empty containers and future nested metrics without CSV corruption',()=>{
 const frame={time:1,players:{p0:{court_m:[0,20],inferred:false}},label:'=SUM(1,2)\n"quoted"'};
 const rows=parse(completeMatchCsvParts({computerVision:{trackingRows:[frame]},'a/b~c':null,empty:[],negative:-2,flag:false}).join('')).slice(1);
 expect(rows.every(r=>r.length===5)).toBe(true);
 expect(JSON.parse(rows.find(r=>r[1]==='/computerVision/trackingRows/0')![4])).toEqual(frame);
 expect(rows.find(r=>r[1]==='/a~1b~0c')![4]).toBe('null');
 expect(rows.find(r=>r[1]==='/empty')![4]).toBe('[]');
 expect(rows.find(r=>r[1]==='/flag')![4]).toBe('false');
 expect(rows.find(r=>r[1]==='/negative')![4]).toBe('-2');
});
