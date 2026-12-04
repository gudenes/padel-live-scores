import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adminVideoBridge,redbullSource} from '../admin-video-bridge.mjs';
const url='https://www.redbull.tv/es_ES/page/rrn:content:live-videos:f5a4e725-eabd-44f7-a22d-3be211e1c65f/kuwait';
const sender={id:'ext',url:'https://admin.padelnachos.com/scouting/x',frameId:0,tab:{id:3},documentId:'admin-doc'};
function fixture(){
 const store={},sample={videoId:'v',mediaId:'m',time:1793303900,seekEpoch:0,readyState:4,visible:true,paused:false,area:100,page:url,seekable:[[1793303800,1793304000]]};let tabUrl=url,calls=[];
 const api={runtime:{id:'ext'},storage:{session:{get:async k=>({[k]:store[k]}),set:async v=>Object.assign(store,v),remove:async keys=>keys.forEach(k=>delete store[k])}},tabs:{get:async id=>({id,url:tabUrl})},scripting:{executeScript:async options=>{const command=options.args[0];calls.push(command);return [{documentId:'video-doc',frameId:0,result:command.kind==='list'?[{...sample}]:{...sample}}]}}};
 return {bridge:adminVideoBridge(api),store,sample,calls,navigate:u=>tabUrl=u};
}
async function connected(f){await f.bridge.designate({id:8,url});return f.bridge.handle({action:'connect',url},sender)}
test('accepts official video pages, strips tracking and rejects lookalikes',()=>{assert.equal(redbullSource(url+'?cid=abc#t'),url);for(const value of ['http://www.redbull.tv/es_ES/page/x','https://www.redbull.tv.evil.test/'+url,'https://evil@www.redbull.tv/es_ES/page/x','https://www.redbull.tv/anything'])assert.equal(redbullSource(value),null)});
test('requires a toolbar gesture on the exact video and an admin top-frame sender',async()=>{const f=fixture();await assert.rejects(f.bridge.handle({action:'connect',url},sender),/toolbar/);await f.bridge.designate({id:8,url});for(const bad of [{...sender,id:'other'},{...sender,frameId:1},{...sender,url:'https://evil.test/'},{...sender,documentId:''}])await assert.rejects(f.bridge.handle({action:'connect',url},bad));const r=await f.bridge.handle({action:'connect',url},sender);assert.equal(r.sample.time,1793303900);assert.ok(r.token)});
test('binds commands to admin document and token; never exposes storage operations',async()=>{const f=fixture(),r=await connected(f);for(const m of [{action:'sample',token:'bad'},{action:'restore-cloud',token:r.token}])await assert.rejects(f.bridge.handle(m,sender));await assert.rejects(f.bridge.handle({action:'sample',token:r.token},{...sender,documentId:'new'}));assert.equal((await f.bridge.handle({action:'sample',token:r.token},sender)).sample.mediaId,'m');assert.ok(Object.keys(f.store).every(k=>k.startsWith('admin')))});
test('rejects tab navigation and source replacement before controlling playback',async()=>{const f=fixture(),r=await connected(f);f.navigate('https://example.com');await assert.rejects(f.bridge.handle({action:'playback',paused:false,token:r.token},sender),/navigated/);f.navigate(url);f.sample.mediaId='replacement';await assert.rejects(f.bridge.handle({action:'seek',time:12,token:r.token},sender),/video changed/);assert.equal(f.calls.filter(c=>c.kind==='seek'||c.kind==='playback').length,0)});
test('preserves player identity on reconnect and releases tab lease explicitly',async()=>{const f=fixture(),r=await connected(f);await assert.rejects(f.bridge.handle({action:'connect',url},{...sender,tab:{id:4}}),/another admin/);await f.bridge.handle({action:'disconnect',token:r.token},sender);await assert.rejects(f.bridge.handle({action:'sample',token:r.token},sender),/disconnected/);const r2=await f.bridge.handle({action:'connect',url},sender);assert.equal(r2.sample.videoId,r.sample.videoId);assert.notEqual(r2.token,r.token)});
test('supports Labs admin while rejecting lookalike domains',async()=>{
 const f=fixture();await f.bridge.designate({id:8,url});
 const labs={...sender,url:'https://admin.padellabs.tech/scouting/x'};
 await assert.rejects(f.bridge.handle({action:'connect',url},{...labs,url:'https://admin.padellabs.tech.evil.test/scouting/x'}));
 const r=await f.bridge.handle({action:'connect',url},labs);assert.ok(r.token);
 assert.equal((await f.bridge.handle({action:'sample',token:r.token},labs)).sample.mediaId,'m');
});
