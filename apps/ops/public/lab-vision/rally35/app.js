let externalClock=0;
const query=new URLSearchParams(location.search),job=query.get('job');
const dynamicJob=job&&/^[a-f0-9-]{36}$/.test(job)?job:null;
// Shared reports retain their path-scoped visitor cookie for every tracking request.
const requestedBase=query.get('assets');
const sharedBase=requestedBase&&/^\/(?:s\/[A-Za-z0-9_-]{22}|shared\/report\/[A-Za-z0-9_-]{43})\/data\/assets\/[a-f0-9-]{36}\/$/.test(requestedBase)&&requestedBase.endsWith(`/${dynamicJob}/`)?requestedBase:null;
if(requestedBase&&!sharedBase)throw Error('Invalid shared tracking source');
const assetBase=sharedBase||(dynamicJob?`/api/internal/lab-vision/assets/${dynamicJob}/`:'../match1/');
const fullMatch=query.has('full');
const manifest=fullMatch?await fetch(assetBase+'manifest.json').then(r=>{if(!r.ok)throw Error("Tracking manifest unavailable");return r.json()}):null;
import * as THREE from 'three';
import {OrbitControls} from './vendor/OrbitControls.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
const $=id=>document.getElementById(id),video=$('video'),view=$('view');
const D=fullMatch?{start:0,end:manifest.end,rows:[]}:await fetch('./tracking.json').then(r=>r.json());
const playerMeta=manifest?.players??['DI NENNO','AUGSBURGER','GOÑI','LEBRÓN'].map((n,i)=>({key:n,name:n,team:Math.floor(i/2)}));
const names=playerMeta.map(p=>p.key),displayNames=Object.fromEntries(playerMeta.map(p=>[p.key,p.name])),colors=Object.fromEntries(playerMeta.map((p,i)=>[p.key,['#ff9b45','#ff6b00','#a7db0c','#c6f70e'][i]]));
const whiteTeam=n=>playerMeta.find(p=>p.key===n)?.team===0;
const courtBackdrop=new URLSearchParams(location.search).has('docked')?'#101917':'#101923';
const scene=new THREE.Scene();scene.background=new THREE.Color(courtBackdrop);scene.fog=new THREE.Fog(courtBackdrop,40,85);const camera=new THREE.PerspectiveCamera(44,1,.05,150);const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setClearColor(courtBackdrop);view.appendChild(renderer.domElement);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.maxDistance=48;controls.minDistance=.3;controls.maxPolarAngle=Math.PI*.49;
scene.add(new THREE.HemisphereLight(0xffffff,0x53687b,1.8));const light=new THREE.DirectionalLight(0xfff5e7,2.4);light.position.set(2,22,-6);light.castShadow=true;light.shadow.mapSize.set(2048,2048);Object.assign(light.shadow.camera,{left:-25,right:25,top:25,bottom:-25,near:.5,far:70});light.shadow.normalBias=.025;light.target.position.set(5,0,-10);scene.add(light.target);scene.add(light);
const fill=new THREE.DirectionalLight(0xcbe5ff,1.4);fill.position.set(13,14,-22);fill.target.position.set(5,0,-10);scene.add(fill,fill.target);const rim=new THREE.DirectionalLight(0xffffff,.65);rim.position.set(-5,10,-12);scene.add(rim);
const floor=new THREE.Mesh(new THREE.PlaneGeometry(70,70),new THREE.MeshStandardMaterial({color:'#28313c',roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.set(5,-.1,-10);
const loader=new GLTFLoader(),glass=[];let selected='',courtReady=false,courtAsset=null;
var alignedView=false;
let cameraTween=null;
function glide(position,target,animate=true){const end=new THREE.Vector3(...position),aim=new THREE.Vector3(...target);if(!animate||matchMedia('(prefers-reduced-motion: reduce)').matches){camera.position.copy(end);controls.target.copy(aim);cameraTween=null;controls.update();return}cameraTween={start:performance.now(),from:camera.position.clone(),aimFrom:controls.target.clone(),end,aim};}
controls.addEventListener('start',()=>{cameraTween=null;selected='';parent.postMessage({type:'lab-vision-camera-manual'},location.origin)});
function preset(mode,animate=true){alignedView=false;camera.fov=44;camera.updateProjectionMatrix();selected='';$('player').value='';const poses={overview:[5,21,5],top:[5,29,-9.99],near:[5,10,15],far:[5,10,-35]};glide(poses[mode],[5,.5,-10],animate)};preset('overview',false);
loader.load('./arena-v2.glb',g=>{g.scene.traverse(o=>{if(o.isMesh){const name=o.name.replaceAll("_"," ");if(/glass panel/i.test(name)){o.material=new THREE.MeshPhysicalMaterial({color:'#a9c9e0',transparent:true,opacity:.13,roughness:.2,depthWrite:false,side:THREE.DoubleSide});glass.push(o)}if(/Court line|Sideline|Service centre|White net headband/i.test(name))o.material=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.8});o.receiveShadow=true;if(/post|frame|protector|Arena.*barrier/i.test(name))o.castShadow=true;}});scene.add(g.scene);courtAsset=g.scene;courtReady=true;$('status').textContent='Blender arena loaded · video and tracking linked'},undefined,e=>{$('status').textContent='Court could not load: '+e.message;$('status').className='error'});
function label(text,color='#c6f70e'){
 const c=document.createElement('canvas');c.width=768;c.height=144;const ctx=c.getContext('2d');
 ctx.fillStyle='rgba(9,20,28,.96)';ctx.beginPath();ctx.roundRect(4,4,760,136,24);ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=5;ctx.stroke();
 ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(21,30,9,84,4);ctx.fill();
 ctx.fillStyle='#ffffff';ctx.font='700 60px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,392,74);
 const tex=new THREE.CanvasTexture(c);tex.anisotropy=renderer.capabilities.getMaxAnisotropy();tex.colorSpace=THREE.SRGBColorSpace;
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,depthWrite:false,toneMapped:false}));sprite.scale.set(2.05,.384,1);sprite.renderOrder=20;return sprite;
}
const actors={};
for(const n of names){let group=new THREE.Group();scene.add(group);let ring=new THREE.Mesh(new THREE.RingGeometry(.35,.45,48),new THREE.MeshBasicMaterial({color:colors[n],side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.04;group.add(ring);let marker=new THREE.Mesh(new THREE.CapsuleGeometry(.19,1.05,6,10),new THREE.MeshStandardMaterial({color:colors[n]}));marker.position.y=.85;group.add(marker);let tag=label(displayNames[n],colors[n]);tag.position.y=2.25;group.add(tag);actors[n]={group,ring,tag,marker};loader.load(whiteTeam(n)?'./player-white.glb':'./player-navy.glb',g=>{const model=g.scene;model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());const s=1.78/size.y;model.scale.setScalar(s);model.position.set(-center.x*s,-box.min.y*s,-center.z*s);const facing=new THREE.Group();facing.add(model);group.add(facing);actors[n].facing=facing;marker.visible=false},undefined,()=>{});$('player').add(new Option(displayNames[n]+' · estimated eye level',n));$('cards').insertAdjacentHTML('beforeend',`<div class="card" style="--c:${colors[n]}"><b></b><strong id="net-${n}">—</strong><small>Distance from net</small><small id="pair-${n}">Partner spacing: —</small><small id="quality-${n}"></small></div>`);$('cards').lastElementChild.querySelector('b').textContent=displayNames[n]}
// Detected 2D joints, placed vertically at tracked ground positions. No invented joint depth.
const POSES=fullMatch?{frames:[],inverseHomography:manifest.inverseHomography}:await fetch('./poses.json').then(r=>r.json());
const EDGES=[[5,6],[5,7],[7,9],[6,8],[8,10],[5,11],[6,12],[11,12],[11,13],[13,15],[12,14],[14,16],[0,5],[0,6]];
const poseCanvas=document.createElement('canvas');poseCanvas.id='poseOverlay';video.parentElement.appendChild(poseCanvas);
const poseContext=poseCanvas.getContext('2d'),up=new THREE.Vector3(0,1,0);
for(const n of names){const skeleton=new THREE.Group();actors[n].group.add(skeleton);const material=new THREE.MeshStandardMaterial({color:colors[n],emissive:colors[n],emissiveIntensity:.45,roughness:.5});
 const joints=Array.from({length:17},()=>{const o=new THREE.Mesh(new THREE.SphereGeometry(.045,10,8),material);skeleton.add(o);return o});
 const bones=EDGES.map(()=>{const o=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,1,8),material);skeleton.add(o);return o});const head=new THREE.Mesh(new THREE.SphereGeometry(.115,20,16),material);skeleton.add(head);const neck=new THREE.Mesh(new THREE.CylinderGeometry(.026,.026,1,8),material);skeleton.add(neck);actors[n].skeleton={group:skeleton,joints,bones,head,neck};}
