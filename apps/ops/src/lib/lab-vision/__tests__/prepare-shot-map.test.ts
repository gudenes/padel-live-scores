import {it,expect,vi,beforeEach} from 'vitest';
vi.mock('../prepare-review',()=>({savedScout:vi.fn(),anchorAlignment:vi.fn()}));
vi.mock('@/lib/match-video-storage',()=>({videoStorage:vi.fn(()=>{throw Error('Storage unavailable')})}));
import {savedScout,anchorAlignment} from '../prepare-review';
import {videoStorage} from '@/lib/match-video-storage';
import {preparePublishedShotMap,shotMapInput} from '../prepare-shot-map';
const viewer={prefix:'analysis/job/attempt/',manifest:{start:0,end:60,duration:60,partial:false,chunks:1,players:[],coverage:[]}};
beforeEach(()=>vi.clearAllMocks());
it('keeps processing publishable when there is no viewer or scouting',async()=>{
 const db={query:vi.fn(async(_sql:string)=>({rows:[{match_id:'m',match_kind:'manual'}]}))};
 vi.mocked(savedScout).mockResolvedValue(null);
 expect(await preparePublishedShotMap({video_id:'v'},null,db)).toEqual({status:'tracking_unavailable'});
 expect(await preparePublishedShotMap({id:'j',video_id:'v'},viewer,db)).toEqual({status:'scouting_unavailable'});
 expect(savedScout).toHaveBeenCalledWith('m','manual',db);
 expect(db.query.mock.calls.every(([sql])=>sql.startsWith('select'))).toBe(true);
});
it('returns a retryable preparation failure without writing or overwriting tracking',async()=>{
 vi.mocked(savedScout).mockResolvedValue({matchId:'m',players:[],originalDocument:{rallies:[]}});
 const db={query:vi.fn(async(_sql:string)=>({rows:[{match_id:'m',match_kind:'canonical'}]}))};
 expect(await preparePublishedShotMap({id:'j',video_id:'v'},viewer,db)).toEqual({status:'preparation_failed'});
 expect(db.query.mock.calls.every(([sql])=>sql.startsWith('select'))).toBe(true);
});
it('uses current saved scouting and rejects invalidated anchors',async()=>{
 const source={matchId:'m',players:[],originalDocument:{rallies:[]}};
 vi.mocked(savedScout).mockResolvedValue(source);
 vi.mocked(anchorAlignment).mockImplementation(()=>{throw Error('Changed scouting')});
 const db={query:vi.fn(async(_sql:string)=>({rows:[]}))};
 const input=await shotMapInput({id:'j',video_id:'v',setup:{scoutingAnchor:{}},result:{viewer:{...viewer,manifest:{...viewer.manifest,scoutingAlignment:{version:1,offsetSeconds:4,method:'saved'}}}}},'m','canonical',db);
 expect(input?.source).toEqual(source);expect(input?.alignment).toBeNull();
 expect(db.query.mock.calls.some(([sql])=>sql.includes('annotation_projects'))).toBe(false);
});
it('prepares a snapshot from uploaded chunks during completion without any writes',async()=>{
 vi.mocked(savedScout).mockResolvedValue({matchId:'m',players:[0,1,2,3].map(i=>({id:`p${i}`,name:`Player ${i}`})),originalDocument:{setup:{names:['A','B','C','D'],firstServer:0,otherServer:2,rule:'star-point',near:'a'},rallies:[{id:'r',start:{time:0},end:{time:3},point:{player:0,outcome:'forced'},touches:[{player:0,snapshot:{time:1}}]}]}});
 const send=vi.fn(async()=>({ContentLength:500,Body:{transformToString:async()=>JSON.stringify({rows:[{source_s:1,segment_id:1,overlay_visible:true,players:{p0:{court_m:[2,18],position_source:'observed'}}}]})}}));
 vi.mocked(videoStorage).mockReturnValueOnce({client:{send},Bucket:'test'} as any);
 const db={query:vi.fn(async(sql:string)=>({rows:sql.includes('match_video_uploads')?[{match_id:'m',match_kind:'canonical'}]:[]}))};
 const published=await preparePublishedShotMap({id:'j',video_id:'v'},{...viewer,manifest:{...viewer.manifest,players:[{id:'p0',key:'p0',name:'Player 0',team:0}],coverage:[[0,60,1]],scoutingAlignment:{version:1,offsetSeconds:0,method:'saved'}}},db);
 expect(published.status).toBe('ready');
 if(published.status==='ready')expect(published.data.events[0]).toMatchObject({outcome:'forced',time:1,normalizedM:[2,2],status:'provisional'});
 expect(send).toHaveBeenCalledOnce();expect(db.query.mock.calls.every(([sql])=>sql.startsWith('select'))).toBe(true);
});
