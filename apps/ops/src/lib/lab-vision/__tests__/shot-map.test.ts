import {describe,it,expect} from 'vitest';
import {normalizeShotPosition,locateShot,mapShots,shotSeeds,activeContactAnnotations,type ShotManifest,type ShotEvent} from '../shot-map';
import type {TrackRow} from '../../scouting/movement-series';
import {filterMappedShots} from '../../scouting/shot-map-filters';
import {courtOccupancy,mergeCourtWindows,normalizedSprint} from '../../scouting/court-analysis';
import type {SpeedSample} from '../../scouting/movement-series';
import type {SprintEvent} from '../../scouting/sprint-events';
const manifest:ShotManifest={start:0,end:120,duration:120,partial:false,chunks:2,coverage:[[0,120,1]],players:[]};
describe('shared court movement',()=>{
 const sample=(time:number,duration:number,heat:Record<string,number>):SpeedSample=>({time,duration,heat,speed:1,distance:1,segment:1});
 it('weights percentages by observed time and normalizes both court ends',()=>{const result=courtOccupancy({p:[sample(5,5,{'2,18':2,'7,1':3})]},['p'],[{start:0,end:5}]);expect(result.seconds).toBe(5);expect(result.cells[1].percent).toBe(100);expect(result.zones[0].percent).toBe(100);expect(result.coverage).toBe(100);});
 it('does not count missing tracking as dwell time',()=>{const result=courtOccupancy({p:[sample(1,1,{'2,18':1})]},['p'],[{start:0,end:10}]);expect(result.coverage).toBe(10);expect(result.cells.reduce((sum,c)=>sum+c.percent,0)).toBe(100);});
 it('selects only complete saved intervals within matching rallies',()=>{const result=courtOccupancy({p:[sample(1,1,{'2,18':1}),sample(2,1,{'2,12':1})]},['p'],[{start:.5,end:2}]);expect(result.seconds).toBe(1);expect(result.zones[2].percent).toBe(100);});
 it('merges overlapping rally windows without double-counting expected time',()=>{expect(mergeCourtWindows([{start:0,end:2},{start:1,end:3},{start:null,end:9}])).toEqual([{start:0,end:3}]);});
 it('normalizes sprint endpoints and rejects crossing court ends',()=>{expect(normalizedSprint({from:[2,18],to:[3,16]} as SprintEvent)).toMatchObject({from:[2,2],to:[3,4]});expect(normalizedSprint({from:[2,18],to:[3,2]} as SprintEvent)).toBeNull();});
});
const row=(time:number,xy=[2,18]):TrackRow=>({source_s:time,segment_id:1,overlay_visible:true,players:{p:{court_m:xy,position_source:'observed'}}});
describe('error locations',()=>{
 it('normalizes opposite court ends to the same player-facing position',()=>{expect(normalizeShotPosition([2,18])).toEqual([2,2]);expect(normalizeShotPosition([8,2])).toEqual([2,2]);});
 it('interpolates observed positions at contact',()=>{const result=locateShot([row(1),row(1.1,[4,16])],1.05,'p',manifest);expect(result.reason).toBeNull();expect(result.courtM![0]).toBeCloseTo(3);expect(result.normalizedM![1]).toBeCloseTo(3);});
 it('rejects gaps instead of choosing a distant position',()=>{expect(locateShot([row(1),row(2)],1.05,'p',manifest).reason).toBe('tracking_gap');});
 it('rejects camera cuts and missing coverage',()=>{expect(locateShot([row(1),{...row(1.1),segment_id:2}],1.05,'p',manifest).reason).toBe('camera_cut_or_rejected_view');expect(locateShot([row(1)],1,'p',{...manifest,coverage:[]}).reason).toBe('camera_cut_or_rejected_view');});
 it('rejects inferred positions, out-of-court positions and end changes',()=>{const inferred=row(1);inferred.players.p.position_source='inferred';expect(locateShot([inferred],1,'p',manifest).reason).toBe('missing_or_inferred_position');expect(locateShot([row(1,[-1,18])],1,'p',manifest).reason).toBe('outside_court');expect(locateShot([row(1),row(1.1,[2,2])],1.05,'p',manifest).reason).toBe('end_or_identity_change');});
 it('keeps replacement rejections active without reviving an approval',()=>{expect(activeContactAnnotations([{id:'a',status:'verified'},{id:'b',supersedes:'a',status:'excluded'}])).toEqual([{id:'b',supersedes:'a',status:'excluded'}]);});
 it('excludes court-end conflicts and unavailable tracking files',()=>{const seed={reason:null,time:1,playerKey:'p',expectedNear:false,status:'excluded'} as ShotEvent;expect(mapShots([seed],[row(1)],manifest)[0].reason).toBe('court_end_conflict');expect(mapShots([{...seed,expectedNear:true}],[row(1)],manifest,[0])[0].reason).toBe('tracking_file_unavailable');expect(mapShots([{...seed,expectedNear:true}],[row(1)],manifest)[0].status).toBe('provisional');});
});