function poseFrame(t){if(!POSES.frames.length)return {};let lo=0,hi=POSES.frames.length-1;while(lo<hi){let m=Math.ceil((lo+hi)/2);if(POSES.frames[m].t<=t)lo=m;else hi=m-1}const f=POSES.frames[lo];return Math.abs(f.t-t)<.075?f.players:{}}
function projectGround(x,y){const H=POSES.inverseHomography,q=H.map(r=>r[0]*x+r[1]*y+r[2]);return [q[0]/q[2],q[1]/q[2]]}
function updatePoses(t,current){const poses=poseFrame(t),skeletonMode=$('representation').value==='skeleton';
 const w=video.parentElement.clientWidth,h=video.parentElement.clientHeight,dpr=Math.min(devicePixelRatio,2);if(poseCanvas.width!==Math.round(w*dpr)||poseCanvas.height!==Math.round(h*dpr)){poseCanvas.width=Math.round(w*dpr);poseCanvas.height=Math.round(h*dpr)}
 poseContext.setTransform(dpr,0,0,dpr,0,0);poseContext.clearRect(0,0,w,h);const [sourceW,sourceH]=manifest?.sourceDimensions??[1920,1080],scale=Math.min(w/sourceW,h/sourceH),ox=(w-sourceW*scale)/2,oy=(h-sourceH*scale)/2;let count=0;
 for(const n of names){const a=actors[n],sk=a.skeleton,p=current[n],kp=poses[n];if(a.facing)a.facing.visible=!skeletonMode;a.marker.visible=skeletonMode?!kp:!a.facing;sk.group.visible=skeletonMode&&!!kp&&!!p;
 if(!kp||!p)continue;count++;
 const ankles=[15,16].filter(i=>kp[i][2]>=.4);const anchor=ankles.length?ankles.reduce((r,i)=>[r[0]+kp[i][0]/ankles.length,r[1]+kp[i][1]/ankles.length],[0,0]):projectGround(...p.xy);
 const base=projectGround(...p.xy),right=projectGround(p.xy[0]+1,p.xy[1]),ppm=Math.max(25,Math.hypot(right[0]-base[0],right[1]-base[1]));
 kp.forEach((q,i)=>{const o=sk.joints[i];o.visible=q[2]>=.4;o.position.set((q[0]-anchor[0])/ppm,Math.max(.04,(anchor[1]-q[1])/ppm),0)});
 // Head is centred on confident face landmarks; fall back to a clearly illustrative shoulder-based estimate.
 const face=[0,1,2,3,4].filter(i=>kp[i][2]>=.4);const shoulders=sk.joints[5].visible&&sk.joints[6].visible;
 sk.head.visible=face.length>0||shoulders;sk.neck.visible=sk.head.visible&&shoulders;
 if(sk.head.visible){if(face.length){sk.head.position.set(0,0,0);face.forEach(i=>sk.head.position.add(sk.joints[i].position));sk.head.position.multiplyScalar(1/face.length)}else{sk.head.position.copy(sk.joints[5].position).add(sk.joints[6].position).multiplyScalar(.5);sk.head.position.y+=.23}
 sk.head.scale.setScalar(face.length?1:.85);
 if(sk.neck.visible){const shoulder=sk.joints[5].position.clone().add(sk.joints[6].position).multiplyScalar(.5),delta=sk.head.position.clone().sub(shoulder);sk.neck.position.copy(shoulder).add(sk.head.position).multiplyScalar(.5);sk.neck.scale.set(1,delta.length(),1);sk.neck.quaternion.setFromUnitVectors(up,delta.normalize())}
 }
 // Face landmark dots stay on the video; a single head reads clearly in the court view.
 for(let i=0;i<5;i++)sk.joints[i].visible=false;
 EDGES.forEach(([i,j],k)=>{const bone=sk.bones[k],a0=sk.joints[i],b0=sk.joints[j];bone.visible=a0.visible&&b0.visible;if(bone.visible){const delta=new THREE.Vector3().subVectors(b0.position,a0.position);bone.position.copy(a0.position).add(b0.position).multiplyScalar(.5);bone.scale.set(1,delta.length(),1);bone.quaternion.setFromUnitVectors(up,delta.normalize())}});
 if($('videoPose').checked){poseContext.strokeStyle=colors[n];poseContext.fillStyle=colors[n];poseContext.lineWidth=2.4;for(const [i,j] of EDGES)if(kp[i][2]>=.4&&kp[j][2]>=.4){poseContext.beginPath();poseContext.moveTo(ox+kp[i][0]*scale,oy+kp[i][1]*scale);poseContext.lineTo(ox+kp[j][0]*scale,oy+kp[j][1]*scale);poseContext.stroke()}for(const q of kp)if(q[2]>=.4){poseContext.beginPath();poseContext.arc(ox+q[0]*scale,oy+q[1]*scale,2.8,0,Math.PI*2);poseContext.fill()}}
 }
 $('poseStatus').textContent=skeletonMode?`${count}/4 poses · 2D joints on court · depth not reconstructed`:'Generic models · illustrative pose';
}
// Tiled micro-normal and roughness detail prevents a flat painted floor at close range.
const grain=document.createElement('canvas');grain.width=grain.height=512;const gc=grain.getContext('2d'),pixels=gc.createImageData(512,512);let seed=35;function rnd(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
for(let i=0;i<pixels.data.length;i+=4){pixels.data[i]=125+rnd()*6;pixels.data[i+1]=120+rnd()*16;pixels.data[i+2]=254;pixels.data[i+3]=255}gc.putImageData(pixels,0,0);
const turfNormal=new THREE.CanvasTexture(grain);turfNormal.wrapS=turfNormal.wrapT=THREE.RepeatWrapping;turfNormal.repeat.set(20,40);turfNormal.anisotropy=renderer.capabilities.getMaxAnisotropy();
function detailCourt(root){root.traverse(o=>{if(o.isMesh&&/10.x.20.court/i.test(o.name.replaceAll('_',' '))){o.material.normalMap=turfNormal;o.material.normalScale=new THREE.Vector2(.22,.22);if(o.material.map)o.material.map.anisotropy=renderer.capabilities.getMaxAnisotropy();o.material.needsUpdate=true}})}

if(courtAsset)detailCourt(courtAsset);
function positionAt(n,t){if(!D.rows.length)return null;let lo=0,hi=D.rows.length-1;while(lo<hi){let m=Math.ceil((lo+hi)/2);if(D.rows[m].source_s<=t)lo=m;else hi=m-1}const a=D.rows[lo],b=D.rows[Math.min(lo+1,D.rows.length-1)],p=a.players[n],q=b.players[n];if(!p||!a.overlay_visible||a.segment_id==null||Math.abs(t-a.source_s)>.15)return null;let xy=p.court_m.slice();if(q&&b.segment_id===a.segment_id&&b.source_s-a.source_s<.25){let f=Math.max(0,Math.min(1,(t-a.source_s)/(b.source_s-a.source_s||1)));xy=xy.map((v,j)=>v+(q.court_m[j]-v)*f)}return {xy,kind:p.position_source}}
function update(){const t=externalClock;if(fullMatch)ensureChunk(t);const local=Math.max(0,Math.min(D.end-D.start,t-D.start));$('scrub').value=local;$('clock').textContent=local.toFixed(1)+' / '+(D.end-D.start).toFixed(1)+' s';$('play').textContent=video.paused?'Play rally':'Pause video';$('animate3d').textContent=video.paused?'Play in 3D':'Pause 3D';$('frameStatus').textContent=video.paused?'Paused · rotate the 3D court to inspect':'Playing · 3D follows video';if(courtAsset&&!courtAsset.userData.detailed){detailCourt(courtAsset);courtAsset.userData.detailed=true}const current={};for(const n of names){const p=positionAt(n,t);current[n]=p;const a=actors[n];a.group.visible=!!p&&t>=D.start&&t<=D.end;if(!a.group.visible){$('net-'+n).textContent='—';$('pair-'+n).textContent='Partner spacing: —';$('quality-'+n).textContent='No tracked position';continue}let [x,y]=p.xy;a.group.position.set(x,0,y-20);if(a.facing){const white=whiteTeam(n);a.facing.rotation.y=(white?(y<10):(y>=10))?Math.PI:0;}a.ring.material.wireframe=p.kind==='inferred_gap';$('net-'+n).textContent=Math.abs(y-10).toFixed(1)+' m';$('quality-'+n).textContent=p.kind==='inferred_gap'?'Inferred position':'Tracked position';}
for(const [a,b] of [[names[0],names[1]],[names[2],names[3]]])if(current[a]&&current[b]){let dist=Math.hypot(...current[a].xy.map((v,j)=>v-current[b].xy[j])).toFixed(1);$('pair-'+a).textContent=$('pair-'+b).textContent='Partner spacing: '+dist+' m'}
updatePoses(t,current);updateBall(t);if(selected&&current[selected]){actors[selected].group.visible=false}if(cameraTween){const k=Math.min(1,(performance.now()-cameraTween.start)/650),e=k*k*(3-2*k);camera.position.lerpVectors(cameraTween.from,cameraTween.end,e);controls.target.lerpVectors(cameraTween.aimFrom,cameraTween.aim,e);if(k===1)cameraTween=null}controls.update();
const labelsPlaced=[];for(const n of names){const a=actors[n];if(!a.group.visible)continue;a.tag.position.y=2.25;
 const world=a.group.position.clone().add(a.tag.position),distance=camera.position.distanceTo(world),units=2*distance*Math.tan(camera.fov*Math.PI/360)/Math.max(1,view.clientHeight);
 const miniature=view.clientWidth<900;a.tag.scale.set((miniature?44:138)*units,(miniature?9:26)*units,1);
 for(let attempt=0;attempt<4;attempt++){const q=a.group.position.clone().add(a.tag.position).project(camera),sx=(q.x+1)*view.clientWidth/2,sy=(1-q.y)*view.clientHeight/2;
 if(labelsPlaced.some(r=>Math.abs(r.x-sx)<(miniature?47:142)&&Math.abs(r.y-sy)<(miniature?11:30))){a.tag.position.y+=(miniature?12:32)*units}else{labelsPlaced.push({x:sx,y:sy});break}}
}
renderer.render(scene,camera);requestAnimationFrame(update)}
const CAM=await fetch('./camera-fit.json').then(r=>r.json());let BALL=fullMatch?[]:await fetch('./ball.json').then(r=>r.json());
let transitionToken=0;
function broadcastCamera(){selected='';$('player').value='';alignedView=true;camera.position.fromArray(CAM.position);const matrix=new THREE.Matrix4().makeBasis(new THREE.Vector3(...CAM.right),new THREE.Vector3(...CAM.up),new THREE.Vector3(...CAM.back));camera.quaternion.setFromRotationMatrix(matrix);const forward=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);controls.target.copy(camera.position).addScaledVector(forward,30);fitFov();controls.update()}
function fitFov(){if(!alignedView)return;const scale=Math.min(view.clientWidth/1920,view.clientHeight/1080);camera.fov=2*Math.atan(view.clientHeight/(2*CAM.focal*scale))*180/Math.PI;camera.updateProjectionMatrix()}
function releaseComparison(){document.body.classList.remove('compare-mode');document.querySelector('.court-panel').style.clipPath='';$('comparison').hidden=true;controls.enabled=true;}
$('freeExplore').onclick=releaseComparison;
$('compareSlider').oninput=e=>{document.querySelector('.court-panel').style.clipPath=`inset(0 0 0 ${100-Number(e.target.value)}%)`};
$('transition').onchange=()=>{if(in3D)mode3D(true)};
const ballMarker=new THREE.Group(),ballSphere=new THREE.Mesh(new THREE.SphereGeometry(.105,20,12),new THREE.MeshBasicMaterial({color:'#ffe833',toneMapped:false})),ballRing=new THREE.Mesh(new THREE.RingGeometry(.16,.21,32),new THREE.MeshBasicMaterial({color:'#ffe833',side:THREE.DoubleSide,toneMapped:false}));ballSphere.position.y=.11;ballRing.rotation.x=-Math.PI/2;ballRing.position.y=.025;ballMarker.add(ballSphere,ballRing);scene.add(ballMarker);
function ballAt(t){if(!BALL.length)return null;let lo=0,hi=BALL.length-1;while(lo<hi){const m=Math.ceil((lo+hi)/2);if(BALL[m].t<=t)lo=m;else hi=m-1}const r=BALL[lo];return Math.abs(r.t-t)<.05?r:null}
function updateBall(t){const r=ballAt(t),enabled=$('showBall').checked;ballMarker.visible=enabled&&!!r?.court;const inferred=r?.kind==='inferred'||r?.kind==='interpolated';if(ballMarker.visible){ballMarker.position.set(r.court[0],0,r.court[1]-20);ballSphere.material.wireframe=inferred;ballRing.material.color.set(inferred?'#ffb655':'#ffe833')}
 $('ballStatus').textContent=!enabled?'Ball hidden':r?.court?(inferred?'Ball: inferred gap · ground-plane display':'Ball: projected detection · height unknown'):'Ball: court projection unavailable';
 if(enabled&&r?.image){const w=video.parentElement.clientWidth,h=video.parentElement.clientHeight,s=Math.min(w/1920,h/1080),x=(w-1920*s)/2+r.image.x*1.5*s,y=(h-1080*s)/2+r.image.y*1.5*s;poseContext.save();poseContext.strokeStyle=inferred?'#ffb655':'#ffe833';poseContext.lineWidth=2.5;poseContext.setLineDash(inferred?[3,3]:[]);poseContext.beginPath();poseContext.arc(x,y,8,0,Math.PI*2);poseContext.stroke();poseContext.restore()}
}

