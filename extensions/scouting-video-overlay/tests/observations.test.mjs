import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import {scoutingUI} from '../scout-ui.mjs';
import {scoutingUI as webUI} from '../../../apps/ops/public/scout-web/scout-ui.mjs';
import {fresh} from '../core.mjs';
import {engine} from '../engine.mjs';
import {defaults,match} from '../match.mjs';
import {videoPayload,validateVideoState} from '../server-model.mjs';

const snapshot=time=>({tabId:1,documentId:'doc',videoId:'v',mediaId:'m',time,seekEpoch:0,readyState:4,paused:false,seeking:false,ended:false,at:'2026-10-10T00:00:00Z'});
const fixture=()=>({...fresh(),setup:defaults(),selectedMatch:{id:'match'},connection:{},pending:{id:'one',start:snapshot(10),
 touches:[2,0,3,1].map((player,i)=>({player,order:i<2?[2,3,0,1]:[2,3,1,0],snapshot:snapshot(11+i)})),
 finish:{player:1,outcome:'winner',end:snapshot(15)}}});
async function score(state,details){
 let saved;
 const dispatch=engine({read:async()=>structuredClone(state),write:async s=>{saved=s}});
 await dispatch({type:'score',details});
 return validateVideoState(JSON.parse(JSON.stringify(videoPayload(saved))));
}
for(const [surface,ui,html] of [['extension',scoutingUI,'../panel.html'],['web',webUI,'../../../apps/ops/public/scout-web/panel.html']]){
 test(surface+' records optional sides through both stages and earlier taps without duplicate smash credit',async()=>{
  const dom=new JSDOM(readFileSync(new URL(html,import.meta.url),'utf8'),{url:'https://example.test'});
  globalThis.matchMedia=()=>({matches:false});globalThis.document=dom.window.document;globalThis.Option=dom.window.Option;
  Object.defineProperty(globalThis,'localStorage',{value:dom.window.localStorage,configurable:true});
  dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  dom.window.HTMLDialogElement.prototype.close=function(){this.open=false};
  try{
   dom.window.localStorage.setItem('pn-rally-taps','on');
   const $=id=>dom.window.document?.getElementById(id),actions=[],state=fixture();
   const render=ui({$,act:m=>actions.push(m),getState:()=>state});
   render(state,snapshot(15),false,true);
   const choose=side=>$('contact-sides').querySelector('[value="'+side+'"]').click();
   choose('backhand');choose('backhand');assert.equal($('shot-side').value,'');
   choose('backhand');
   $('shot-options').querySelector('[data-shot=half_volley]').click();
   $('shot-details').open=true;
   const cards=document.querySelectorAll('.contact-card');
   const set=(card,index,value)=>{const s=card.querySelectorAll('select')[index];s.value=value;s.dispatchEvent(new dom.window.Event('change'))};
   set(cards[0],0,'return');set(cards[0],1,'forehand');set(cards[0],3,'lob');
   set(cards[1],0,'smash');set(cards[1],1,'backhand');set(cards[1],4,'x3');
   set(cards[2],6,'switch');
   $('save-point').click();
   assert.equal($('shot-form').dataset.step,'previous');
   choose('forehand');$('shot-options').querySelector('[data-shot=block]').click();$('save-point').click();
   const action=actions.at(-1);assert.equal(action.type,'score');
   const saved=await score(state,action.details);
   const r=saved.rallies[0];
   assert.equal(r.point.side,'backhand');assert.equal(r.point.shot,'half_volley');
   assert.equal(r.observations.previousSide,'forehand');assert.equal(r.observations.changes[0].kind,'switch');
   assert.equal(r.observations.taps[0].returnType,'lob');assert.equal(r.observations.taps[0].side,'forehand');
   assert.equal(r.attempts.length,1);assert.equal(r.attempts[0].touchIndex,1);assert.equal(r.attempts[0].smashType,'x3');
   assert.equal(match(saved).stats[0].smashes,1);
   state.pending.id='another';render(state,snapshot(15),false,true);
   assert.equal($('shot-side').value,'');assert.equal($('previous-side').value,'');
  }finally{await new Promise(resolve=>setTimeout(resolve,10));dom.window.close();delete globalThis.matchMedia;delete globalThis.document;delete globalThis.Option;delete globalThis.localStorage}
 });
}
test('legacy saves stay sparse and invalid detail never changes the score',async()=>{
 const state=fixture(),base={shot:'volley',previousPlayer:3,previousShot:'block'};
 const plain=await score(state,base);
 assert.equal(plain.rallies[0].observations,undefined);
 const rich=await score(state,{...base,observations:{version:1,confidence:'medium',serve:{player:0,t:10.3,side:'backhand'},lets:[10.1],movement:[[11,[1,2,7],null,null,null]]}});
 assert.deepEqual(match(plain).score,match(rich).score);
 assert.deepEqual(match(plain).stats,match(rich).stats);
 for(const bad of [{version:2},{previousSide:'left'},{serve:{player:1}},{lets:[16]},{movement:[[11,[15,2,7],null,null,null]]},{taps:[{index:4,player:2}]},{taps:[{index:0,player:2,side:'wrong'}]},{taps:[{index:0,player:2,shot:'fake'}]}]){
  assert.throws(()=>validateVideoState({...rich,rallies:[{...rich.rallies[0],observations:{version:1,...bad}}]}));
 }
});
test('a linked tap is reused and an ambiguous unlinked smash requires a decision',async()=>{
 const state=fixture(),tap={index:1,player:0,shot:'smash',smashType:'soft'};
 const details={shot:'volley',observations:{version:1,taps:[tap]}};
 state.pending.attempts=[{player:0,snapshot:snapshot(12)}];
 await assert.rejects(score(state,details),/existing smash/);
 tap.reuse=0;
 const r=(await score(state,details)).rallies[0];
 assert.equal(r.attempts.length,1);assert.equal(r.attempts[0].touchIndex,1);
});