const source=()=>({matchId:'m',players:[0,1,2,3].map(i=>({id:`id${i}`,name:`Player ${i}`})),originalDocument:{setup:{names:['A','B','C','D'],firstServer:0,otherServer:2,rule:'star-point',near:'a'},rallies:[{id:'r',start:{time:1},end:{time:4},point:{player:0,outcome:'winner',shot:'volley'},touches:[{player:2,snapshot:{time:2}},{player:0,snapshot:{time:3}}]}]}});
const input=()=>({source:source(),manifest:{...manifest,players:[0,1,2,3].map(i=>({key:`p${i}`,id:`id${i}`,name:`Player ${i}`,team:Math.floor(i/2)}))},annotations:[] as any[],jobId:'job',videoId:'video',alignment:{version:1 as const,offsetSeconds:1,method:'saved'}});
describe('shared Quick filters',()=>{
 it('uses the same rally scope and selects only the chosen player winner',()=>{const i=input(),events=shotSeeds(i);expect(filterMappedShots(events,[{id:'r'}],i.source.players,'0',['winner'],[])).toEqual([events[1]]);expect(filterMappedShots(events,[],i.source.players,'0',['winner'],[])).toEqual([]);expect(filterMappedShots(events,[{id:'r'}],i.source.players,'2',['winner'],[])).toEqual([]);});
 it('restores all contacts when filters are cleared and respects ending-shot selection',()=>{const i=input(),events=shotSeeds(i);expect(filterMappedShots(events,[{id:'r'}],i.source.players,'all',[],[])).toEqual(events);expect(filterMappedShots(events,[{id:'r'}],i.source.players,'all',[],['volley'])).toEqual([events[1]]);});
 it('distinguishes the forced-error creator from the player committing it',()=>{const i=input();i.source.originalDocument.rallies[0].point.outcome='forced';const events=shotSeeds(i);expect(filterMappedShots(events,[{id:'r',forcedBy:2}],i.source.players,'2',['created'],[])).toEqual([events[0]]);expect(filterMappedShots(events,[{id:'r',forcedBy:2}],i.source.players,'0',['forced'],[])).toEqual([events[1]]);});
});
describe('recorded shot seeds',()=>{
 it('maps every recorded touch and flags only the winner contact',()=>{const events=shotSeeds(input());expect(events).toHaveLength(2);expect(events.map(e=>e.outcome)).toEqual(['rally','winner']);expect(events.map(e=>e.time)).toEqual([1,2]);expect(events.map(e=>e.touchIndex)).toEqual([0,1]);expect(events.map(e=>e.shotType)).toEqual(['unknown','volley']);expect(events.map(e=>e.expectedNear)).toEqual([false,true]);expect(new Set(events.map(e=>e.candidateId)).size).toBe(2);});
 it('keeps UE and FE distinct without labelling earlier contacts as errors',()=>{for(const outcome of ['unforced','forced']){const i=input();i.source.originalDocument.rallies[0].point.outcome=outcome;expect(shotSeeds(i).map(e=>e.outcome)).toEqual(['rally',outcome]);}});
 it('retains a missing final contact as excluded without moving the outcome to another player',()=>{const i=input();i.source.originalDocument.rallies[0].touches.pop();const events=shotSeeds(i);expect(events.map(e=>e.outcome)).toEqual(['rally','winner']);expect(events[1].reason).toBe('final_contact_unavailable');expect(events[1].time).toBeNull();});
 it('uses exact candidate annotations and preserves reviewer rejection',()=>{const i=input();i.annotations=[{id:'one',jobId:'job',videoId:'video',matchId:'m',candidateId:'scout:m:r:touch-0',kind:'Shot contact',playerId:'id2',status:'verified',timingVerified:true,timebase:'source-video-seconds',time:1.6,shot:'Lob'},{id:'two',jobId:'job',videoId:'video',matchId:'m',candidateId:'scout:m:r:touch-1',kind:'Shot contact',playerId:'id0',status:'excluded'}];const events=shotSeeds(i);expect(events[0]).toMatchObject({time:1.6,timing:'verified',shotType:'lob',reason:null});expect(events[1].reason).toBe('contact_rejected');});
 it('does not use operator timestamps without alignment',()=>{const i={...input(),alignment:null};expect(shotSeeds(i).every(e=>e.reason==='alignment_required'&&e.time===null)).toBe(true);});
 it('does not invent serve contacts from point starts',()=>{expect(shotSeeds(input()).some(e=>e.candidateId.endsWith(':start'))).toBe(false);});
 it('excludes an estimate that reverses verified shot order',()=>{const i=input();i.annotations=[{id:'one',jobId:'job',videoId:'video',matchId:'m',candidateId:'scout:m:r:touch-1',kind:'Shot contact',playerId:'id0',status:'verified',timingVerified:true,timebase:'source-video-seconds',time:.9,shot:'Volley'}];const e=shotSeeds(i);expect(e[0].reason).toBe('contact_sequence_conflict');expect(e[1].reason).toBeNull();});
});
