import {it,expect,vi} from 'vitest';
import {buildShotMap,currentPublishedShotMap,shotMapRevision,type ShotMapInput} from '../shot-map-publication';
import type {TrackRow} from '../../scouting/movement-series';
const input=():ShotMapInput=>({matchId:'m',jobId:'job',videoId:'video',prefix:'analysis/job/attempt/viewer/',annotations:[],alignment:{version:1,offsetSeconds:0,method:'saved'},manifest:{start:0,end:120,duration:120,partial:false,chunks:2,coverage:[[0,120,1]],players:[{id:'p0',key:'p0',name:'A',team:0}]},source:{matchId:'m',players:[0,1,2,3].map(i=>({id:`p${i}`,name:['A','B','C','D'][i]})),originalDocument:{setup:{names:['A','B','C','D'],firstServer:0,otherServer:2,rule:'star-point',near:'a'},rallies:[{id:'r',start:{time:0},end:{time:3},point:{player:0,outcome:'unforced',shot:'volley'},touches:[{player:0,snapshot:{time:1}}]}]}}});
const rows:TrackRow[]=[{source_s:1,segment_id:1,overlay_visible:true,players:{p0:{court_m:[2,18],position_source:'observed'}}}];
it('publishes the same normalized positions and timestamps used by legacy read-through',async()=>{
 const i=input(),reader=vi.fn(async()=>rows),built=await buildShotMap(i,reader);
 expect(reader).toHaveBeenCalledExactlyOnceWith(0);expect(built.complete).toBe(true);
 expect(built.data.events[0]).toMatchObject({outcome:'unforced',time:1,timing:'estimated',normalizedM:[2,2],status:'provisional'});
 expect(currentPublishedShotMap({status:'ready',data:built.data},i)).toEqual((await buildShotMap(i,async()=>rows)).data);
});
it('invalidates snapshots after scouting, annotation, alignment, identity or tracking revision changes',async()=>{
 const i=input(),publication={status:'ready' as const,data:(await buildShotMap(i,async()=>rows)).data};
 const changes=[(v:ShotMapInput)=>v.source.originalDocument.rallies[0].touches[0].snapshot.time++, (v:ShotMapInput)=>v.annotations.push({id:'review'}),(v:ShotMapInput)=>v.alignment!.offsetSeconds++, (v:ShotMapInput)=>v.manifest.players[0].id='other',(v:ShotMapInput)=>v.prefix+='revision/'];
 for(const change of changes){const changed=structuredClone(i);change(changed);expect(currentPublishedShotMap(publication,changed)).toBeNull();}
});
it('keeps fingerprints stable through JSONB object-key reordering',()=>{
 const i=input(),reordered={...i,manifest:Object.fromEntries(Object.entries(i.manifest).reverse())} as ShotMapInput;
 expect(shotMapRevision(reordered)).toBe(shotMapRevision(i));
});
it('does not persist transient tracking download failures as permanent exclusions',async()=>{
 const result=await buildShotMap(input(),async()=>{throw Error('offline')});
 expect(result.complete).toBe(false);expect(result.data.events[0].reason).toBe('tracking_file_unavailable');
 expect((await buildShotMap(input(),async()=>rows)).data.events[0].status).toBe('provisional');
});
it('does not download tracking or invent locations when alignment is missing',async()=>{
 const reader=vi.fn(async()=>rows),result=await buildShotMap({...input(),alignment:null},reader);
 expect(reader).not.toHaveBeenCalled();expect(result.data.events[0].reason).toBe('alignment_required');
});
it('propagates cancellation instead of producing a reusable map',async()=>{
 const controller=new AbortController();controller.abort();
 await expect(buildShotMap(input(),async()=>rows,controller.signal)).rejects.toThrow();
});
