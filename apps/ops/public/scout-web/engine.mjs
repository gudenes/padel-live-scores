import {recordObservations} from './observations.mjs';
import {correctPoint} from './point-corrections.mjs';
import {creditRecoverySmash,recoverySmashAttempt} from './tap-selection.mjs';
import {replaySource,videoPageUrl} from './replay-source.mjs';
import {qualityCheckpoint} from './scouting-quality.mjs';
import {scoutingTime} from './scouting-time.mjs';
import {needsServerConfirmation} from './onboarding-model.mjs';
import {validateVideoState,videoPayload} from './server-model.mjs';
import {manualInput} from './manual-match.mjs';
import {validateStartingScore} from './starting-score.mjs';
import {fresh,startRally,finishRally,replayTarget,pageReference,usable,sameMedia} from './core.mjs';
import {defaults,match,validateSetup,validatePoint,validateSmashType,courtPlayers} from './match.mjs';
export function engine({read,write:persist,discover,capture:captureVideo,seek,uuid,catalog,playback,setRate,canRestartMedia=sameMedia,now=Date.now}){
  // All panels share this queue in the worker, preventing duplicate or lost writes.
  let queue=Promise.resolve();
  return message=>{
    const queuedAt=performance.now(),timing={queueMs:0,readMs:0,videoMs:0,writeMs:0,engineMs:0};
    const measure=async(key,fn)=>{const start=performance.now();try{return await fn();}finally{timing[key]+=performance.now()-start;}};
    const capture=(...args)=>measure('videoMs',()=>captureVideo(...args));
    const write=(...args)=>measure('writeMs',()=>persist(...args));
    const operation=async()=>{
      timing.queueMs=performance.now()-queuedAt;
      const state=(await measure('readMs',read))??fresh();
      state.setup??=defaults();
      const undoable=new Set(['confirm-quality-score','confirm-first-server','confirm-coaches','confirm-set-servers','score-correction','missed-point','complete-onboarding','confirm-other-server','restart-rally','var-review','starting-score','setup','positions','server','ends','prepare','clear-outcome','score','first-fault','double-fault','smash','touch','undo','label','start','end','cancel']);
      const before=undoable.has(message.type)?structuredClone({setup:state.setup,label:state.label,pending:state.pending,rallies:state.rallies,cancelled:state.cancelled}):null;
      const save=async(context={})=>{
        if(before){const changes=(old,next)=>old.flatMap((value,index)=>JSON.stringify(value)!==JSON.stringify(next[index])?[{index,value}]:[]);(state.history??=[]).push({type:message.type,setup:before.setup,label:before.label,pending:before.pending,ralliesLength:before.rallies.length,cancelledLength:before.cancelled.length,rallies:changes(before.rallies,state.rallies),cancelled:changes(before.cancelled,state.cancelled)});state.history=state.history.slice(-50);}
        await write(state,{type:message.type,...context,timing});return {state,...(context.smashFeedback?{smashFeedback:context.smashFeedback}:{})};
      };
      switch(message.type){
        case 'state':return {state};
        case 'edit-point':{const point=structuredClone(state.rallies.find(r=>r.id===message.rallyId)?.point);correctPoint(state,message,now);if(JSON.stringify(point)!==JSON.stringify(state.rallies.find(r=>r.id===message.rallyId)?.point))(state.history??=[]).push({type:'edit-point',rallyId:message.rallyId,point});return save();}
        case 'confirm-quality-score':{if(state.pending)throw Error('Finish this rally before confirming the score.');if(!state.selectedMatch||!match(state).points)throw Error('Record a point before confirming the score.');state.setup.qualityCheckpoint=qualityCheckpoint(match(state));return save();}
        case 'checkpoint':await write(state,{type:'checkpoint'});return {state};
        case 'scouting-clock':{
          if(!state.selectedMatch||message.matchId!==state.selectedMatch.id)return {state};
          if(!['tick','pause','resume','suspend'].includes(message.mode))throw Error('Invalid clock action.');
          const finished=match(state).score.phase==='finished';
          if(finished&&!state.scoutingTime?.lastAt)return {state};
          if(!state.pending&&!state.rallies.length&&!state.scoutingTime)return {state};
          state.scoutingTime=scoutingTime(state.scoutingTime,now(),finished?'suspend':message.mode);return save();
        }
        case 'undo-last':{
          const correction=state.history?.at(-1);
          if(correction?.type==='edit-point'){
            const current=state.rallies.find(r=>r.id===correction.rallyId)?.point;
            correctPoint(state,{rallyId:correction.rallyId,expectedPoint:current,point:correction.point,confirmScoreChange:true},now);
            state.history.pop();return save();
          }
          const last=state.history?.pop();
          if(!last){if(state.pending)throw Error('No recent action to undo. Cancel the open rally first.');const r=state.rallies.findLast(r=>r.point&&!r.undone);if(!r)throw Error('No action to undo.');r.undone=true;r.undoneAt=new Date().toISOString();return save();}
          Object.assign(state,{setup:last.setup,label:last.label,pending:last.pending});
          for(const key of ['rallies','cancelled']){state[key].length=last[key+'Length'];for(const change of last[key])state[key][change.index]=change.value;}
          return save();
        }
        case 'speed':case 'cycle-speed':{
          if(!state.connection||!setRate)throw Error('Connect a video first.');
          if(state.pending)throw Error('Playback speed can only change between rallies.');
          const current=await capture(state.connection);usable(current);
          const rate=message.type==='cycle-speed'?({1:2,2:4,4:1}[current.rate]??1):message.rate;
          if(![1,2,4].includes(rate))throw Error('Choose 1×, 2× or 4×.');
          const updated=await setRate(state.connection,current,rate);
          if(updated.rate!==rate)throw Error('This player could not apply that speed.');
          return {state,sample:updated};
        }
        case 'playback':{
          if(!state.connection||!playback)throw Error('Connect a video first.');
          const current=await capture(state.connection);
          await playback(state.connection,current,!current.paused);return {state};
        }
        case 'overlay-layout':{
          const {corner,x,y}=message;
          if(!['near-left','near-right','far-left','far-right'].includes(corner)||![x,y].every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error('Invalid overlay position.');
          state.overlayLayout={...state.overlayLayout,[corner]:{x,y}};return save();
        }
        case 'clear-catalog':{
          state.catalog={tournaments:[],matchesByTournament:{}};return save();
        }
        case 'leave-match':{
          if(state.pending)throw Error('Finish or cancel the current rally before switching matches.');
          if(state.selectedMatch){
            state.sessions??={};
            state.sessions[state.selectedMatch.id]={setup:state.setup,label:state.label,rallies:state.rallies,cancelled:state.cancelled,selectedMatch:state.selectedMatch,history:state.history??[],scoutingTime:state.scoutingTime?{seconds:state.scoutingTime.seconds,paused:state.scoutingTime.paused}:null};
          }
          Object.assign(state,{setup:defaults(),label:'',rallies:[],cancelled:[],selectedMatch:null,connection:null,pending:null,history:[],scoutingTime:null});return save();
        }
        case 'scouting-matches':{
 const result=await catalog({kind:'scouting-matches',start:message.start,end:message.end,q:message.q});
 const tournaments=new Map((state.catalog?.tournaments??[]).map(t=>[t.id,t]));for(const t of result.tournaments)tournaments.set(t.id,t);
 state.catalog={...state.catalog,tournaments:[...tournaments.values()],matchesByTournament:{...state.catalog?.matchesByTournament}};
 for(const m of result.matches){const old=state.catalog.matchesByTournament[m.tournamentId]??[];state.catalog.matchesByTournament[m.tournamentId]=[...old.filter(v=>v.id!==m.id),m];}
 const active=result.matches.find(m=>m.id===state.selectedMatch?.id);if(active&&JSON.stringify(active.playerIds)===JSON.stringify(state.selectedMatch.playerIds)&&JSON.stringify(active.names)===JSON.stringify(state.selectedMatch.names))state.selectedMatch.players=active.players;
 await save();return {state,matches:result.matches,truncated:result.truncated};
 }
 case 'load-tournaments':{
          if(!catalog)throw Error('Admin catalogue is unavailable.');
          const result=await catalog({kind:'tournaments',year:message.year});
          state.catalog={...state.catalog,tournaments:result.tournaments,loadedAt:result.loadedAt};return save();
        }
        case 'load-matches':{
          if(!state.catalog?.tournaments.some(t=>t.id===message.tournamentId))throw Error('Choose a tournament from the catalogue.');
          const result=await catalog({kind:'matches',tournamentId:message.tournamentId});
          state.catalog.matchesByTournament={...state.catalog.matchesByTournament,[message.tournamentId]:result.matches};
          const active=result.matches.find(m=>m.id===state.selectedMatch?.id);
          if(active&&JSON.stringify(active.playerIds)===JSON.stringify(state.selectedMatch.playerIds)&&JSON.stringify(active.names)===JSON.stringify(state.selectedMatch.names))state.selectedMatch.players=active.players;
          return save();
        }
        case 'coach-suggestions':{
          const ids=(state.selectedMatch?.playerIds??[]).filter(id=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id));
          return ids.length?catalog({kind:'coaches',playerIds:ids}):{coaches:[]};
        }
        case 'confirm-coaches':{
          if(!state.selectedMatch||message.matchId!==state.selectedMatch.id)throw Error('Reopen coaches for the current match.');
          state.setup=validateSetup({...state.setup,coaches:message.coaches});return save();
        }
        case 'search-players':return catalog({kind:'search-players',query:String(message.query??'').slice(0,80)});
        case 'manual-matches':{
          const result=await catalog({kind:'manual-matches'});state.manualMatches=result.matches;return save();
        }
        case 'create-manual':{
          if(state.pending)throw Error('Save or cancel the current rally before creating another match.');
          const input=manualInput(message.input);
          const draft=state.manualDraft;
          state.manualDraft={...input,id:draft&&JSON.stringify(manualInput(draft))===JSON.stringify(input)?draft.id:uuid()};
          // Keep the creation ID on disk before sending: retrying a lost response is safe.
          await write(state,{type:'manual-draft'});
          const result=await catalog({kind:'create-manual',input:state.manualDraft});
          const selected=result.match;if(!selected?.id||selected.kind!=='manual')throw Error('The private match was not confirmed. Retry safely.');
          state.manualMatches=[selected,...(state.manualMatches??[]).filter(m=>m.id!==selected.id)];
          state.sessions??={};
          if(state.selectedMatch)state.sessions[state.selectedMatch.id]={setup:state.setup,label:state.label,rallies:state.rallies,cancelled:state.cancelled,selectedMatch:state.selectedMatch,history:state.history??[],scoutingTime:state.scoutingTime?{seconds:state.scoutingTime.seconds,paused:state.scoutingTime.paused}:null};
          Object.assign(state,{setup:validateSetup({...defaults(),names:selected.names,...(message.wizard?{onboardingComplete:false}:{})}),label:selected.tournamentName,rallies:[],cancelled:[],history:[],scoutingTime:null,selectedMatch:selected,connection:null,pending:null,manualDraft:null});return save();
        }
        case 'resume-session':{
          if(state.pending)throw Error('Save or cancel the current rally before switching matches.');
          if(state.selectedMatch?.id===message.matchId)return {state};
          const saved=state.sessions?.[message.matchId],selected=saved?.selectedMatch??state.manualMatches?.find(m=>m.id===message.matchId);
          if(!selected)throw Error('This saved session is unavailable. Refresh the list.');
          state.sessions??={};
          if(state.selectedMatch)state.sessions[state.selectedMatch.id]={setup:state.setup,label:state.label,rallies:state.rallies,cancelled:state.cancelled,selectedMatch:state.selectedMatch,history:state.history??[],scoutingTime:state.scoutingTime?{seconds:state.scoutingTime.seconds,paused:state.scoutingTime.paused}:null};
          const remote=!saved&&selected.kind==='manual'?(await catalog({kind:'manual-session',matchId:selected.id})).session:null;
          const restored=remote?validateVideoState(remote.document):null;if(restored?.pending){restored.cancelled.push({...restored.pending,cancelledAt:new Date().toISOString()});restored.pending=null;}
          Object.assign(state,{scoutingTime:null},saved??restored??{setup:validateSetup({...defaults(),names:selected.names,...(message.wizard?{onboardingComplete:false}:{})}),label:selected.tournamentName,rallies:[],cancelled:[],history:[],scoutingTime:null});state.selectedMatch=selected;state.connection=null;state.pending=null;return save(remote?{remote:{kind:'manual',payload:remote.document,revision:remote.revision,savedAt:remote.updated_at}}:{});
        }
        case 'select-match':{
          if(state.pending)throw Error('Finish or cancel the current rally before switching matches.');
          const tournament=state.catalog?.tournaments.find(t=>t.id===message.tournamentId);
          const selected=state.catalog?.matchesByTournament?.[message.tournamentId]?.find(m=>m.id===message.matchId);
          if(!tournament||!selected)throw Error('Choose a match from the selected tournament.');
          if(state.selectedMatch?.id===selected.id)return {state};
          const setup=validateSetup({...defaults(),names:selected.names,...(message.wizard?{onboardingComplete:false}:{})});
          state.sessions??={};
          state.sessions[state.selectedMatch?.id??'unassigned']={setup:state.setup,label:state.label,rallies:state.rallies,cancelled:state.cancelled,selectedMatch:state.selectedMatch??null,history:state.history??[],scoutingTime:state.scoutingTime?{seconds:state.scoutingTime.seconds,paused:state.scoutingTime.paused}:null};
          const saved=state.sessions[selected.id];
          Object.assign(state,{scoutingTime:null},saved??{setup,label:`${tournament.name} · ${selected.round??selected.category??'Match'}`,rallies:[],cancelled:[],history:[],scoutingTime:null});
          state.selectedMatch={...selected,tournamentName:tournament.name};state.connection=null;state.pending=null;return save();
        }
        case 'restore-cloud':{
          if(state.pending)throw Error('Finish or cancel the open rally before loading the server copy.');
          if(!state.selectedMatch||state.selectedMatch.id!==message.matchId)throw Error('Select this match first.');
          if(JSON.stringify(videoPayload(state))!==message.expectedHash)throw Error('Local scouting changed while loading. Your local copy is retained; try again.');
          const restored=validateVideoState(message.document);
          if(restored.pending){restored.cancelled.push({...restored.pending,cancelledAt:new Date().toISOString()});restored.pending=null;}
          Object.assign(state,{scoutingTime:null},restored);state.history=[];state.connection=null;return save();
        }
        case 'missed-point':case 'score-correction':{
          if(!state.selectedMatch)throw Error('Select a match first.');
          if(state.pending)throw Error('Finish or cancel the unfinished rally before adjusting the score.');
          if(match(state).score.phase==='finished')throw Error('Undo the last action before correcting a finished match.');
          const adjustment={type:message.type,afterId:state.rallies.at(-1)?.id??null,at:new Date().toISOString()};
          if(message.type==='missed-point'){
            if(needsServerConfirmation(state,match(state)))throw Error('Confirm this game’s server first.');
            if(!['a','b'].includes(message.team))throw Error('Choose a pair.');
            adjustment.team=message.team;
          }else adjustment.score=validateStartingScore(message.score);
          if(Number.isFinite(message.videoTime)&&message.videoTime>=0)adjustment.videoTime=message.videoTime;
          (state.setup.adjustments??=[]).push(adjustment);return save();
        }
        case 'starting-score':{
          if(!state.selectedMatch)throw Error('Select a match first.');
          if(state.pending||state.rallies.some(r=>r.point))throw Error('Set the starting score before recording your first point.');
          state.setup.startingScore=validateStartingScore(message.score);state.setup.adjustments=[];return save();
        }
        case 'complete-onboarding':{
 if(state.pending||state.rallies.some(r=>r.point))throw Error('This session already has recorded points. Resume it instead.');
 if(!state.selectedMatch||!state.connection)throw Error('Choose a match and connect a video first.');
 const setup=validateSetup({...state.setup,...message.setup,names:state.setup.names,onboardingComplete:true});
 if(message.score){setup.startingScore=validateStartingScore(message.score);if(setup.startingScore.server!==setup.firstServer)throw Error('Starting-score server must match the selected first server.');}else delete setup.startingScore;
 setup.adjustments=[];state.setup=setup;return save();
 }
 case 'confirm-first-server':{
 if(!state.setup.firstServerUnknown||state.pending||state.rallies.some(r=>r.point&&!r.undone))throw Error('Choose the first server before scouting starts.');
 const p=message.player;if(!Number.isInteger(p)||p<0||p>3)throw Error('Choose a server.');
 state.setup.firstServer=p;state.setup.otherServer=p<2?2:0;state.setup.firstServerUnknown=false;state.setup.otherServerUnknown=true;
 if(state.setup.startingScore)state.setup.startingScore.server=p;
 return save();
 }
 case 'confirm-set-servers':{
 const required=match(state).setServers;
 if(!required||state.pending)throw Error('Confirm servers between sets, before starting a rally.');
 const {player}=message;
 if(!Number.isInteger(player)||player<0||player>3||(player<2?'a':'b')!==required.team)throw Error('Choose a player from the serving team.');
 (state.setup.adjustments??=[]).push({type:'server',player,afterId:state.rallies.at(-1)?.id??null,at:new Date().toISOString()});
 return save();
 }
 case 'confirm-other-server':{
 if(!state.setup.otherServerUnknown)throw Error('The other server is already confirmed.');
 if(state.pending)throw Error('Finish the current rally first.');
 if(!Number.isInteger(message.player)||message.player<0||message.player>3||Math.floor(message.player/2)===Math.floor(state.setup.firstServer/2))throw Error('Choose a player from the other pair.');
 state.setup.otherServer=message.player;state.setup.otherServerUnknown=false;return save();
 }
        case 'save-video-url':{
          if(!state.selectedMatch)throw Error('Choose a match first.');
          const url=videoPageUrl(message.url);
          if(!url)throw Error('Enter a YouTube or Red Bull TV video link.');
          state.setup.videoPageUrl=url;
          return save();
        }
        case 'setup':{
          if(state.pending||state.rallies.some(r=>r.point))throw Error('Match setup is locked after scouting starts.');
          state.setup=validateSetup({...state.setup,...message.setup});return save();
        }
        case 'positions':{

          if(!['a','b'].includes(message.pair))throw Error('Choose a pair.');
          state.setup.positions??={a:false,b:false};state.setup.positions[message.pair]=!state.setup.positions[message.pair];return save();
        }
        case 'server':case 'ends':{
          if(message.type==='server'&&(state.setup.firstServerUnknown||match(state).setServers))throw Error('Confirm this game’s server first.');
          if(message.type==='server'&&state.setup.otherServerUnknown&&Math.floor(message.player/2)!==Math.floor(state.setup.firstServer/2))throw Error('Confirm the other team’s server using the reminder first.');
          if(state.pending&&message.type==='server')throw Error('Finish or cancel the rally before changing server.');
          if(!state.selectedMatch||match(state).score.phase==='finished')throw Error('Select an unfinished match.');
          if(message.type==='server'&&(!Number.isInteger(message.player)||message.player<0||message.player>3))throw Error('Choose one of the four players.');
          (state.setup.adjustments??=[]).push({type:message.type,player:message.player,afterId:state.rallies.at(-1)?.id??null,at:new Date().toISOString()});return save();
        }
        case 'skip':{
          if(state.pending)throw Error('Finish or cancel the rally before skipping the video.');
          if(![-30,-10,-5,5,10,30,90].includes(message.seconds)||!state.connection)throw Error('Connect a video and choose ±5s, ±10s, ±30s or +90s.');
          const current=await capture(state.connection);
          if(current.seeking)throw Error('Wait for the video to finish seeking.');
          const range=current.seekable.find(([a,b])=>current.time>=a&&current.time<b);
          if(!range)throw Error('The video has no available seek window.');
          await seek(state.connection,current,Math.max(range[0],Math.min(current.time+message.seconds,range[1]-.01)));return {state};
        }
        case 'prepare':{
          if(!state.pending||!state.connection)throw Error('Start a rally first.');
          if(state.pending.finish&&!message.changeOutcome)throw Error('Save or cancel the selected outcome first.');
          const point=validatePoint(message,state.pending,match(state).server);
          const end=state.pending.finish?.end??await capture(state.connection);finishRally(state.pending,end);
          state.pending.finish={end,player:point.player,outcome:point.outcome};return save();
        }
        case 'var-review':{
          if(!state.pending)throw Error('Start a rally before flagging a VAR review.');
          if(typeof message.reviewed!=='boolean')throw Error('Choose whether this point was reviewed.');
          if(message.reviewed)state.pending.varReviewed=true;else delete state.pending.varReviewed;
          return save();
        }
        case 'clear-outcome':{if(state.pending)delete state.pending.finish;return save();}
        case 'score':{
          if(!state.pending?.finish)throw Error('Select the player’s outcome first.');
          const selected=state.pending.finish;
          const pending=structuredClone(state.pending);
          // A finishing-type correction edits the explicitly linked attempt, never adds one.
          if(message.details?.smashAlreadyCounted&&message.details.smashAttemptIndex!==undefined){
            const index=message.details.smashAttemptIndex,attempt=pending.attempts?.[index];
            if(!Number.isInteger(index)||!attempt||attempt.player!==selected.player)throw Error('Choose this player’s recorded smash.');
            if(message.details.smashType!==undefined)attempt.smashType=validateSmashType(message.details.smashType);
          }
          const point=validatePoint({...message.details,player:selected.player,outcome:selected.outcome},pending,match(state).server);
          // Credit the recovered smash first: the same rival's previous-stroke Smash is that one hit.
          let recovered=-1;
          if(point.smashRecovery){
            const given=message.details?.recoverySmashAttemptIndex,count=pending.attempts?.length??0;
            creditRecoverySmash(pending,selected.player,message.details?.recoverySmashPlayer,given);
            recovered=given??((pending.attempts?.length??0)>count?count:recoverySmashAttempt(pending,selected.player));
          }
          if(message.details?.previousSmashNew||message.details?.previousSmashType!==undefined){
            if(point.previousShot!=='smash'||point.previousPlayer===undefined)throw Error('Choose the previous opponent and Smash before adding an attempt.');
            const smashType=message.details.previousSmashType===undefined?undefined:validateSmashType(message.details.previousSmashType);
            const same=recovered>=0&&pending.attempts[recovered]?.player===point.previousPlayer;
            const index=same?recovered:pending.attempts?.findLastIndex(a=>a.player===point.previousPlayer)??-1;
            if((same||!message.details.previousSmashNew)&&index>=0){if(smashType)pending.attempts[index].smashType=smashType;}
            else (pending.attempts??=[]).push({player:point.previousPlayer,snapshot:structuredClone(selected.end),...(smashType?{smashType}:{})});
          }
          const rally=finishRally(pending,selected.end);
          delete rally.finish;
          rally.point=point;
          recordObservations(rally,message.details?.observations,match(state).server);
          state.rallies.push(rally);state.pending=null;return save();
        }
        case 'first-fault':{
          if(!state.pending||!state.connection||state.pending.finish)throw Error('Start a rally before recording a fault.');
          if(state.pending.firstFault)throw Error('First fault already recorded.');
          const snapshot=await capture(state.connection);finishRally(state.pending,snapshot);
          state.pending.firstFault=snapshot;return save();
        }
        case 'double-fault':{
          if(!state.pending||!state.connection||state.pending.finish)throw Error('Start a rally first.');
          const point=validatePoint({player:match(state).server,outcome:'double_fault',opening:message.opening},state.pending,match(state).server);
          state.rallies.push({...finishRally(state.pending,await capture(state.connection)),point});state.pending=null;return save();
        }
        case 'touch':{
          if(!state.pending||!state.connection||state.pending.finish)throw Error('Start a rally before tapping shots.');
          if(!Number.isInteger(message.player)||message.player<0||message.player>3)throw Error('Choose a player.');
          if((state.pending.touches?.length??0)>=500)throw Error('This rally already has 500 shots.');
          const snapshot=await capture(state.connection);finishRally(state.pending,snapshot);
          (state.pending.touches??=[]).push({player:message.player,order:courtPlayers(state),snapshot});return save();
        }
        case 'smash':{
          if(!state.pending||!state.connection||state.pending.finish)throw Error('Start a rally before counting attempts.');
          if(!Number.isInteger(message.player)||message.player<0||message.player>3)throw Error('Choose a player.');
          const snapshot=await capture(state.connection);finishRally(state.pending,snapshot);
          const smashType=message.smashType!==undefined?validateSmashType(message.smashType):undefined;
          if(message.latestTouch){
            const touchIndex=(state.pending.touches?.length??0)-1,touch=state.pending.touches?.[touchIndex];
            if(!touch||touch.player!==message.player)throw Error('Tap this player’s shot first.');
            const existing=(state.pending.attempts??=[]).find(a=>a.touchIndex===touchIndex);
            if(existing){existing.smashType=smashType;return save({smashFeedback:{kind:'updated'}});}
            state.pending.attempts.push({player:message.player,snapshot:touch.snapshot,touchIndex,...(smashType?{smashType}:{})});
          }else (state.pending.attempts??=[]).push({player:message.player,snapshot,...(smashType?{smashType}:{})});
          return save({smashFeedback:{kind:'added'}});
        }
        case 'undo':{
          if(state.pending)throw Error('Cancel the open rally before undoing a point.');
          const last=state.rallies.findLast(r=>r.point&&!r.undone);
          if(!last)throw Error('No scored point to undo.');
          last.undone=true;last.undoneAt=new Date().toISOString();return save();
        }
        case 'label':state.label=String(message.label??'').trim().slice(0,160);return save();
        case 'connect':
        case 'reconnect':{
          if(state.pending)throw Error('Finish or cancel the open rally before connecting another video.');
          if(message.type==='reconnect'&&!state.connection)throw Error('Use Connect video in the side panel first.');
          const found=await discover(message.type==='reconnect'?state.connection.tabId:undefined);
          if(!found.videos.length)throw Error('No accessible video found. Start playback, click the extension icon on that tab and reconnect. A player in a different-site iframe may need site-specific support.');
          state.setup.videoSourceUrl=replaySource(found.url);
          state.setup.videoPageUrl=videoPageUrl(found.url);
          state.connection={tabId:found.tabId,page:pageReference(found.url),candidates:found.videos,selected:found.videos[0]};
          return save();
        }
        case 'select':{
          if(state.pending)throw Error('Finish or cancel the rally before changing players.');
          const c=state.connection?.candidates.find(v=>v.videoId===message.videoId);
          if(!c)throw Error('Connect to the video first.');
          state.connection.selected=c;return save();
        }
        case 'sample':{
          if(!state.connection)return {state,sample:null};
          return {state,sample:await capture(state.connection)};
        }
        case 'start':{
          if(message.mode!==undefined&&!['pro','expert'].includes(message.mode))throw Error('Invalid scouting mode.');
          if(state.pending)throw Error('A rally is already open.');
          if(!state.selectedMatch)throw Error('Select a tournament and match first.');
          if(state.setup.onboardingComplete===false)throw Error('Complete match setup in the side panel before starting a rally.');
          if(needsServerConfirmation(state,match(state)))throw Error('Confirm the servers above before starting this rally.');
          if(match(state).score.phase==='finished')throw Error('The match is finished.');
          if(!state.connection)throw Error('Connect to the video first.');
          if(typeof message.label==='string')state.label=message.label.trim().slice(0,160);
          let current=await capture(state.connection);startRally(current,state.label,'check');
          if(current.rate!==undefined&&current.rate!==1){
            if(!setRate)throw Error('Return the video to 1× before starting a rally.');
            const normal=await setRate(state.connection,current,1);
            if(normal.rate!==1||!sameMedia(current,normal)||normal.seekEpoch!==current.seekEpoch)throw Error('Could not restore normal playback. Reconnect before starting.');
            current=normal;
          }
          state.pending={...startRally(current,state.label,uuid()),...(message.mode?{mode:message.mode}:{})};
          return {...await save(),sample:current};
        }
        case 'restart-rally':{
          if(needsServerConfirmation(state,match(state)))throw Error('Confirm the servers above before starting this rally.');
          if(!state.pending||!state.connection)throw Error('Start a rally and connect its video first.');
          if(state.pending.finish)throw Error('Save or clear the selected outcome before restarting.');
          let sample=await capture(state.connection);usable(sample);
          if(sample.ended||!canRestartMedia(state.pending.start,sample))throw Error('The video changed or ended. Cancel the rally and reconnect.');
          if(sample.rate!==undefined&&sample.rate!==1){
            if(!setRate)throw Error('Return the video to 1× before restarting a rally.');
            const normal=await setRate(state.connection,sample,1);
            if(normal.rate!==1||!sameMedia(sample,normal)||sample.seekEpoch!==normal.seekEpoch)throw Error('Could not restore normal playback. Reconnect before restarting.');sample=normal;
          }
          const next={id:uuid(),label:state.label,start:sample,...(state.pending.mode?{mode:state.pending.mode}:{})};
          state.cancelled.push({...state.pending,cancelledAt:new Date().toISOString()});
          state.pending=next;return save();
        }
        case 'end':{
          if(!state.pending||!state.connection)throw Error('Start a rally first.');
          state.rallies.push(finishRally(state.pending,await capture(state.connection)));
          state.pending=null;return save();
        }
        case 'cancel':{
          if(state.pending)state.cancelled.push({...state.pending,cancelledAt:new Date().toISOString()});
          state.pending=null;return save();
        }
        case 'replay':{
          if(state.pending)throw Error('Finish or cancel the rally before replaying.');
          const rally=state.rallies.find(r=>r.id===message.id);
          if(!rally||!state.connection)throw Error('Connect to the original video session to replay this rally.');
          const current=await capture(state.connection);
          const time=replayTarget(rally,current);
          await seek(state.connection,current,time);return {state};
        }
        default:throw Error('Unknown video companion action.');
      }
    };
    const result=queue.then(operation).then(value=>{
      timing.engineMs=performance.now()-queuedAt;
      return {...value,timing};
    },error=>{timing.engineMs=performance.now()-queuedAt;error.scoutTiming=timing;throw error;});
    queue=result.catch(()=>{});
    return result;
  };
}
