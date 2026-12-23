import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {scoutingUI} from '../scout-ui.mjs';
import {fresh} from '../core.mjs';
import {defaults,match,validatePoint} from '../match.mjs';
import {videoPayload,validateVideoState} from '../server-model.mjs';
const snapshot=time=>({tabId:1,documentId:'doc',videoId:'v',mediaId:'m',time,seekEpoch:0,readyState:4,paused:false,seeking:false,ended:false,at:'2026-10-27T00:00:00Z'});
const opening={servePlacement:'wide',bounceX:4.7,bounceY:6.95,serveDepth:'deep',bodyServe:'no',sideGlass:'yes',returnTechnique:'slice',returnDirection:'parallel',returnDepth:'short',returnGlass:'after',returnSide:'backhand',returnType:'low'};
test('optional placement, return and double fault reasons survive the same replay as blank fields',()=>{
 for(const df of [false,true]){
  const fields=df?{firstFaultReason:'wide',secondFaultReason:'net'}:opening;
  const point=df?{player:0,outcome:'double_fault'}:{player:1,outcome:'winner',shot:'volley'};
  const state={...fresh(),setup:defaults(),rallies:[{id:'p',start:snapshot(10),...(df?{firstFault:snapshot(11)}:{}),end:snapshot(13),point}]};
  const old=match(state);
  point.opening=fields;
  const saved=validateVideoState(JSON.parse(JSON.stringify(videoPayload(state))));
  const m=match(saved);
  assert.deepEqual(m.tracking.timeline[0].opening,fields);
  assert.deepEqual(m.score,old.score);assert.deepEqual(m.stats,old.stats);
 }
});
test('rejects invalid combinations without requiring observations',()=>{
 const point={player:0,outcome:'winner',shot:'serve'};
 assert.deepEqual(validatePoint(point,{},0),point);
 for(const opening of [{servePlacement:'body'},{bounceX:0},{bounceX:5.1,bounceY:6},{bounceX:0,bounceY:6,servePlacement:'middle'},{returnSide:'forehand'},{firstFaultReason:'long'},{secondFaultReason:'net'},{sideGlass:false},{unexpected:1}])
  assert.throws(()=>validatePoint({...point,opening},{},0));
 assert.throws(()=>validatePoint({...point,outcome:'double_fault',opening},{firstFault:snapshot(1)},0));
 assert.equal(validatePoint({...point,opening:{bounceX:0,bounceY:1,servePlacement:'t'}},{},0).opening.bounceX,0);
});
test('manual serve fields submit with a finishing shot and clear for the next rally',()=>{
 const dom=new JSDOM(readFileSync(new URL('../panel.html',import.meta.url),'utf8'),{url:'https://example.test'});globalThis.document=dom.window.document;globalThis.Option=dom.window.Option;Object.defineProperty(globalThis,'localStorage',{value:dom.window.localStorage,configurable:true});dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false};
 const $=id=>document.getElementById(id),actions=[];const state={...fresh(),setup:defaults(),selectedMatch:{id:'match'},pending:{id:'p',start:snapshot(10),finish:{player:2,outcome:'winner',end:snapshot(12)}}};
 try{const render=scoutingUI({$,act:m=>actions.push(m),getState:()=>state});render(state,snapshot(12),false,true);
  $('quick-save').checked=false;
  document.querySelector('[data-shot=volley]').click();
  const field=k=>$('shot-form').querySelector('[name="'+k+'"]');
  for(const [key,value] of Object.entries(opening))field(key).value=String(value);
  $('shot-form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  $('skip-winner-previous').click();
  assert.deepEqual(actions.at(-1)?.details?.opening,opening);
  state.pending.id='q';render(state,snapshot(13),false,true);
  for(const key of Object.keys(opening))assert.equal(field(key).value,'');
 }finally{dom.window.close();delete globalThis.document;delete globalThis.Option;delete globalThis.localStorage;}
});
