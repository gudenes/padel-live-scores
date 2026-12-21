import {videoPayload,validateVideoState,videoSummary} from './server-model.mjs';
const hash=payload=>JSON.stringify(validateVideoState(payload));
export function cloudSync({read,write,request,uuid,backup}){
 let queue=Promise.resolve(),flushing=null;
 const uploading=new Set();
 const mutate=fn=>{const next=queue.then(async()=>{const store=await read()??{entries:{}};store.entries??={};const result=await fn(store);await write(store);return result;});queue=next.catch(()=>{});return next;};
 const track=state=>mutate(store=>{
  const id=state.selectedMatch?.id;if(!id)return;
  const payload=videoPayload(state),value=hash(payload),old=store.entries[id];
  if(old?.hash===value)return;
  store.entries[id]={...old,kind:state.selectedMatch.kind==='manual'?'manual':'official',payload,hash:value,writeId:uuid(),revision:old?.revision??null,status:old?.status==='conflict'?'conflict':'pending',error:old?.status==='conflict'?old.error:''};
 });
 function flush(){
  if(flushing)return flushing;
  flushing=drain().finally(()=>{flushing=null;});return flushing;
 }
 async function drain(){
   const ids=await mutate(store=>Object.keys(store.entries));
   for(const id of ids){
    let entry=await mutate(store=>structuredClone(store.entries[id]));
    if(!entry||!['pending','error'].includes(entry.status))continue;
    try{
     if(entry.revision===null){
      const result=await request({matchId:id,method:'GET',...(entry?.kind==='manual'?{kind:'manual'}:{})});
      if(!result.ok)throw Object.assign(Error(result.error),{status:result.status});
      const remote=result.session;
      if(remote){
       const same=hash(remote.document)===entry.hash;
       await mutate(store=>{const current=store.entries[id];current.revision=remote.revision;if(same){current.status=current.hash===entry.hash?'saved':'pending';current.savedAt=remote.updated_at;current.ackHash=entry.hash;current.error='';}else{current.status='conflict';current.error='Local and server copies differ. Review both copies to choose which to keep. Your local work is safe.';}});
       continue;
      }
      await mutate(store=>{store.entries[id].revision=0;});entry.revision=0;
     }
     const sending=entry.flight??{revision:entry.revision,writeId:entry.writeId,payload:entry.payload,hash:entry.hash};
     await mutate(store=>{store.entries[id].flight=sending;});
     uploading.add(id);
     const result=await request({matchId:id,method:'POST',...(entry.kind==='manual'?{kind:'manual'}:{}),revision:sending.revision,writeId:sending.writeId,document:sending.payload});
     if(!result.ok)throw Object.assign(Error(result.error),{status:result.status});
     await mutate(store=>{const current=store.entries[id];current.revision=result.revision;current.ackHash=sending.hash;current.savedAt=result.savedAt;current.error='';delete current.flight;current.status=current.hash===sending.hash?'saved':'pending';});
    }catch(error){await mutate(store=>{const current=store.entries[id];if([400,413].includes(error.status)&&current.flight){const rejected=current.flight;current.rejectedFlights=[...(current.rejectedFlights??[]),{...rejected,error:error.message}].slice(-5);delete current.flight;current.writeId=uuid();current.status=current.hash!==rejected.hash?'pending':'error';}else current.status=error.status===409?'conflict':'error';current.error=error.message||'Server unavailable. Your local copy is retained.';});}finally{uploading.delete(id);}
   }
  await queue;const remaining=(await read())?.entries??{};if(Object.values(remaining).some(e=>e.status==='pending'))await drain();
 }
 async function load(id){
  await queue;const entry=(await read())?.entries?.[id];
  const result=await request({matchId:id,method:'GET',...(entry?.kind==='manual'?{kind:'manual'}:{})});
  if(!result.ok)throw Error(result.error);
  if(!result.session)throw Error('No server copy is saved for this match yet.');
  return {payload:validateVideoState(result.session.document),revision:result.session.revision,savedAt:result.session.updated_at};
 }
 const acknowledge=(id,remote)=>mutate(store=>{const payload=validateVideoState(remote.payload);store.entries[id]={kind:remote.kind??store.entries[id]?.kind??'official',payload,hash:hash(payload),ackHash:hash(payload),revision:remote.revision,writeId:uuid(),status:'saved',savedAt:remote.savedAt,error:''};});
 // Explicit retries re-read conflicts; never overwrite a different remote document.
 async function retry(id){
  if(flushing)await flushing;
  await mutate(store=>{const entry=store.entries[id];if(entry?.status==='conflict'){
   entry.revision=null;entry.status='pending';delete entry.flight;
  }});
  await flush();
 }
 async function review(id){
  if(flushing)await flushing;
  await queue;const entry=(await read())?.entries?.[id];
  if(!entry)throw Error('No local copy is available.');
  const remote=await load(id),token=uuid();
  await mutate(store=>{
   const current=store.entries[id];if(current.hash!==entry.hash)throw Error('Local scouting changed. Review the copies again.');
   current.review={token,localHash:entry.hash,remoteHash:hash(remote.payload),revision:remote.revision};
  });
  const describe=payload=>{const m=videoSummary(payload);return {points:m.points,sets:m.score.sets,finished:m.score.phase==='finished'};};
  return {token,matchId:id,local:describe(entry.payload),remote:{...describe(remote.payload),savedAt:remote.savedAt}};
 }
 async function checkedReview(id,token){
  await queue;const entry=(await read())?.entries?.[id],review=entry?.review;
  if(!review||review.token!==token||entry.hash!==review.localHash)throw Error('Local scouting changed. Review the copies again.');
  const remote=await load(id);
  if(remote.revision!==review.revision||hash(remote.payload)!==review.remoteHash)throw Error('The server copy changed. Review the copies again.');
  // Both copies must be durable before either one can be replaced.
  if(!backup)throw Error('Recovery backup storage is unavailable.');
  await backup({id,token,at:new Date().toISOString(),local:entry.payload,remote});
  await queue;const current=(await read())?.entries?.[id];
  if(current?.hash!==review.localHash||current.review?.token!==token)throw Error('Local scouting changed. Review the copies again.');
  return {...remote,localHash:review.localHash};
 }
 async function keepLocal(id,token){
  if(flushing)await flushing;
  const remote=await checkedReview(id,token);
  await mutate(store=>{
   const current=store.entries[id];
   if(current.hash!==remote.localHash||current.review?.token!==token)throw Error('Local scouting changed. Review the copies again.');
   current.revision=remote.revision;current.writeId=uuid();current.status='pending';current.error='';
   delete current.flight;delete current.review;
  });
  await flush();
 }
 const status=async id=>{await queue;const entry=(await read())?.entries?.[id];return entry?{status:uploading.has(id)?'syncing':entry.status,error:entry.error,savedAt:entry.savedAt,revision:entry.revision}:{status:'local',error:''};};
 return {track,flush,retry,review,checkedReview,keepLocal,load,acknowledge,status};
}
// Uses the browser-managed operator session; no password or session cookie is copied.
export async function adminVideoSync(request,connection=null){
 // A string preserves null fields across Chrome’s executeScript argument bridge.
 if(typeof request==='string')request=JSON.parse(request);
 if(!connection&&!['https://admin.padelnachos.com','https://admin.padellabs.tech'].includes(location.origin))return {ok:false,error:'Open admin in Chrome, sign in and load tournaments to enable server saves.'};
 if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(request.matchId??'')||!['GET','POST'].includes(request.method))throw Error('Invalid server sync request.');
 const endpoint=request.kind==='manual'?'/api/internal/manual-video-scouting/':'/api/internal/video-scouting/';
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 try{
  const typed=r=>r?.attempts?.some(a=>a.smashType)||r?.point?.smashType||r?.point?.x4;
  const records=[...(request.document?.rallies??[]),...(request.document?.cancelled??[]),request.document?.pending];
  const required=[...(records.some(r=>r?.observations)?['contact-observations-v1']:[]),...(records.some(r=>r?.mode!==undefined)?['scouting-mode-v1']:[]),...(request.document?.setup?.qualityCheckpoint?['quality-checkpoint-v1']:[]),...((request.document?.setup?.coaches!==undefined||request.document?.setup?.firstServerUnknown!==undefined)?['match-setup-v2']:[]),...(request.document?.setup?.adjustments?.some(a=>['missed-point','score-correction'].includes(a.type))?['score-corrections-v1']:[]),...((request.document?.setup?.otherServerUnknown!==undefined||request.document?.setup?.onboardingComplete!==undefined)?['optional-server-v1']:[]),...(records.some(typed)?['smash-types-v1']:[]),...(records.some(r=>r?.point?.smashType==='soft'||r?.attempts?.some(a=>a.smashType==='soft'||a.touchIndex!==undefined))?['soft-smash-v1']:[]),...(records.some(r=>r?.varReviewed)?['var-review-v1']:[]),...(records.some(r=>r?.touches?.length)?['rally-touches-v1']:[]),...(records.some(r=>r?.point?.forcedBy!==undefined||r?.point?.netTouch)?['point-tags-v2']:[])];
  if(request.method==='POST'&&required.length){
   const check=await fetch((connection?.origin??'')+endpoint+encodeURIComponent(request.matchId),{credentials:connection?'include':'same-origin',cache:'no-store',signal:controller.signal});
   const support=await check.json();
   if(!check.ok)return {ok:false,status:check.status,error:support.error??'Sign in to admin again. Your local copy is retained.'};
   if(!required.every(f=>support.features?.includes(f)))return {ok:false,error:'The server update for scouting setup or recorded point details is pending. Your full local record is retained and will retry after the update.'};
  }
  const response=await fetch((connection?.origin??'')+endpoint+encodeURIComponent(request.matchId),{method:request.method,credentials:connection?'include':'same-origin',cache:'no-store',signal:controller.signal,...(request.method==='POST'?{headers:{'Content-Type':'application/json',...(connection?{'X-Scouting-Authorization':connection.token}:{})},body:JSON.stringify({revision:request.revision,writeId:request.writeId,document:request.document})}:{})});
  let data;try{data=await response.json();}catch{return {ok:false,status:response.status,error:'Server sync is not available yet. Your local copy is retained.'};}
  return {...data,ok:response.ok,status:response.status};
 }catch{return {ok:false,error:'Could not reach the server. Your local copy is retained.'};}finally{clearTimeout(timer);}
}
