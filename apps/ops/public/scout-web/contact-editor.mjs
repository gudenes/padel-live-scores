import {openingLabels,openingOptions,openingName,validateOpening} from './generated/opening.mjs';
import {match} from './match.mjs';
import {needsServerConfirmation} from './onboarding-model.mjs';


export function contactEditor({$,getState,shots,es=false}){
 const tr=(en,sp)=>es?sp:en;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
 const group=()=>{const n=el('div');n.className='contact-row';return n};
 const button=(label,fn)=>{const b=el('button',label);b.type='button';b.className='ui-btn';b.dataset.size='sm';b.onclick=fn;return b};
 const field=(root,title,input)=>{const label=el('label',title);label.append(input);root.append(label);return input};
 const select=(root,title,options)=>{
  const s=field(root,title,el('select'));
  for(const [key,name] of [['',tr('Not recorded','Sin registrar')],...Object.entries(options)]){
   const o=el('option',name);o.value=key;s.append(o);
  }
  return s;
 };
 const input=(root,title,type='text')=>{
  const n=field(root,title,el('input'));n.type=type;
  if(type==='number'){n.step='any';n.min='0'}else n.maxLength=300;
  return n;
 };
 const levels=es?{high:'Alta',medium:'Media',low:'Baja'}:{high:'High',medium:'Medium',low:'Low'};
 const sides=es?{forehand:'Derecha',backhand:'Revés'}:{forehand:'Forehand',backhand:'Backhand'};
 const types=es?{lob:'Globo',low:'Bajo'}:{lob:'Lob',low:'Low'};
 const detail=$('shot-details'),side=$('shot-side');
 side.closest('label').hidden=true;
 const bar=group();bar.id='contact-sides';bar.setAttribute('role','group');
 const prev=el('input');prev.type='text';prev.hidden=true;prev.id='previous-side';bar.append(prev);
 const label=el('strong');bar.append(label);
 let active=side,identity='',built=0,previousPlayer,unconfirmed;
 function paint(){
  for(const b of bar.querySelectorAll('button')){
   const selected=b.value===active.value;
   b.dataset.variant=selected?'primary':'default';b.setAttribute('aria-pressed',String(selected));
  }
 }
 for(const [key,name] of Object.entries(sides)){
  const b=button(name,()=>{active.value=active.value===key?'':key;paint()});
  b.value=key;bar.append(b);
 }
 $('shot-options').after(bar);
 const extra=el('div');extra.className='contact-fields';detail.prepend(extra);detail.prepend(detail.querySelector('summary'));
 const tip=el('p',tr('Use Expert taps for earlier strokes. Leave uncertain details blank. Times use the rally clock.','Usa los toques de Experto para golpes previos. Deja en blanco lo incierto. Tiempos del reloj del punto.'));
 const finalRow=group();extra.append(tip,finalRow);
 const outcome=select(finalRow,tr('Outcome confidence','Confianza del resultado'),levels);
 const final=select(finalRow,tr('Final stroke confidence','Confianza del golpe final'),levels);
 const reason=input(extra,tr('Evidence for the call','Motivo de la decisión'));
 const assist=input(extra,tr('How the partner set it up','Cómo ayudó la pareja'));
 const net=select(extra,tr('Net cord','Cinta de la red'),es?{lucky:'Favorable',unlucky:'Desfavorable'}:{lucky:'Lucky',unlucky:'Unlucky'});
 const previous=group();extra.append(previous);
 const directShot=select(previous,tr('Previous stroke','Golpe anterior'),shots);
 const prior=select(previous,tr('Previous side','Lado anterior'),sides);
 prior.onchange=()=>{prev.value=prior.value;paint()};
 const priorLevel=select(previous,tr('Previous confidence','Confianza anterior'),levels);
 const priorReturn=select(previous,tr('Return flight','Trayectoria del resto'),types);
 directShot.onchange=()=>{priorReturn.parentNode.hidden=directShot.value!=='return'};
 const returns=group();extra.append(returns);
 const ret=es?null:select(returns,'Return flight',types);
 const failure=es?null:select(returns,'Return error',{net:'Net',long:'Long',wide:'Wide',wall:'Wall',miss:'Miss',unclear:'Unclear'});
 const service=group();extra.append(service);
 const serveSide=select(service,tr('Serve side','Lado del saque'),sides);
 const serveLevel=select(service,tr('Serve confidence','Confianza del saque'),levels);
 const serveTime=input(service,tr('Serve · s','Saque · s'),'number');
 function openingPanel(df){
  const root=el('details'),fields={},lang=es?1:0;
  root.className='contact-fields';
  root.append(el('summary',df?tr('Double fault reasons · optional','Motivos de doble falta · opcional'):tr('Serve & return · optional','Saque y resto · opcional')));
  if(!df)root.append(el('p',tr('Use the first bounce. T, middle and wide are equal thirds from the centre line. Leave uncertain fields blank.','Usa el primer bote. T, centro y abierto son tercios desde la línea central. Deja en blanco lo incierto.')));
  for(const [key,labels] of Object.entries(openingLabels)){
   if(df?!key.endsWith('FaultReason'):key==='secondFaultReason')continue;
   const opts=openingOptions[key];
   const field=opts?select(root,labels[lang],Object.fromEntries(opts.map(v=>[v,openingName(v,es)]))):input(root,labels[lang],'number');
   field.name=key;
   if(!opts)field.max=key==='bounceX'?'5':'6.95';
   fields[key]=field;
  }
  let last;
  function show(p,shot){
   if(last!==p?.id){
    last=p?.id;root.open=false;
    for(const n of Object.values(fields))n.value='';
   }
   if(df){root.hidden=!p?.firstFault||!!p.finish;return}
   fields.firstFaultReason.parentNode.hidden=!p.firstFault;
   for(const [k,n] of Object.entries(fields))if(k.startsWith('return'))
    n.parentNode.hidden=shot==='serve'||shot==='return'&&['returnSide','returnType'].includes(k);
  }
  function values(){
   const opening={};
   for(const [key,n] of Object.entries(fields))if(!n.parentNode.hidden&&n.value!=='')opening[key]=n.type==='number'?Number(n.value):n.value;
   return Object.keys(opening).length?{opening:validateOpening(opening,!!getState().pending?.firstFault,df,false)}:{};
  }
  return {root,show,values};
 }
 const opening=openingPanel(false),faults=openingPanel(true);
 extra.append(opening.root);
 $('double-fault')?.parentNode.after(faults.root);
 faults.root.hidden=true;
 const lets=input(extra,tr('Lets · seconds, comma separated','Lets · segundos, separados por comas'));
 const list=el('div');list.className='contact-fields';extra.append(list);
 let entries=[];
 function addTap(p,t,i,names){
  const card=el('section');card.className='contact-card';
  card.append(el('strong','#'+(i+1)+' · '+names[t.player]+(t.snapshot?.time!=null?' · '+t.snapshot.time.toFixed(2)+' s':'')));
  const row=group();card.append(row);
  const menu=Object.fromEntries(Object.entries(shots).filter(([k])=>k!=='serve'&&(k!=='return'||i===0)));
  const shot=select(row,tr('Stroke','Golpe'),menu),hand=select(row,tr('Side','Lado'),sides);
  const meta=group();card.append(meta);
  const level=select(meta,tr('Confidence','Confianza'),levels);
  const flight=select(meta,tr('Return','Resto'),types);
  const smash=select(meta,tr('Smash type','Tipo de remate'),{power:tr('Power','Potente'),x3:'X3',soft:tr('Soft','Suave')});
  const options={};
  const linked=p.attempts?.find(a=>a.touchIndex===i);
  (p.attempts??[]).forEach((a,j)=>{if(a.player===t.player&&a.touchIndex===undefined)options[j]='#'+(j+1)+(a.snapshot?.time!=null?' · '+a.snapshot.time.toFixed(2)+' s':'')});
  const reuse=select(card,tr('Smash attempt','Intento de remate'),{...options,new:tr('New attempt','Nuevo intento')});
  if(linked){shot.value='smash';shot.disabled=true;smash.value=linked.smashType??''}
  const change=i&&t.order&&p.touches[i-1].order&&String(p.touches[i-1].order)!==String(t.order)?select(card,tr('Position change','Cambio de posición'),
   Math.floor(t.order[0]/2)===Math.floor(p.touches[i-1].order[0]/2)?{switch:tr('Switch','Cambio de lado'),crossing:tr('Crossing','Cruce')}:{ends:tr('Change of ends','Cambio de campo')}):null;
  const sync=()=>{
   flight.parentNode.hidden=shot.value!=='return';
   smash.parentNode.hidden=shot.value!=='smash';
   reuse.parentNode.hidden=shot.value!=='smash'||!!linked||!Object.keys(options).length;
  };
  shot.onchange=sync;sync();list.append(card);
  entries.push({card,row,meta,level,shot,hand,flight,smash,reuse,change});
 }
 const movement=el('details');movement.append(el('summary',tr('Measured movement','Movimiento medido')));
 const samples=el('div');movement.append(samples);
 const add=button(tr('Add measurement','Añadir medición'),()=>{
  const row=group();samples.append(row);
  const who=select(row,tr('Player','Jugador'),getState().setup.names);
  const time=input(row,tr('Time · s','Tiempo · s'),'number');
  const x=input(row,'X · m','number'),y=input(row,'Y · m','number'),speed=input(row,'1 s · km/h','number');
  row.append(button(tr('Remove','Quitar'),()=>row.remove()));row.sample={who,time,x,y,speed};
 });
 movement.append(el('p',tr('Court metres from far left. Use measured one-second displacement only.','Metros desde el fondo izquierdo. Solo desplazamiento medido en un segundo.')),add);
 extra.append(movement);
 function sync({step,shot,forcedBy,previousShot,autoServer,direct}){
  const state=getState(),p=state?.pending;if(!p?.finish)return;
  opening.show(p,shot);
  const taps=p.touches??[],id=p.id+'/'+p.finish.player+'/'+p.finish.outcome;
  if(id!==identity){
   tip.textContent=tr('Leave uncertain details blank. Clock in seconds','Deja en blanco lo incierto. Tiempo en segundos')+' · '+(p.start?.time??0).toFixed(2)+'–'+(p.finish.end?.time??0).toFixed(2);
   identity=id;unconfirmed=needsServerConfirmation(state,match(state));built=0;entries=[];list.replaceChildren();samples.replaceChildren();movement.open=false;
   prev.value=side.value=prior.value='';previousPlayer=undefined;
  }
  if(previousPlayer!==forcedBy){
   if(previousPlayer!==undefined)prev.value=prior.value=priorLevel.value=priorReturn.value=directShot.value='';
   previousPlayer=forcedBy;
  }
  const last=taps.at(-1)?.player===p.finish.player?taps.length-1:-1;
  const before=last>0&&taps[last-1].player===forcedBy?last-1:-1;
  for(;built<taps.length;built++)addTap(p,taps[built],built,state.setup.names);
  entries.forEach(({card,row,meta,change},i)=>{
   const reserved=i===last||i===before;
   card.hidden=reserved&&!change;row.hidden=meta.hidden=reserved;
  });
  active=step==='previous'?prev:side;
  bar.hidden=!['shot','previous'].includes(step);
  label.textContent=step==='previous'?tr('Previous','Anterior'):tr('Final','Final');
  bar.setAttribute('aria-label',label.textContent+tr(' side',' · lado'));paint();
  detail.hidden=bar.hidden;extra.hidden=false;
  prior.value=prev.value;previous.hidden=forcedBy===undefined||autoServer!==undefined;
  prior.parentNode.hidden=step==='previous';
  directShot.parentNode.hidden=!(direct&&step==='shot'&&p.finish.outcome!=='winner');
  priorReturn.parentNode.hidden=(directShot.parentNode.hidden?previousShot:directShot.value)!=='return';
  assist.parentNode.hidden=p.finish.outcome!=='winner'||!$('assist').checked;
  service.hidden=shot==='serve'||unconfirmed;
  returns.hidden=es||shot!=='return';
  if(failure)failure.parentNode.hidden=p.finish.outcome==='winner';
  if(shot!=='return'&&ret)ret.value=failure.value='';
 }
 function read({shot,previousPlayer,priorShot,assisted}){
  const state=getState(),p=state.pending,obs={version:1},details=opening.values();
  for(const [key,n] of Object.entries({confidence:outcome,finalConfidence:final,reason,assistReason:assisted&&assist,previousSide:previousPlayer!==undefined&&prev,previousConfidence:previousPlayer!==undefined&&priorLevel})){
   if(n?.value?.trim())obs[key]=n.value.trim();
  }
  if(net.value)details.netCord=net.value;
  if(priorShot==='return'&&priorReturn.value)obs.previousReturnType=priorReturn.value;
  if(shot==='return'&&ret?.value)details.returnType=ret.value;
  if(shot==='return'&&p.finish.outcome!=='winner'&&failure?.value)details.returnFailure=failure.value;
  if(!service.hidden&&(serveSide.value||serveLevel.value||serveTime.value)){
   obs.serve={player:match(state).server};
   if(serveSide.value)obs.serve.side=serveSide.value;
   if(serveLevel.value)obs.serve.confidence=serveLevel.value;
   if(serveTime.value)obs.serve.t=Number(serveTime.value);
  }
  if(lets.value.trim())obs.lets=lets.value.split(',').map(s=>s.trim()?Number(s):NaN);
  const taps=p.touches??[];
  entries.forEach(({row,level,shot,hand,flight,smash,reuse,change},i)=>{
   const t=taps[i];
   if(change?.value)(obs.changes??=[]).push({t:t.snapshot.time,from:taps[i-1].order,to:t.order,kind:change.value});
   const v={index:i,player:t.player};
   if(!row.hidden){
    if(shot.value)v.shot=shot.value;
    if(hand.value)v.side=hand.value;
    if(level.value)v.confidence=level.value;
    if(v.shot==='return'&&flight.value)v.returnType=flight.value;
    if(v.shot==='smash'&&smash.value)v.smashType=smash.value;
    if(v.shot==='smash'&&reuse.value)v.reuse=reuse.value==='new'?'new':Number(reuse.value);
   }
   if(Object.keys(v).length>2)(obs.taps??=[]).push(v);
  });
  const rows=new Map();
  for(const row of samples.children){
   const {who,time,x,y,speed}=row.sample;
   if(![who,time,x,y,speed].some(n=>n.value))continue;
   if(!who.value||!time.value)throw Error(tr('Choose a player and measurement time.','Indica jugador y tiempo.'));
   const t=Number(time.value),index=Number(who.value)+1;
   if(!rows.has(t))rows.set(t,[t,null,null,null,null]);
   if(rows.get(t)[index])throw Error(tr('Duplicate measurement.','Medición duplicada.'));
   rows.get(t)[index]=[x,y,speed].map(n=>n.value===''?null:Number(n.value));
  }
  if(rows.size)obs.movement=[...rows.values()].sort((a,b)=>a[0]-b[0]);
  if(Object.keys(obs).length>1)details.observations=obs;
  return details;
 }
 return {sync,read,faults,priorShot:()=>directShot.parentNode.hidden?undefined:directShot.value||undefined};
}