let in3D=false;
function mode3D(active){if(document.body.classList.contains('pip')){if(active)video.pause();document.body.classList.toggle('pip-expanded',active);$('inspect').textContent=active?'Minimise 3D court':'Expand 3D court';$('pipExpand').textContent=active?'Minimise ↙':'Expand ↗';return;}const token=++transitionToken;in3D=active;releaseComparison();document.body.classList.remove('bridge-intro');
 if(!active){document.body.classList.remove('inspect-3d');$('inspect').textContent='Explore this moment in 3D';$('back').hidden=true;return}
 video.pause();broadcastCamera();const kind=$('transition').value;document.body.classList.remove('inspect-3d');$('back').hidden=false;$('inspect').textContent='3D inspection active';
 if(kind==='compare'){document.body.classList.add('inspect-3d','compare-mode');$('comparison').hidden=false;$('compareSlider').value=50;document.querySelector('.court-panel').style.clipPath='inset(0 0 0 50%)';controls.enabled=false}
 else if(kind==='skeleton'){document.body.classList.add('bridge-intro');$('representation').value='skeleton';$('videoPose').checked=true;setTimeout(()=>{if(token!==transitionToken)return;document.body.classList.add('inspect-3d');document.body.classList.remove('bridge-intro')},650)}
 else requestAnimationFrame(()=>{if(token===transitionToken)document.body.classList.add('inspect-3d')});
}
const chunkCache=new Map(),pendingChunks=new Map();let appliedChunk=-1;
async function fetchChunk(i){if(i<0||i>=manifest.chunks)return null;if(chunkCache.has(i))return chunkCache.get(i);if(pendingChunks.has(i))return pendingChunks.get(i);const promise=fetch(`${assetBase}${String(i).padStart(3,'0')}.json`).then(r=>{if(!r.ok)throw Error('Tracking chunk unavailable');return r.json()}).then(c=>{chunkCache.set(i,c);return c}).finally(()=>pendingChunks.delete(i));pendingChunks.set(i,promise);return promise}
function ensureChunk(t){const i=Math.max(0,Math.min(manifest.chunks-1,Math.floor(t/60)));if(appliedChunk===i)return;appliedChunk=i;D.rows=[];POSES.frames=[];BALL=[];parent.postMessage({type:'lab-vision-loading',loading:true},location.origin);Promise.all([fetchChunk(i-1),fetchChunk(i),fetchChunk(i+1)]).then(cs=>{if(appliedChunk!==i)return;D.rows=cs.filter(Boolean).flatMap(c=>c.rows);POSES.frames=cs.filter(Boolean).flatMap(c=>c.poses);BALL=cs.filter(Boolean).flatMap(c=>c.ball);for(const k of chunkCache.keys())if(Math.abs(k-i)>2)chunkCache.delete(k);parent.postMessage({type:'lab-vision-loading',loading:false},location.origin)}).catch(()=>{if(appliedChunk===i)parent.postMessage({type:'lab-vision-loading',loading:false,error:'Tracking could not load. Seek to another minute to retry.'},location.origin)})}
$('animate3d').onclick=()=>{if(video.currentTime>=D.end-.05)video.currentTime=D.start;video.paused?video.play():video.pause()};$('inspect').onclick=()=>mode3D(document.body.classList.contains('pip')?!document.body.classList.contains('pip-expanded'):true);$('back').onclick=()=>mode3D(false);
$('play').onclick=()=>{mode3D(false);if(video.currentTime<D.start||video.currentTime>=D.end)video.currentTime=D.start;video.paused?video.play():video.pause()};$('reset').onclick=()=>{mode3D(false);video.pause();video.currentTime=D.start;preset('overview')};$('scrub').oninput=e=>{video.pause();video.currentTime=D.start+Number(e.target.value)};video.addEventListener('loadedmetadata',()=>{video.currentTime=D.start});video.addEventListener('timeupdate',()=>{if(video.currentTime>=D.end){video.pause();video.currentTime=D.end-.033}});document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{releaseComparison();preset(b.dataset.view)});$('player').onchange=e=>{video.pause();selected=e.target.value;if(!selected)preset('overview');else{const p=positionAt(selected,externalClock);if(p){const [x,y]=p.xy;alignedView=false;camera.fov=60;camera.updateProjectionMatrix();glide([x,1.65,y-20],[x,1.3,y<10?-2:-18])}}};$('glass').onchange=e=>glass.forEach(o=>o.visible=e.target.checked);new ResizeObserver(()=>{renderer.setSize(Math.max(1,view.clientWidth),Math.max(1,view.clientHeight));camera.aspect=Math.max(1,view.clientWidth)/Math.max(1,view.clientHeight);camera.updateProjectionMatrix();fitFov()}).observe(view);update();

if(document.body.classList.contains('pip')){$('pipExpand').onclick=()=>mode3D(!document.body.classList.contains('pip-expanded'));preset('overview');$('videoPose').checked=false;}

window.addEventListener('message',e=>{if(e.source!==parent||e.origin!==location.origin)return;const m=e.data;if(m?.type==='lab-vision-time'&&Number.isFinite(m.time))externalClock=m.time;if(m?.type==='lab-vision-view'&&['overview','top','near','far'].includes(m.view))preset(m.view);if(m?.type==='lab-vision-player'&&names.includes(m.player)){$('player').value=m.player;$('player').dispatchEvent(new Event('change'))}});parent.postMessage({type:'lab-vision-ready'},location.origin);
