import * as T from 'three'
export const clothes=['#26c8a4','#f39b50','#7875e2','#53b4ee','#ed6c87','#d8b456','#14adae','#fc7956','#a18aff','#58c4eb']
export const skin=['#e6a674','#9f6147','#f2bf88','#ad6748','#e6a071','#c38963','#d99568','#e6af7f','#bc7955','#d88c5d']
export const hair=['#382634','#231e2b','#a34932','#281f29','#4c302c','#e4bc73','#382422','#653829','#2e2340','#422636']
export function createOffice(container,select,reportScene=()=>{}){
 const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'})
 const canvas=renderer.domElement
 container.append(canvas)
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-9,9,6,-6,.1,100)
 const pi=Math.PI,midnight='#222e43',metal='#475772',black='#172134',wood='#c78a60'
 const stations=[],materials=new Map(),geos=new Map(),target=new T.Vector3(4,1.65,4.55)
 const group=(parent,x=0,y=0,z=0)=>{const a=new T.Group();a.position.set(x,y,z);parent.add(a);return a}
 const root=group(scene)
 function paint(color){
   if(typeof color!=='string')return color
   if(!materials.has(color))materials.set(color,color[0]==='!'?new T.MeshBasicMaterial({color:color.slice(1)}):new T.MeshStandardMaterial({color,roughness:.8,flatShading:true}))
   return materials.get(color)
 }
 function shape(parent,kind,args,x,y,z,c){
   const key=args.join('/')
   if(!geos.has(kind))geos.set(kind,new Map())
   const shapes=geos.get(kind)
   if(!shapes.has(key))shapes.set(key,new kind(...args))
   const a=new T.Mesh(shapes.get(key),paint(c));a.position.set(x,y,z);parent.add(a);return a
 }
 const box=(g,x,y,z,w,h,d,c)=>shape(g,T.BoxGeometry,[w,h,d],x,y,z,c)
 const cyl=(g,x,y,z,r,h,c,b=r,n=16)=>shape(g,T.CylinderGeometry,[r,b,h,n],x,y,z,c)
 const ball=(g,x,y,z,r,c,sy=1,sz=1)=>{const m=shape(g,T.SphereGeometry,[r,12,10],x,y,z,c);m.scale.set(1,sy,sz);return m}
 function tex(w,h,draw){
   const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
   draw(canvas.getContext('2d'),w,h)
   const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
   return new T.MeshBasicMaterial({map,transparent:true,side:T.DoubleSide,depthWrite:false})
 }
 const panel=(g,x,y,z,w,h,m)=>shape(g,T.PlaneGeometry,[w,h],x,y,z,m)
 const shade=tex(128,128,c=>{const grad=c.createRadialGradient(64,64,3,64,64,64);grad.addColorStop(0,'#06131ed9');grad.addColorStop(.58,'#09111d6b');grad.addColorStop(1,'#0b112000');c.fillStyle=grad;c.fillRect(0,0,128,128)})
 function shadow(g,x,y,z,w,d){panel(g,x,y,z,w,d,shade).rotation.x=-pi/2}
 const light=(color,n,x,y,z)=>{const l=new T.DirectionalLight(color,n);l.position.set(x,y,z);scene.add(l)}
 scene.add(new T.HemisphereLight('#fff8eb','#9daedb',1.68))
 light('#ffebd4',2.07,5,11,6);light('#92c7ff',1.15,-7,4,-5)
 const lamp=(g,x,y,z,col,p,d)=>{const l=new T.PointLight(col,p,d,1.5);l.position.set(x,y,z);g.add(l)}
 const court=tex(640,350,(c,w,h)=>{
   c.fillStyle='#0c192d';c.fillRect(0,0,w,h)
   c.fillStyle='#184782';c.fillRect(14,32,454,286)
   c.fillStyle='#147db3';c.fillRect(37,54,407,244)
   c.strokeStyle='#c0faff';c.lineWidth=4;c.strokeRect(37,54,407,244);c.strokeRect(99,54,283,244)
   c.fillRect(0,0,0,0);c.fillStyle='#dafffc';c.fillRect(88,174,303,4);c.fillRect(237,35,7,278)
   for(let i=0;i<4;i++){c.beginPath();c.arc([77,157,301,378][i],[124,243,92,198][i],12,0,pi*2);c.fillStyle=i<2?'#f9c043':'#f1ffff';c.fill()}
   for(let i=0;i<9;i++){c.fillStyle=i%3?'#455b7a':'#63ffcf';c.fillRect(490,40+i*31,65+Math.cos(i)*31,10)}
   c.fillStyle='#62ffd3';c.fillRect(14,328,241,10)
 })
 // Share the official transparent wordmark across all signs, at its native aspect ratio.
 const wordmark=new T.TextureLoader().load('/brand/padellabs-white.png',()=>{dirty=true})
 wordmark.colorSpace=T.SRGBColorSpace;wordmark.anisotropy=4
 const wallLogo=new T.MeshBasicMaterial({map:wordmark,transparent:true,side:T.DoubleSide,depthWrite:false})
 const brandPanel=(g,x,y,z,width)=>panel(g,x,y,z,width,width*124/466,wallLogo)
 const skyline=tex(1024,420,(c,w,h)=>{
   const sky=c.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#415c9e');sky.addColorStop(.56,'#ec9d91');sky.addColorStop(1,'#ffd692')
   c.fillStyle=sky;c.fillRect(0,0,w,h);c.fillStyle='#ffddac';c.beginPath();c.arc(326,140,51,0,2*pi);c.fill()
   for(let layer=0;layer<3;layer++)for(let i=0;i<20;i++){
     let x=i*56-10*layer,y=124+Math.cos(i*13.9+layer*4)*78+layer*87
     c.fillStyle=['#7a7190','#4a517b','#283654'][layer];c.fillRect(x,y,54,h-y)
     for(let k=0;k<4;k++)for(let j=0;j<20;j++)if(Math.sin(i*12+k*4.4+j*9)>0){c.fillStyle=(j+k)%3?'#ffd194':'#bde6ff';c.fillRect(x+6+k*12,y+9+j*16,6,6)}
   }
 })
 shadow(root,3.5,-.55,.1,32,21)
 box(root,3.5,-.31,0,21.4,.4,13.16,black)
 box(root,3.5,-.115,0,21.39,.047,13.14,'!#5a91b5')
 box(root,3.5,-.066,0,21.4,.08,13.14,metal)
 for(let i=0;i<32;i++){
   const z=-6.2+.4*i
   const x=-5+(i%3)*1.15
   for(const [a,b] of [[-7,x],[x,x+5],[x+5,x+10],[x+10,9],[9,14]])box(root,(a+b)/2,-.028,z,b-a-.01,.055,.393,['#a37157','#aa795e','#b17f61','#b88262','#aa7859'][(i*7+Math.round(b*3)+30)%5])
 }
 for(let x=0;x<8;x++)for(let z=0;z<8;z++)box(root,8.36+.75*x,.004,-6+.8*z,.735,.02,.784,['#bead94','#d5c7aa'][(x+z)%2])
 box(root,3.5,2,-6.48,21.4,4,.2,'#30445b');for(const [z,d] of [[-6.22,.68],[1.75,9.62]])box(root,-7.07,2,z,.2,4,d,'#354962')
 box(root,-7.04,4,0,.33,.15,13.16,metal);box(root,3.5,4,-6.44,21.45,.15,.32,metal)
 box(root,3.5,.15,-6.32,21,.3,.1,midnight);box(root,-6.93,.15,1.75,.1,.3,9.62,midnight)
 const back=group(root,0,0,-1.6)
 const left=group(root,0,0,1.14)
 for(let i=0;i<34;i++)box(back,-6.8+i*.19,2,-4.72,.1,3.8,.11,'#664947')
 box(back,-3.56,2.77,-4.58,5.75,1.41,.2,black)
 brandPanel(back,-3.56,2.77,-4.46,4.85)
 box(back,-3.55,2.03,-4.54,5.65,.045,.1,'!#51edbb')
 lamp(back,-3.7,1.85,-4.2,'#48ffd0',2.6,2.5)
 box(back,2.9,2.49,-4.63,6.65,2.67,.16,black)
 panel(back,2.9,2.49,-4.53,6.47,2.48,skyline)
 for(let i=0;i<4;i++)box(back,.94+i*1.3,2.51,-4.5,.075,2.56,.1,midnight)
 box(back,2.9,1.17,-4.46,6.8,.12,.48,wood)
 box(back,2.9,3.78,-4.46,6.8,.14,.48,midnight)
 box(left,-6.84,2.55,-1.97,.18,2.14,3.98,black)
 panel(left,-6.73,2.55,-1.97,3.79,1.95,court).rotation.y=pi/2
 for(let y of [1.32,2.44,3.56]){box(left,-6.67,y,2.36,.62,.1,3.29,wood);box(left,-6.43,y-.07,2.36,.04,.04,3.17,'!#ffcc7b')}
 const colors=['#73b3ac','#da8061','#374864','#ffda92','#b66e66','#567894']
 for(let y of [1.4,2.52])for(let i=0;i<7;i++){
   let h=.48+.22*Math.sin(7*i+y)
   box(left,-6.66,y+h/2,.99+i*.166,.37,h,.15,colors[i%6]);box(left,-6.46,y+.12,.99+i*.166,.018,.036,.14,'#efe5ba')
 }
 function trophy(x,y,z){
   box(left,x,y+.08,z,.4,.16,.4,black);cyl(left,x,y+.28,z,.07,.28,'#ffb735')
   cyl(left,x,y+.55,z,.27,.39,'#ffcb50',.11)
   for(let i of [-1,1])shape(left,T.TorusGeometry,[.147,.032,5,12],x,y+.56,z+i*.24,'#ffc450').rotation.y=pi/2
 }
 trophy(-6.62,2.49,3.19)
 function plant(g,x,y,z,s){
    const p=group(g,x,y,z);p.scale.setScalar(s)
    shadow(p,0,.008,0,1.52,1.35)
    cyl(p,0,.34,0,.42,.68,'#e1d4b8',.29);cyl(p,0,.68,0,.37,.025,'#382e2a')
    for(let i=0;i<14;i++){
      const leaf=group(p,0,.63,0);leaf.rotation.y=i*2.39
      const blade=ball(leaf,.27, .61+.24*Math.cos(i*4),0,.147,['#218776','#4cb585','#2c725a','#67bd71'][i%4],4.6,.6)
      blade.rotation.z=-.2-(i%5)*.18
    }
 }
 for(const x of [-4.6,-2.62,1.7,3.68]){
    box(back,x,.52,-4.12,1.97,1,.95,'#34445a');box(back,x,1.06,-4.12,2,.095,1.02,wood)
    for(const dx of [-.48,.48]){box(back,x+dx,.51,-3.62,.92,.87,.04,'#43536a');box(back,x+dx,.78,-3.57,.32,.045,.06,'#abb8c0')}
 }
 plant(back,6.08,0,-3.69,1.33);plant(left,-6.14,0,4.3,1.05);plant(back,-4.99,1.13,-4,.56);plant(back,3.97,1.13,-4,.48);plant(left,-6.61,1.4,3.15,.51)
 box(back,-2.34,1.19,-4.05,1.25,.17,.45,'#322b3a')
 for(let i=0;i<4;i++)ball(back,-2.78+.29*i,1.4,-4.07,.135,'#d7f44d')
 for(const x of [-6.22,-.86,6.6]){box(back,x,2.91,-4.3,.085,1.44,.085,'!#ffd28b');lamp(back,x,3,-4,'#ffae65',2.9,2.6)}
 // The break area is part of the same floor. Leave the aisle at x=8 clear.
 const kitchen=group(root,11,0,-6.32)
 for(let x=0;x<8;x++)for(let y=0;y<8;y++){
   box(kitchen,-2.61+x*.61,1.22+y*.19,.01,.593,.18,.04,['#70b3a5','#82c3b4','#8ac6bb'][(x+2*y)%3])
 }
 for(let i=0;i<5;i++){
   const x=-2.4+i*.99
   box(kitchen,x,.57,.53,.98,1.13,1.01,'#315963')
   box(kitchen,x,.56,1.06,.94,1.03,.04,'#47737a')
   box(kitchen,x,.91,1.1,.38,.04,.05,'#e5bf7c')
   if(i!==1){
     box(kitchen,x,3.21,.38,.98,1.25,.68,'#edc28f')
     box(kitchen,x,3.2,.73,.92,1.17,.04,'#e4b481')
     box(kitchen,x,2.77,.77,.26,.04,.05,'#84472c')
     box(kitchen,x,2.55,.58,.96,.04,.2,'!#fff0ae')
   }
 }
 box(kitchen,-.42,1.17,.63,5.08,.14,1.22,'#fff0d4')
 box(kitchen,-1.42,3.03,.35,.98,.08,.67,wood)
 for(let j=0;j<3;j++){
   cyl(kitchen,-1.72+j*.3,3.24,.44,.115,.33,colors[j])
   cyl(kitchen,-1.72+j*.3,3.42,.44,.13,.06,'#774330')
 }
 const fridge=group(kitchen,2.55,0,.68)
 box(fridge,0,1.66,0,.99,3.32,1.38,metal)
 for(const [y,h] of [[.54,1.01],[2.21,2.21]]){
   box(fridge,0,y,.72,.99,h,.14,'#adc2cc');box(fridge,-.34,y,.83,.06,h*.53,.08,'#455468')
 }
 for(let i=0;i<3;i++)box(fridge,.08+i*.1,2.52-i*.32,.8,.23,.27,.03,colors[i]).rotation.z=.22*i-.2
 // Espresso machine, ceramic cups, sink, tap and a trailing plant.
 const espresso=group(kitchen,-1.27,1.24,.53)
 box(espresso,0,.46,0,.86,.92,.6,'#323442')
 box(espresso,0,.73,.22,.94,.39,.61,'#bfc9cd')
 box(espresso,0,.07,.29,.86,.12,.58,metal)
 for(let s of [-1,1]){
   ball(espresso,s*.27,.74,.54,.055,'!#78ecce')
   cyl(espresso,s*.15,.48,.4,.06,.12,black)
   cyl(espresso,s*.15,.25,.4,.115,.21,'#fff5d5',.088)
 }
 cyl(espresso,0,1.04,0,.24,.25,'#4e3734',.16)
 cyl(espresso,0,1.18,0,.25,.04,black)
 box(kitchen,.67,1.25,.69,1.18,.022,.7,'#97aeb6')
 box(kitchen,.67,1.27,.69,1,.022,.57,'#375566')
 cyl(kitchen,.74,1.5,.29,.04,.53,'#bccdd8')
 box(kitchen,.74,1.77,.48,.07,.07,.45,'#c8d6dd')
 cyl(kitchen,.74,1.69,.67,.045,.18,'#c8d6dd')
 plant(kitchen,-2.52,1.24,.62,.56)
 lamp(kitchen,.15,2.39,1,'#ffb675',2.45,3.8)
 const island=group(root,11.38,0,-2.16)
 shadow(island,0,.03,0,6.6,2.6)
 box(island,0,.58,0,4.14,1.15,1.03,'#a77050')
 for(let i=0;i<32;i++)box(island,-1.97+i*.128,.57,.54,.078,1.11,.07,'#cc9463')
 box(island,0,1.19,0,4.64,.15,1.57,'#ffebc8')
 for(let x of [-1.46,0,1.46]){
   shadow(island,x,.027,1.1,1.2,1.2)
   cyl(island,x,.07,1.1,.35,.09,midnight)
   cyl(island,x,.44,1.1,.086,.76,metal)
   cyl(island,x,.86,1.1,.4,.16,'#3e8983')
   cyl(island,x,.96,1.1,.39,.07,'#65b1a3')
 }
 cyl(island,.82,1.39,0,.43,.24,'#438e95',.23)
 for(let i=0;i<5;i++)ball(island,.82+.23*Math.sin(i*1.3),1.57,.23*Math.cos(i*1.3),.15,['#f48540','#e1b844','#90be52'][i%3])
 plant(island,-1.7,1.29,-.15,.42)
 for(let x of [-.8,-.4])cyl(island,x,1.42,.17,.13,.28,'#fffbef')
 // A silent, original video on the lounge TV.
 const lounge=group(root,11.36,0,.47)
 box(lounge,0,.024,3.16,5.34,.04,5.19,'#294a67')
 box(lounge,0,.05,3.16,5.09,.025,4.95,'#638c9c')
 box(lounge,0,.068,3.16,4.94,.021,4.8,'#315773')
 for(let i=0;i<6;i++)box(lounge,0,.083,1.5+i*.47,4.94,.01,.054,'#446882')
 box(lounge,0,1.64,.36,4.5,3.28,.19,'#22364b')
 for(let j=0;j<29;j++)box(lounge,-2.13+j*.152,1.65,.49,.09,3.29,.085,'#805945')
 box(lounge,0,2.03,.61,3.82,2.19,.17,'#0d1620')
 const video=tex(640,360,(c,w,h)=>{
   const sky=c.createLinearGradient(0,0,0,360)
   sky.addColorStop(0,'#614ea0');sky.addColorStop(.64,'#ff9776');sky.addColorStop(1,'#ffddac')
   c.fillStyle=sky;c.fillRect(0,0,w,h)
   c.fillStyle='#ffdb90';c.beginPath();c.arc(438,146,69,0,pi*2);c.fill()
   for(let j=0;j<3;j++){
     c.fillStyle=['#a05478','#674677','#32345d'][j]
     c.beginPath();c.moveTo(0,h)
     for(let i=0;i<=12;i++)c.lineTo(i*56,192+j*49+Math.sin(j*3+i*8)*38+Math.cos(i+j*8)*35)
     c.lineTo(w,h);c.fill()
   }
   c.fillStyle='#eb3d47';c.beginPath();c.roundRect(24,22,82,52,13);c.fill()
   c.fillStyle='#fff';c.beginPath();c.moveTo(55,34);c.lineTo(55,63);c.lineTo(83,48);c.fill()
   c.fillRect(24,324,590,5);c.fillRect(26,283,8,24);c.fillRect(42,283,8,24)
 })
 panel(lounge,0,2.04,.71,3.65,2.04,video)
 const playback=group(lounge,0,0,.75)
 const timeline=box(playback,0,1.2,0,1,.05,.01,'!#ff505a')
 const balloon=group(playback)
 ball(balloon,0,0,0,.208,'!#ff584c',1.22,.19)
 ball(balloon,0,0,.025,.085,'!#ffcd79',2.95,.31)
 box(balloon,0,-.303,0,.102,.091,.045,'!#472b36')
 box(lounge,0,.38,.71,4.6,.64,.8,'#364c62')
 box(lounge,0,.74,.71,4.72,.1,.84,wood)
 for(let i=0;i<4;i++)box(lounge,-1.7+1.14*i,.41,1.13,1.08,.49,.04,'#587085')
 box(lounge,0,.87,.93,2.12,.14,.18,black)
 plant(lounge,1.87,.79,.78,.45)
 const couch=group(lounge,0,0,4.28)
 shadow(couch,0,.09,0,5.8,2.9)
 for(let x of [-1.72,1.72])for(let z of [-.49,.49])cyl(couch,x,.21,z,.07,.27,'#563c35')
 box(couch,0,.36,0,4.32,.29,1.52,'#9f4f3d')
 for(let side of [-1,1])box(couch,side*2.08,.72,.01,.36,.83,1.66,'#db7753')
 for(let x of [-1.26,0,1.26]){
   box(couch,x,.57,-.16,1.235,.31,1.21,'#ec9363')
   box(couch,x,.95,.56,1.235,1.06,.37,'#e98458').rotation.x=.12
 }
 for(let side of [-1,1])box(couch,1.55*side,1,.012,.59,.63,.26,side===1?'#f4c778':'#70c7ba').rotation.z=side*-.28
 const table=group(lounge,1.38,0,2.28)
 shadow(table,0,.09,0,2.2,1.6);cyl(table,0,.37,0,.3,.62,midnight,.43);cyl(table,0,.71,0,.68,.11,'#edbd8e')
 box(table,-.15,.8,0,.34,.06,.51,'#267e87').rotation.y=.22
 cyl(table,.27,.91,.17,.11,.29,'#fff5e0')
 plant(root,13.61,0,5.72,.94)
 plant(root,7.36,0,5.79,.72)
 const visionScreen=tex(480,270,(c,w,h)=>{
   c.fillStyle='#151634';c.fillRect(0,0,w,h)
   c.strokeStyle='#544d93';c.lineWidth=2
   for(let x=0;x<w;x+=32){c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke()}
   for(let y=0;y<h;y+=32){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
   c.strokeStyle='#b8adff';c.lineWidth=12;c.beginPath();c.moveTo(66,124)
   c.quadraticCurveTo(240,-56,414,124);c.quadraticCurveTo(240,304,66,124);c.stroke()
   c.fillStyle='#9280ff';c.beginPath();c.arc(240,124,57,0,Math.PI*2);c.fill()
   c.fillStyle='#f9fbff';c.beginPath();c.arc(244,119,23,0,Math.PI*2);c.fill()
   c.fillStyle='#c9bfff';c.fillRect(70,242,340,6)
 })
 const devScreen=tex(480,270,(c,w,h)=>{
   c.fillStyle='#102236';c.fillRect(0,0,w,h)
   for(let j=0;j<12;j++){
     c.fillStyle=['#a4e5e3','#ffc965','#a698ff'][j%3]
     c.fillRect(22+(j%4)*16,22+j*20,94+88*Math.sin(j*3.4),9)
     c.fillRect(263+(j%3)*16,22+j*20,85+70*Math.sin(j*2.7),9)
   }
 })
 function desk(x,z,i){
   const reception=i===9
   const g=group(reception?wing:root,x,0,z);g.rotation.y=reception?pi:1.19
   const live=group(g),person=group(g,0,0,.88),actor=group(root),body=group(actor,0,.75,0)
   const hat=hair[i],face=skin[i],shirt=clothes[i]
   if(reception){
     // The laptop and higher counter already belong to the lobby.
     person.position.y=.43
     cyl(g,0,.39,.88,.09,.78,metal)
     cyl(g,0,.09,.88,.44,.09,black)
   }else{
     shadow(g,0,.013,.26,4.6,3.45)
     box(g,0,.92,0,2.98,.14,1.36,'#deaa76')
     box(g,0,.815,0,2.88,.08,1.25,'#263348')
     for(let u of [-1.25,1.25]){
       box(g,u,.405,0,.12,.82,1.12,black);box(g,u,.07,0,.25,.12,1.21,metal)
     }
     box(g,1,.44,.03,.44,.72,1.02,metal)
     for(let y of [.23,.56])box(g,1,y,.555,.38,.27,.03,midnight)
     box(g,-.14,1.005,.27,1.58,.025,.59,'#28354a')
     box(g,-.17,1.047,.31,.89,.061,.32,'#91a7bc')
     for(let j=0;j<3;j++)box(g,-.17,1.08,.22+.09*j,.85,.02,.061,midnight)
     ball(g,-.74,1.08,.34,.085,'#bdcfdf',.67,1.54)
     for(let side of [-1,1]){
       const mon=group(g,side*.664,1.59,-.34)
       mon.rotation.y=-side*.26
       box(mon,0,-.56,0,.45,.065,.35,black)
       box(mon,0,-.35,0,.09,.43,.09,black)
       box(mon,0,0,0,1.36,.82,.085,'#101929')
       panel(mon,0,0,.049,1.28,.72,i>=6?(i===8&&side===1?visionScreen:devScreen):i===5&&side===-1?visionScreen:court)
       box(mon,.56,-.39,.045,.052,.025,.011,'!#69ffd0')
     }
     cyl(g,-1.16,1.13,.3,.116,.28,['#fe8c58','#d6f1f8','#74d0b1'][i%3])
     cyl(g,-1.16,1.275,.3,.096,.008,'#563829')
     shape(g,T.TorusGeometry,[.082,.021,5,10],-1.27,1.14,.3,'#f8e6d8')
     if(i%2)plant(g,1.22,1,.33,.28)
     else {box(g,1.12,1.02,.29,.45,.04,.52,'#eff0d6');box(g,1.15,1.05,.29,.045,.025,.37,'#e77644').rotation.y=.29}
     shadow(person,0,.02,0,1.74,1.51)
     for(let k=0;k<5;k++){const leg=group(person);leg.rotation.y=k*1.257;box(leg,0,.14,.25,.081,.08,.51,black);ball(leg,0,.075,.47,.08,black)}
     cyl(person,0,.355,0,.085,.49,metal)
   }
   box(person,0,.61,0,.83,.18,.77,'#263453')
   box(person,0,1,.36,.78,.85,.17,'#243047').rotation.x=.12
   box(person,0,1.13,.46,.64,.44,.07,'#394866')
   box(person,0,1.28,.503,.21,.035,.01,shirt)
   const legs=[]
   for(let side of [-1,1]){
     const hip=group(body,.2*side,0,0),knee=group(hip,0,-.49,0)
     box(hip,0,-.21,0,.276,.54,.265,midnight)
     box(knee,0,-.204,0,.243,.54,.257,midnight)
     box(knee,0,-.468,-.07,.26,.18,.45,'#e2e4dc')
     legs.push({hip,knee})
   }
   cyl(body,0,.277,-.05,.421,.667,shirt,.33).scale.z=.76
   cyl(body,0,.645,-.075,.174,.26,face)
   if(i===5){
     box(g,0,.885,.689,2.95,.045,.02,'!#bfa3ff')
     box(g,-1.499,.885,0,.02,.045,1.35,'!#bfa3ff')
     box(person,0,1.28,.514,.33,.046,.026,'!#bcacff')
   }
   const arms=[]
   for(let side of [-1,1]){
      const arm=group(body,.384*side,.49,-.072)
      ball(arm,0,-.117,-.07,.155,shirt,1.43).rotation.x=.45
      ball(arm,0,-.21,-.357,.106,face,1,2.46)
      ball(arm,0,-.19,-.555,.116,face)
      arms.push(arm)
   }
   const head=group(body,0,1.042,-.13)
   ball(head,0,0,0,.411,face,1.07,.97)
   ball(head,0,.188,.053,.44,hat,.78,1.02)
   ball(head,0,.02,.23,.353,hat,.99,.69)
   for(let n=0;n<6;n++)ball(head,.29*Math.cos(n*1.257),.358+.05*Math.sin(n*2),.247*Math.sin(n*1.257),.157,hat)
   if(i===1||i===4||i===8)ball(head,0,.43,.265,.255,hat)
   if(i===2)ball(head,0,-.13,.279,.349,hat,1.32,.72)
   ball(head,0,-.063,-.375,.071,face)
   for(let side of [-1,1]){
      ball(head,.174*side,-.012,-.351,.036,black,1.4)
      cyl(head,.435*side,.019,0,.169,.131,black).rotation.z=pi/2
      cyl(head,.509*side,.019,0,.125,.02,metal).rotation.z=pi/2
      cyl(head,.521*side,.019,0,.075,.023,shirt).rotation.z=pi/2
   }
   shape(head,T.TorusGeometry,[.472,.047,7,20,pi],0,.067,0,black)
   if(i===6||i===8){
     for(const side of [-1,1])shape(head,T.TorusGeometry,[.124,.016,5,16],.158*side,-.012,-.401,black)
     box(head,0,-.012,-.402,.09,.028,.022,black)
   }
   if(i===7){
     ball(head,0,.28,.01,.46,shirt,.72,1.02)
     ball(head,0,.22,-.38,.36,shirt,.12,.84)
   }
   const ring=shape(live,T.TorusGeometry,[1.76,.033,6,60],0,.04,.22,'!#5ff8ba')
   ring.rotation.x=pi/2;ring.scale.y=.886
   if(reception)ring.visible=false
   const home=person.getWorldPosition(new T.Vector3())
   actor.position.copy(home);actor.rotation.y=g.rotation.y
   const mug=group(arms[0],.09,-.16,-.61)
   cyl(mug,0,0,0,.125,.253,'#ffecce')
   cyl(mug,0,.129,0,.102,.008,'#693e33')
   const shade=group(actor);shadow(shade,0,.09,0,1.55,1.14)
   stations.push({g,head,arms,body,actor,legs,mug,shade,home,live,anchor:group(actor,0,2.76,-.09),i})
 }
 ;[[.47,3.05],[5.16,3.05],[-4.35,3.05],[.47,-2.36],[5.16,-2.36],[-4.35,-2.36]].forEach(([x,z],i)=>desk(x,z,i))
 desk(-17.05,-2.4,6);desk(-11.45,-2.4,7);desk(-16.05,3.05,8)
 // A single-storey cutaway villa, with the original studio in its north wing.
 const villa=group(root),cream='#f3e5cb',oak='#b1724a',teal='#326f72',iron='#203349'
 const pane=new T.MeshStandardMaterial({color:'#9de7ee',roughness:.2,opacity:.14,transparent:true,side:T.DoubleSide,depthWrite:false})
 function sign(parent,x,y,z,w,h,text,color='#fdedc8'){
   panel(parent,x,y,z,w,h,tex(768,128,(c,W,H)=>{
     c.font='bold 92px Helvetica, Arial';c.fillStyle=color;c.textAlign='center'
     c.fillText(text,W/2,99,W-12)
   }))
 }
 function beam(g,a,b,width,color){
   const pa=new T.Vector3(...a),pb=new T.Vector3(...b),mid=pa.clone().lerp(pb,.5)
   const m=box(g,...mid.toArray(),width,pa.distanceTo(pb),width,color)
   m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),pb.sub(pa).normalize())
 }
 const estate=group(root,4,0,4.55)
 shadow(estate,0,-1.05,0,66,36)
 box(estate,0,-.7,0,52.6,.57,26.8,'#46564c')
 box(estate,0,-.4,0,52.6,.17,26.8,'#648d52')
 for(let i=0;i<26;i++)box(estate,-25.28+2.022*i,-.308,0,2.02,.02,26.77,i%2?'#7ca95c':'#76a258')
 const ground=-.296
 for(const x of [-22.05,30.05])box(villa,x,.05,4.55,.47,.74,26.62,'#407853')
 box(villa,4,.1,-8.56,52.45,.82,.52,'#407853')
 function tree(x,z,s){
    const t=group(villa,x,ground,z);t.scale.setScalar(s)
    shadow(t,-.39,.025,.17,4.1,3.8)
    cyl(t,0,1,0,.135,2,'#835641',.21,8)
    for(const [a,b,c,r,col] of [[-.48,1.77,.28,.84,'#307455'],[.46,2.14,.28,.89,'#469358'],[0,2.22,-.43,1,'#589651'],[-.23,2.96,0,.89,'#75ae54']]){
      shape(t,T.DodecahedronGeometry,[r,0],a,b,c,col).scale.y=1.17
    }
 }
 for(const [x,z,s] of [[-21,-7,1.42],[-21,-2,1.18],[-21,6,1.4],[-21,13,1.2],[-16,-7.42,1.3],[-8,-7.51,1.07],[-19.8,16,.91],[-7.6,16.3,.8],[5.3,-7.55,1.34],[12.5,-7.4,1.36],[15.4,-7.3,1],[21,-7.52,.96],[28.68,-7,1.54],[29,-2,.93],[28.9,4,1.18],[29,11,.81],[28.8,16,1.04],[14,16,.91]])tree(x,z,s)
 for(let i=0;i<26;i++){
   const x=i<8?-6.65+.46*i:1.55+(i-8)*.67
   const z=15.04+.13*Math.cos(i)
   ball(villa,x,-.09,z,.44,i%2?'#4c9255':'#3e7954',.9,1.2)
   for(let j=0;j<3;j++)ball(villa,x+.19*Math.cos(j*2),.27,z+.19*Math.sin(j*2),.084,['#ff946a','#ffe8aa','#f9a2c2'][i%3])
 }
 // Timber trusses above the windows, with an open roof for the dollhouse view.
 for(const x of [-1.77,8.85]){
   for(const side of [-1,1]){
     beam(villa,[x,5.56,-6.47],[x+side*5.42,4.04,-6.47],.23,oak)
     beam(villa,[x,5.74,-6.47],[x+side*5.57,4.16,-6.47],.16,iron)
     beam(villa,[x+side*2.35,4.11,-6.47],[x,5.47,-6.47],.12,wood)
   }
   box(villa,x,4.8,-6.47,.16,1.36,.16,oak)
 }
 box(villa,3.5,-.186,10.56,21.4,.31,8.05,black)
 box(villa,3.5,-.035,10.56,21.4,.05,8.05,'#b49777')
 for(let i=0;i<14;i++)for(let j=0;j<5;j++)box(villa,-6.435+1.528*i,-.015,7.36+1.60*j,1.514,.031,1.585,i<6?(i%2?'#d4bf9e':'#dfcdb1'):((i+j)%2?'#b37e59':'#bb8860'))
 box(villa,-7.07,1.78,11.99,.2,3.56,5.18,'#345467')
 box(villa,-7.07,3.57,10.57,.33,.15,8.06,metal)
 for(const x of [-7,14.06]){
   box(villa,x,1.75,14.45,.2,3.5,.23,oak)
 }
 // Reception with an inset brass wordmark, desk bell and visitor seating.
 const wing=group(root)
 const lobby=group(wing,-2.62,0,6.8)
 desk(-3.37,9.21,9)
 box(lobby,-.7,1.6,0,7.28,3.2,.19,'#233c42')
 for(let i=0;i<40;i++)box(lobby,-4.2+i*.18,1.64,.1,.098,3.23,.12,'#8a5639')
 box(lobby,-.7,3.25,.04,7.32,.13,.36,wood)
 box(lobby,-.46,2.16,.21,4.88,1.24,.12,'#20313b')
 brandPanel(lobby,-.46,2.2,.282,4.24)
 box(lobby,-.46,1.52,.25,4.85,.042,.06,'!#ffdd9c')
 for(const x of [-3.3,2.42])box(lobby,x,1.99,.23,.09,1.99,.1,'!#ffdfa0')
 plant(lobby,-3.56,0,.88,1.23);plant(lobby,2.57,0,.91,.92)
 shadow(lobby,0,.03,2.62,7.15,3.2)
 box(lobby,0,.68,2.69,5.05,1.35,1.18,teal)
 box(lobby,0,1.39,2.69,5.28,.14,1.37,cream)
 box(lobby,0,.15,3.29,5.04,.081,.05,'!#fac681')
 sign(lobby,0,.82,3.302,3.48,.65,'R E C E P T I O N')
 for(const side of [-1,1])for(let i=0;i<4;i++)box(lobby,side*(1.9+i*.17),.79,3.31,.11,1.11,.07,wood)
 box(lobby,-.75,1.51,2.53,1.19,.065,.63,metal)
 box(lobby,-.75,1.9,2.82,1.2,.8,.059,iron).rotation.x=.12
 box(lobby,-.75,1.91,2.86,.21,.17,.025,'!#9fe7d2')
 cyl(lobby,.71,1.5,3.01,.22,.07,iron);ball(lobby,.71,1.55,3.01,.17,'#fcbe42',.68)
 cyl(lobby,.71,1.7,3.01,.041,.09,metal)
 plant(lobby,2,1.49,2.7,.45)
 box(lobby,0,.027,5.28,4.65,.045,2.29,'#90534a')
 box(lobby,0,.056,5.28,4.38,.018,2.02,'#e1ac79')
 box(lobby,0,.069,5.28,4.26,.012,1.89,'#a35844')
 brandPanel(lobby,0,.086,5.28,3.45).rotation.x=-pi/2
 function chair(parent,x,z,ang,color){
   const g=group(parent,x,0,z);g.rotation.y=ang
   shadow(g,0,.037,0,2.35,2.22)
   for(const i of [-1,1])for(const j of [-1,1])cyl(g,i*.49,.22,j*.45,.058,.42,oak)
   box(g,0,.55,0,1.38,.44,1.32,color);box(g,0,1,-.58,1.42,1.06,.29,color).rotation.x=-.14
   for(const i of [-1,1])box(g,i*.661,.8,.034,.2,.52,1.27,color)
   box(g,.16,1,-.27,.63,.54,.24,cream).rotation.z=.22
 }
 for(const z of [3.51,6.31])chair(lobby,-3.48,z,pi/2,'#409388')
 cyl(lobby,-3.51,.39,4.91,.083,.73,iron);cyl(lobby,-3.51,.78,4.91,.51,.08,wood);plant(lobby,-3.5,.83,4.91,.36)
 // Glass entry, porch steps, and a stone walk to the front gate.
 for(const side of [-1,1]){
   const x=-2.62+side*1.77
   box(villa,x,1.5,14.45,.19,3.03,.22,oak)
   box(villa,x+side*1.13,1.25,14.45,2.14,2.46,.045,pane)
   box(villa,x+side*1.13,2.51,14.45,2.16,.08,.08,iron)
   box(villa,x+side*1.13,.14,14.45,2.16,.26,.23,iron)
   box(villa,x,2.13,14.59,.08,.62,.08,'!#ffcd83')
 }
 box(villa,-2.62,3.06,14.48,3.9,.14,.56,oak)
 for(let i=0;i<4;i++)box(villa,-2.62,-.09-i*.073,14.97+i*.84,3.84,.13,.8,'#dbccc1')
 for(const x of [-4.94,-.29]){
   box(villa,x,.079,16.65,.27,.76,.27,black)
   box(villa,x,.49,16.65,.25,.16,.25,'!#ffe4a0')
 }
 // Games room. The centre aisle remains open between reception and the studio.
 const games=group(wing,7.3,0,10.82)
 box(games,0,.026,0,9.82,.036,6.27,'#273b50')
 box(games,0,.051,0,9.56,.022,6.02,'#476677')
 box(games,0,.066,0,9.43,.012,5.91,'#294756')
 for(let i=0;i<5;i++)box(games,-3.9+i*.19,.079,0,.059,.009,5.86,'#386674')
 box(games,1.66,1.47,-4.05,10.21,2.94,.16,'#30445b')
 box(games,1.66,2.97,-4.05,10.24,.14,.29,wood)
 sign(games,.13,2.33,-3.955,4.24,.71,'PLAY ROOM','#74ffcb')
 for(const x of [-2.26,2.5])box(games,x,2.34,-3.932,.062,.61,.09,'!#69fac2')
 box(games,0,.46,-3.54,4.76,.8,.89,iron);box(games,0,.92,-3.54,4.84,.12,.97,wood)
 for(let i=0;i<6;i++)box(games,-1.98+i*.79,.461,-3.075,.73,.695,.05,i%2?teal:'#598b89')
 for(let i=0;i<3;i++)ball(games,-1.84+i*.47,1.21,-3.52,.23,colors[i])
 plant(games,1.86,1,-3.59,.48)
 // Retro arcade cabinets with pixel-art mountain screens.
 const arcade=tex(160,128,(c,w,h)=>{
   c.fillStyle='#192344';c.fillRect(0,0,w,h)
   c.fillStyle='#fdac60';c.beginPath();c.arc(80,54,24,0,pi*2);c.fill()
   for(let i=0;i<40;i++){c.fillStyle='#9b5bca';c.fillRect(i*4,68+Math.sin(i*.27)*16,4,50);c.fillStyle='#224d86';c.fillRect(i*4,79+Math.cos(i*.32)*15,4,54)}
   c.fillStyle='#87fff6';c.font='bold 15px monospace';c.fillText('PRESS START',31,114)
 })
 for(let i=0;i<2;i++){
   const cab=group(games,3.98+1.43*i,0,-3.28),color=i?'#d1586e':'#625ad0'
   box(cab,0,1.32,0,1.26,2.56,1.1,color)
   box(cab,0,1.36,.41,1.14,2.51,.39,iron)
   panel(cab,0,1.87,.622,.94,.76,arcade)
   box(cab,0,2.47,.65,1.24,.22,.21,i?'!#ffa374':'!#87ecff')
   box(cab,0,1.28,.75,1.29,.21,.69,color)
   cyl(cab,-.32,1.5,.87,.04,.22,black);ball(cab,-.32,1.63,.87,.105,'#eb4840')
   for(const a of [.13,.37])cyl(cab,a,1.43,.89,.091,.086,'#f8cb4f')
 }
 plant(games,-3.31,0,-3.49,1.02)
 const spareBats=group(games)
 // Table tennis with white tape, folding undercarriage, wheels and two bats.
 shadow(games,0,.083,0,7.51,4.66)
 for(const x of [-1.6,1.6])for(const z of [-.79,.79]){
   box(games,x,.68,z,.108,1.09,.108,metal)
   beam(games,[x,.28,z],[x*.34,1.18,z],.081,cream)
   cyl(games,x,.18,z,.12,.14,black).rotation.x=pi/2
 }
 box(games,0,1.24,0,4.34,.174,2.44,'#17436e')
 box(games,0,1.335,0,4.36,.038,2.45,'#f8fbfb')
 box(games,0,1.357,0,4.27,.018,2.36,'#2074b4')
 box(games,0,1.372,0,4.27,.014,.028,cream)
 const mesh=tex(512,128,(c,w,h)=>{
    c.fillStyle='#10223696';c.fillRect(0,0,w,h)
    c.fillStyle='#ccdeed91'
    for(let i=0;i<w;i+=8)c.fillRect(i,0,1,h)
    for(let i=0;i<h;i+=8)c.fillRect(0,i,w,1)
 })
 panel(games,0,1.53,0,2.73,.34,mesh).rotation.y=pi/2
 box(games,0,1.716,0,.053,.036,2.74,cream)
 for(const side of [-1,1]){
   box(games,0,1.48,side*1.35,.063,.53,.065,iron)
   const bat=group(spareBats,side*1.66,1.394,side*.5);bat.rotation.y=side*.45
   cyl(bat,0,0,0,.193,.054,side>0?black:'#e64947')
   box(bat,side*.26,0,0,.29,.053,.084,wood)
 }
 ball(spareBats,-1.3,1.44,-.45,.072,'#fff2e4')
 // Garden terrace and court-side seating.
 for(let i=0;i<44;i++)box(villa,15.51,-.115,-6.27+i*.48,2.59,.17,.463,i%2?'#b87e55':'#bc895e')
 for(let i=0;i<16;i++)box(villa,20.44,-.19,14.61+i*.166,7.38,.21,.157,i%2?'#ba8157':'#ce945f')
 chair(villa,18.48,15.61,pi+.45,'#bd704e');chair(villa,21.21,15.61,pi-.45,'#bd704e')
 cyl(villa,19.86,.34,15.48,.11,.85,iron);cyl(villa,19.86,.805,15.48,.63,.1,cream)
 const parasol=group(villa,16.98,0,15.13)
 cyl(parasol,0,1.41,0,.052,3.01,oak)
 for(let i=0;i<10;i++){
   shape(parasol,T.CylinderGeometry,[.061,1.68,.64,1,1,true,i*pi/5,pi/5],0,2.83,0,i%2?cream:'#e57848')
 }
 ball(parasol,0,3.185,0,.109,oak)
 for(let i=0;i<5;i++)box(villa,16.87,-.16,2.94+i*.55,1.09,.19,.508,cream)
 // Outdoor padel, long axis Z. Service boxes, stepped glass, mesh, open gates and a sagging centre net.
 const padel=group(villa,22.26,-.04,4.01),white='#f6ffff'
 box(padel,0,-.17,0,10.45,.31,20.45,'#435f70')
 for(let i=0;i<20;i++)box(padel,0,-.01,-9.5+i,10,.04,1.002,i%2?'#267db5':'#2079b0')
 for(const side of [-1,1]){
   box(padel,0,.019,side*6.95,10,.018,.062,white)
   box(padel,0,.019,side*3.58,.054,.018,7.16,white)
   box(padel,0,.019,side*9.975,10,.018,.05,white)
   box(padel,side*4.977,.019,0,.05,.018,20,white)
   box(padel,0,1.52,10*side,10,3,.04,pane)
   for(let i=0;i<=5;i++)box(padel,-5+2*i,2,side*10,.082,4,.082,iron)
   for(const y of [3,4])box(padel,0,y,side*10,10,.072,.072,iron)
   panel(padel,0,3.5,side*10,10,1,mesh)
   for(const end of [-1,1]){
     for(let i=0;i<2;i++){
       const h=3-i,z=(9-i*2)*end
       box(padel,side*5,h/2,z,.046,h,2,pane)
       panel(padel,side*5,(h+4-i)/2,z,2,1,mesh).rotation.y=pi/2
       box(padel,side*5,h,z,.064,.071,2,iron)
     }
     for(const z of [1,3.5,6,8])box(padel,side*5,z===8?2:1.5,z*end,.077,z===8?4:3,.077,iron)
     panel(padel,side*5,1.5,3.5*end,5,3,mesh).rotation.y=pi/2
     box(padel,side*5,3,4.5*end,.078,.073,7,iron)
     box(padel,side*5,4,9*end,.078,.073,2,iron)
     box(padel,side*5.11,2.98,6*end,.103,5.96,.103,iron)
     box(padel,side*4.87,5.92,6*end,.59,.13,.11,iron)
     const flood=group(padel,side*4.68,5.91,6*end)
     flood.rotation.z=side*-.71
     box(flood,0,0,0,.55,.18,1.53,iron)
     for(const offset of [-.36,.36])box(flood,0,-.105,offset,.48,.054,.67,'!#fff6d2')
   }
   cyl(padel,side*4.97,.485,0,.066,.97,iron)
   for(const x of [-3.02,3.02]){
     const banner=group(padel,x,.419,side*9.94)
     if(side>0)banner.rotation.y=pi
     box(banner,0,0,0,3.89,.76,.045,iron)
     brandPanel(banner,0,0,.029,2.7)
   }
 }
 panel(padel,0,.445,0,9.97,.86,mesh)
 for(const side of [-1,1])beam(padel,[0,.884,0],[side*4.98,.93,0],.06,white)
 for(const [x,z] of [[-2.6,-7.42],[3.79,4.31],[3.98,4.25],[3.47,4.39]])ball(padel,x,.103,z,.092,'!#e1fc39')
 // Racket rack at the near end of the terrace.
 const rack=group(villa,15.59,0,11.38)
 box(rack,0,.465,0,1.86,.87,.86,iron)
 for(let i=0;i<3;i++){
   const racket=group(rack,(i-1)*.52,.89,0);racket.rotation.z=(1-i)*.21
   box(racket,0,.063,0,.101,.57,.11,cream)
   ball(racket,0,.53,0,.268,[teal,'#dc644d','#5271b1'][i],1.28,.23)
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)ball(racket,.094*a,.54+.093*b,.062,.023,black)
 }

 // West studio. Two large openings lead into the scouting room and reception.
 const studio=group(root,-13.6,0,0)
 box(studio,0,-.196,4,12.86,.34,21.14,iron)
 for(let j=0;j<42;j++){
   const split=-3+(j%4)*1.8
   for(const [a,b] of [[-6.42,split],[split,6.42]]){
     box(studio,(a+b)/2,-.019,-6.28+.503*j,b-a-.015,.04,.492,['#d7ad82','#c69872','#cda27b'][(j+Number(a===split))%3])
   }
 }
 box(studio,0,2,-6.47,12.91,4,.21,'#234958')
 box(studio,0,4,-6.47,13.1,.16,.34,iron)
 for(const side of [-1,1]){
   beam(studio,[0,5.74,-6.47],[side*6.58,4.11,-6.47],.18,iron)
   beam(studio,[0,5.53,-6.47],[side*6.38,4,-6.47],.22,oak)
   box(studio,side*4.54,2.31,-6.31,3.54,2.87,.15,iron)
   panel(studio,side*4.54,2.31,-6.22,3.32,2.65,skyline)
   box(studio,side*4.54,2.31,-6.14,.08,2.75,.11,iron)
   box(studio,side*4.54,.9,-6.14,3.67,.16,.44,wood)
 }
 for(let i=0;i<24;i++)box(studio,-2.53+i*.22,2,-6.29,.125,3.91,.16,'#975537')
 box(studio,0,2.56,-6.1,4.6,1.29,.24,black)
 box(studio,0,1.94,-5.95,4.57,.05,.05,'!#f6c68b')
 sign(studio,0,2.58,-5.96,4.33,.81,'S T U D I O')
 for(const z of [-5.98,-1.02,4,9,14.4])box(studio,-6.27,1.82,z,.22,3.64,.24,iron)
 for(const z of [-3.5,1.5,6.5,11.67]){
   box(studio,-6.28,1.9,z,.06,3.35,5,pane)
   box(studio,-6.28,1.02,z,.11,.08,5,iron)
 }
 box(studio,-6.28,3.65,4.03,.31,.16,21.14,oak)
 box(studio,-6.28,.17,4.03,.23,.34,21,teal)
 for(const z of [-4.47,7.99]){
   for(const side of [-1,1])box(studio,6.51,1.6,z+side*1.41,.36,3.2,.16,wood)
   box(studio,6.51,3.31,z,.35,.32,3.02,oak)
   box(studio,6.51,3.14,z,.31,.038,2.72,'!#ffde9e')
   box(studio,6.51,.005,z,.47,.03,2.78,oak)
 }
 for(const [x,z,s] of [[-5.31,-5.39,1.08],[.25,-5.21,.69],[5.16,.41,1.12],[-5.46,6.47,1.04],[5.11,13.46,1.1]])plant(studio,x,0,z,s)
 // A rolling idea board, with a sketch of a shot trajectory and a group of sticky notes.
 const easel=group(studio,3.38,0,2.6)
 easel.rotation.y=-.43
 for(const x of [-1.77,1.77]){
   box(easel,x,1.48,0,.089,2.76,.12,iron)
   box(easel,x,.19,0,.14,.12,1,iron)
   for(const z of [-.42,.42])ball(easel,x,.09,z,.09,black)
 }
 box(easel,0,2,0,4.14,2.37,.15,teal)
 box(easel,0,2,.085,3.99,2.23,.04,'#f9f1d7')
 box(easel,0,.89,.16,3.8,.07,.29,oak)
 const boardFace=tex(720,400,()=>{})
 panel(easel,0,2,.119,3.98,2.22,boardFace)
 function paintBoard(notes){
   const ctx=boardFace.map.image.getContext('2d')
   ctx.fillStyle='#fffae8';ctx.fillRect(0,0,720,400)
   ctx.fillStyle='#1b4754';ctx.font='bold 54px Helvetica';ctx.fillText('WHITEBOARD',36,70)

   ;['now','next','later'].forEach((lane,i)=>{
     const x=28+i*227,items=notes.filter(n=>!n.archived&&n.lane===lane)
     ctx.fillStyle=['#ffd05e','#70e2bf','#b6adff'][i]
     ctx.fillRect(x,105,207,55)
     ctx.fillStyle='#173345';ctx.font='bold 33px Helvetica'
     ctx.fillText(lane.toUpperCase()+'  '+items.length,x+14,144,185)
     items.slice(0,3).forEach((n,j)=>{
       ctx.fillStyle=['#ffdf89','#a2e8d1','#ccc6ff'][i]
       ctx.fillRect(x,174+j*70,207,60)
       ctx.fillStyle='#22495a';ctx.font='bold 25px Helvetica'
       ctx.fillText(n.title.slice(0,16),x+8,213+j*70,190)
     })
     if(!items.length){
       ctx.strokeStyle='#cbd3c5';ctx.lineWidth=4;ctx.strokeRect(x,178,207,183)
       ctx.fillStyle='#6b8985';ctx.font='60px Helvetica';ctx.fillText('+',x+86,289)
     }
   })
   boardFace.map.needsUpdate=true
   dirty=true
 }
 // Loose seating at the garden end, leaving the central floor open.
 cyl(studio,-.85,.022,10.58,3.68,.03,'#246066',3.68,48)
 for(const r of [3.17,3.38])shape(studio,T.TorusGeometry,[r,.036,6,56],-.85,.051,10.58,'#85cebc').rotation.x=pi/2
 for(const a of [-1.32,-.48,.46,1.3]){
   chair(studio,-.85+2.42*Math.sin(a),10.58-2.42*Math.cos(a),-a,Math.abs(a)>1?'#dc8357':'#448d8a')
 }
 shadow(studio,-.85,.061,10.58,3.35,3.35)
 cyl(studio,-.85,.39,10.58,.54,.67,oak,.77)
 cyl(studio,-.85,.755,10.58,1.14,.11,cream,1.14,32)
 plant(studio,-1.21,.82,10.51,.36)
 box(studio,-.36,.855,10.7,.63,.084,.49,teal).rotation.y=.34
 for(let j=0;j<11;j++)ball(villa,-19.66+1.15*j,-.08,15.1,.61,j%2?'#4c9255':'#3e7954',.84,1)
 // Two stationary hitting positions on each court. The ball travels only once both players arrive.
 const sports={
   pong:{name:'Ping-pong',area:'games room',period:.91,hit:1.955},
   padel:{name:'Padel',area:'court',period:1.25,hit:1.92}
 }
 for(const [key,d] of Object.entries(sports)){
   d.ball=ball(root,0,0,0,key==='pong'?.072:.102,key==='pong'?'!#ffcb5c':'!#e1fc39')
   d.ball.visible=false
 }
 for(const s of stations){
   const bat=group(s.arms[0],0,-.19,-.56)
   box(bat,0,.13,0,.077,.32,.08,wood)
   const blade=ball(bat,0,.36,0,.189,s.i%2?'#e65347':'#172334',1.16,.172)
   bat.visible=false
   Object.assign(s,{bat,blade})
 }
 const gameOf=room=>sports[room?.slice(0,-1)]
 function rally(phase,time){
   const d=gameOf(phase)
   if(!d)return
   const cycle=time/d.period%2
   const u=cycle%1,along=cycle<1?u:1-u
   // One table bounce per crossing, then a smaller rebound arc.
   if(d===sports.pong){
     const first=u<.655,t=first?u/.655:(u-.655)/.345
     const y=T.MathUtils.lerp(first?d.hit:1.44,first?1.44:d.hit,t)+4.905*(d.period*(first?.655:.345))**2*t*(1-t)
     d.ball.position.set(5.12+4.36*along,y,10.82)
   }else d.ball.position.set(22.26,d.hit+4.905*d.period*d.period*u*(1-u),-1.42+10.86*along)
 }
 const facingAt={coffee:2.63,video:-.05,pongA:-pi/2,pongB:pi/2,padelA:pi,padelB:0}
 const roomName=key=>gameOf(key)?.area||(key==='coffee'?'kitchen':'lounge')
 const atRest=key=>gameOf(key)?.name||(key==='coffee'?'Coffee break':'Video break')

 // Instance repeated furniture, keeping joints, name anchors and selection outlines independent.
 root.updateMatrixWorld(true)
 const batches=new Map(),moving=new Set([playback,spareBats,...Object.values(sports).map(d=>d.ball),...stations.flatMap(s=>[s.actor,s.live])])
 function collect(o,layer=root){
   if(o===wing)layer=wing
   if(moving.has(o))return
   if(o.isMesh&&!o.material.transparent){
     const key=layer.id+o.geometry.uuid+o.material.uuid
     if(!batches.has(key))batches.set(key,[])
     batches.get(key).push(o)
   }
   for(const child of o.children)collect(child,layer)
 }
 collect(root)
 for(const list of batches.values()){
    if(list.length<2)continue
    const m=new T.InstancedMesh(list[0].geometry,list[0].material,list.length)
    const layer=wing.getObjectById(list[0].id)?wing:root
    list.forEach((v,i)=>{m.setMatrixAt(i,v.matrixWorld);v.removeFromParent()});layer.add(m)
 }
 let view='all',initialized=false,visionMotion='off',rot=.155,elev=.705,zoom=1,span=[52.8,27.1],drag,dirty=true,last=0,labels=[],active=[],chosen=0
 const v=new T.Vector3(),clamp=T.MathUtils.clamp
 function draw(){
   const w=container.clientWidth,h=container.clientHeight
   if(!w||!h)return
   const size=Math.max((span[0]*Math.abs(Math.cos(rot))+span[1]*Math.abs(Math.sin(rot))+1.1)*h/w,
    5.65*Math.cos(elev)+(span[0]*Math.abs(Math.sin(rot))+span[1]*Math.abs(Math.cos(rot)))*Math.sin(elev)+.65)/zoom
   camera.top=size/2;camera.bottom=-size/2;camera.left=-size*w/h/2;camera.right=-camera.left
   camera.position.set(Math.sin(rot)*Math.cos(elev),Math.sin(elev),Math.cos(rot)*Math.cos(elev)).multiplyScalar(45).add(target)
   camera.lookAt(target);camera.updateProjectionMatrix();camera.updateMatrixWorld()
   for(const s of stations){
     s.live.visible=s.i===chosen
     s.actor.visible=wing.visible||(s.i!==9&&!s.pose?.startsWith("pong"))
     if(!s.actor.visible)s.live.visible=false
     if(s.trip){
       const point=s.g.worldToLocal(s.actor.position.clone())
       s.live.position.set(point.x,.08,point.z-.22);s.live.scale.set(.55,1,.55)
     }else{s.live.position.set(0,0,0);s.live.scale.setScalar(1)}
     const label=labels[s.i]
     if(!label)continue
     s.anchor.getWorldPosition(v).project(camera)
     const here=s.i===9?'reception':s.i>=6?'studio':({coffee:'kitchen',video:'lounge',pongA:'games',pongB:'games',padelA:'court',padelB:'court'})[s.pose]||'desks'
     label.hidden=Math.abs(v.x)>.98||Math.abs(v.y)>.97||view!=='all'&&view!==here&&s.pose!=='walk'
     const atCounter=s.i===9&&view==='reception'&&w>490
     const offset=atCounter?-(90+.6*h/size):s.pose==='video'&&w>630?-Math.min(96,(view==='all'?2.9:1.44)*h/size):0
     const top=(1-v.y)*h/2+(atCounter?24+.95*h/size:offset?Math.min(52,.75*h/size):0)
     label.style.left=clamp((v.x+1)*w/2+offset,46,w-46)+'px';label.style.top=top+'px'
     label.classList.toggle('beside',!!offset)
   }
   renderer.render(scene,camera)
 }
 // The model faces local -Z. Route around the chair, along a clear aisle and across the wing.
 function route(s,room){
   const z=s.g.position.z>0?5.62:.28
   const points=[s.home.clone(),new T.Vector3(s.home.x+.9,0,s.home.z+.34),new T.Vector3(s.home.x+.72,0,z)]
   const via=(x,z)=>points.push(new T.Vector3(x,0,z))
   const A=room.endsWith('A')
   if(gameOf(room)===sports.pong){
     const aisle=s.home.x<0?-1.55:s.home.x<5?2.54:7.85
     if(z<1){via(aisle,z);via(aisle,5.63)}
     via(2.16,5.94);via(2.16,7.33)
     if(A){via(3.47,9.21);via(4.41,11.204)}
     else{via(3.21,8.85);via(9.68,8.92);via(10.19,10.436)}
   }else{
     via(8.13,z)
     if(room==='coffee'){via(8.25,-4.28);via(10.92,-4.16)}
     else if(room==='video'){via(8.28,3.66);via(11.25,3.82);via(11.35,4.62)}
     else{
       if(z>1)via(8.14,.28)
       via(10,.25);via(14.55,.25);via(15.7,3.73);via(17.25,4.01)
       via(18.14,4.01);via(18.4,A?1.81:6.23);via(A?21.876:22.644,A?-2.13:10.15)
     }
   }
   const path=new T.CatmullRomCurve3(points)
   return {path,duration:path.getLength()/2.55+.87}
 }
 const facing=new T.Vector3()
 function pose(s,time,dt){
   if(!s.trip&&s.destination&&s.destination!=='desk')move(s,s.destination,false)
   const {actor,body,head,arms,legs,trip}=s
   const reduced=reduce.matches
   const phase=trip?.room||'desk'
   let pose='desk',sit=1,walk=0,turn=1.19
   if(trip){
     const dir=trip.back?-1:1
     trip.t=reduced?(trip.back?0:trip.duration):clamp(trip.t+dt*dir,0,trip.duration)
     const u=clamp((trip.t-.42)/(trip.duration-.87),0,1)
     const at=trip.path.getPointAt(u)
     actor.position.copy(at)
     sit=Math.max(0,1-trip.t/.42,phase==='video'?1-(trip.duration-trip.t)/.45:0)
     walk=Math.min(1,trip.t/.55,(trip.duration-trip.t)/.55)
     trip.path.getTangentAt(u,facing)
     turn=Math.atan2(-dir*facing.x,-dir*facing.z)
     if(trip.t<.15)turn=1.19
     if(trip.duration-trip.t<.45)turn=facingAt[phase]
     pose=trip.t===trip.duration?phase:'walk'
     if(trip.t===0&&trip.back){s.trip=null;pose='desk';actor.position.copy(s.home);turn=1.19}
   }else actor.position.copy(s.home)
   actor.rotation.y+=Math.atan2(Math.sin(turn-actor.rotation.y),Math.cos(turn-actor.rotation.y))*(reduced?1:Math.min(1,dt*11))
   if(pose==='desk')actor.rotation.y=s.g.rotation.y
   const beat=Math.sin(time*10+s.i)*walk
   body.position.y=1.07-.32*sit+.052*Math.abs(beat)+(phase==='video'?.064*sit*(pose==='video'?1:0):0)
   legs.forEach(({hip,knee},i)=>{
     hip.rotation.x=sit*1.52+(i?1:-1)*beat*.6
     knee.rotation.x=-1.52*sit-.62*Math.max(0,(i?1:-1)*beat)
   })
   const sip=pose==='coffee'?(reduced?.65:Math.pow((1+Math.cos(time*1.8))*.5,3)):0
   s.mug.visible=pose==='coffee'
   s.shade.visible=!!trip
   s.anchor.position.y=body.position.y+2.01
   if(s.pose!==pose||s.poseTrip!==trip?.room||s.lastLabel!==labels[s.i]||s.returning!==trip?.back){
     s.pose=pose;s.poseTrip=trip?.room;s.lastLabel=labels[s.i];s.returning=trip?.back
     const tag=labels[s.i],name=pose==='desk'?'':pose==='walk'?(trip?.back?'Returning':'To '+roomName(phase)):atRest(pose)
     if(tag){
       tag.classList.toggle('away',!!name)
       const badge=tag.querySelector('.sceneBadge')
       if(badge){badge.hidden=!name;badge.textContent=name;badge.dataset.place=phase}
     }

   }
   if(s.i===chosen)reportScene(pose==='desk'?'':pose==='walk'?(trip?.back?'Returning to desk':'Walking to '+roomName(phase)):atRest(pose))
   const sport=gameOf(pose)
   s.bat.visible=!!sport
   if(sport){
     s.blade.scale.setScalar(sport===sports.padel?1.32:1)
     s.blade.scale.y*=1.16;s.blade.scale.z*=.172
     s.bat.scale.y=sport===sports.padel?1.17:1
     const cycle=time/sport.period+(pose.endsWith('B')?1:0)
     const stroke=sport.ball.visible?Math.sin(cycle*pi)*Math.exp(-5*(1-Math.cos(cycle*pi))):0
     head.rotation.y=.12*Math.sin(cycle*pi)
     head.rotation.x=-.04+.08*Math.cos(cycle*pi)
     body.rotation.x=-.076
     arms[0].rotation.x=.36+.74*stroke
     arms[0].rotation.y=stroke*.69
     arms[1].rotation.x=-.7+.23*Math.cos(cycle*pi)
     arms[1].rotation.y=-.46
     s.bat.rotation.x=-.36
     return true
   }
   if(pose==='desk'){
     s.mug.visible=false
     arms.forEach(a=>a.rotation.y=0)
     return false
   }
   head.rotation.y=.18*Math.sin(time*1.32)
   head.rotation.x=pose==='coffee'?.12-.22*sip:pose==='video'?-.13+.056*Math.sin(time*2):.04
   body.rotation.x=pose==='video'?.12:pose==='walk'?-.07:-.04
   arms.forEach((a,i)=>{
     a.rotation.y=i?.16:-.16
     a.rotation.x=pose==='coffee'&&i===0?.12+.96*sip:pose==='video'?-.34:pose==='walk'?-.88+(i?-1:1)*beat*.45:-.95
   })
   s.mug.rotation.x=-arms[0].rotation.x+.33*sip
   return true
 }
 function move(s,room,instant){
   if(room==='desk'){s.trip=null;s.actor.position.copy(s.home);return}
   const trip=route(s,room)
   s.trip={...trip,room,back:false,t:instant?trip.duration:0}
   if(instant)s.actor.rotation.y=facingAt[room]
 }
 function place(list){
   for(const s of stations){
     const room=list[s.i]||'desk'
     s.destination=room==='reset'?'desk':room
     if(room==='reset'||reduce.matches){move(s,s.destination,true);continue}
     if(s.trip){
       s.trip.back=s.trip.room!==room
     }else if(room!=='desk')move(s,room,!initialized)
   }
   initialized=true
 }
 const reduce=matchMedia('(prefers-reduced-motion: reduce)')
 let frame
 function tick(t){
   frame=requestAnimationFrame(tick)
   if(document.hidden||!container.clientHeight||(!dirty&&document.querySelector('dialog[open]')))return
   const standby=visionMotion==='standby'
   const typing=visionMotion==='tracking'||standby&&t%5800<2900
   const walking=stations.some(s=>s.trip&&(s.trip.t<s.trip.duration||s.trip.back))
   if(!dirty&&(reduce.matches||t-last<(walking?34:67)))return
   const dt=Math.min(.25,(t-last)*.001),time=reduce.matches?0:t*.001
   last=t
   balloon.position.set(-1.12+.27*Math.sin(time*.6),2.28+.176*Math.cos(time*1.19),.04)
   timeline.scale.x=.15+3.1*((time%32)/32);timeline.position.x=-1.69+timeline.scale.x/2
   for(const s of stations){
     if(pose(s,time,dt))continue
     if(s.i===5){
       s.typing=typing&&!reduce.matches
       const n=t*.001, cycle=n%5.8
       const intensity=!s.typing?0:standby?Math.min(1,cycle*3,(2.9-cycle)*3):1
       const beat=n*(standby?10:16)
       s.head.rotation.y=intensity*.26*Math.sin(2.2*n)
       s.head.rotation.x=intensity*(-.08+.08*Math.sin(3.2*n))
       s.body.rotation.x=intensity*(-.06+.024*Math.cos(3.7*n))
       s.arms.forEach((a,i)=>{
         const tap=Math.sin(beat+Math.PI*i)
         a.rotation.x=.15+intensity*(.14+.145*tap)
         a.rotation.y=(i?1:-1)*(.19+.085*intensity*Math.cos(n*4+i))
       })
       continue
     }
     const n=active[s.i]&&!reduce.matches?t*.001:0
     s.head.rotation.y=n?.23*Math.sin(n*1.4+s.i):0
     s.head.rotation.x=n?.055*Math.cos(n*2):0
     s.body.rotation.x=n?-.07+.023*Math.sin(n*1.8):0
     s.arms.forEach((a,i)=>a.rotation.x=n?.073*Math.sin(n*8+i*3):0)
   }
   for(const [key,d] of Object.entries(sports)){
     d.ball.visible=['A','B'].every(side=>stations.some(s=>s.pose===key+side))
     if(d.ball.visible)rally(key+'A',time)
   }
   spareBats.visible=!stations.some(s=>s.pose?.startsWith("pong"))
   draw();dirty=false
 }
 const observer=new ResizeObserver(()=>{
   if(!container.clientWidth)return
   renderer.setPixelRatio(Math.min(2,window.devicePixelRatio))
   renderer.setSize(container.clientWidth,container.clientHeight,false);dirty=true
 })
 observer.observe(container)
 paintBoard([])
 canvas.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,rot,elev};canvas.setPointerCapture(e.pointerId)}
 canvas.onpointermove=e=>{
   if(!drag)return
   rot=clamp(drag.rot-(e.clientX-drag.x)*.006,-.56,1.25)
   elev=clamp(drag.elev+(e.clientY-drag.y)*.006,.32,1.24);dirty=true
 }
 canvas.onpointercancel=()=>drag=null
 canvas.onpointerup=e=>{
   if(drag && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6){

     const b=canvas.getBoundingClientRect()
     let best=Infinity,index
     for(const s of stations){
       if(!s.actor.visible)continue
       v.set(0,1.22,0);s.actor.localToWorld(v).project(camera)
       const dist=Math.hypot((1+v.x)*b.width/2-e.clientX+b.left,(1-v.y)*b.height/2-e.clientY+b.top)
       if(dist<best){best=dist;index=s.i}
       if(s.trip){
         v.set(0,1,.25);s.g.localToWorld(v).project(camera)
         const deskDist=Math.hypot((1+v.x)*b.width/2-e.clientX+b.left,(1-v.y)*b.height/2-e.clientY+b.top)
         if(deskDist<best){best=deskDist;index=s.i}
       }
     }
     if(best<b.height*1.85/camera.top/2)select(index)
   }
   drag=null
 }
 function scale(n){zoom=clamp(zoom*n,.78,5);dirty=true}
 canvas.onwheel=e=>{if(e.ctrlKey||innerWidth>850){e.preventDefault();scale(Math.exp(-e.deltaY*.0017))}}
 frame=requestAnimationFrame(tick)
 function dispose(){
   cancelAnimationFrame(frame)
   observer.disconnect()
   const assets=new Set()
   scene.traverse(obj=>{
     if(obj.geometry)assets.add(obj.geometry)
     if(obj.isInstancedMesh)assets.add(obj)
     for(const m of [obj.material].flat())if(m){
       assets.add(m)
       if(m.map)assets.add(m.map)
     }
   })
   for(const asset of assets)asset.dispose()
   renderer.dispose()
   canvas.remove()
 }
 return {dispose,update(tags,busy,index,motion,locations=[]){place(locations);labels=tags;active=busy;chosen=index;visionMotion=motion;dirty=true},scale,focus(area){
   const [x,z,r,e,width,depth,k=1]=({
     kitchen:[10.7,-4.08,.32,.72,7.4,4.2,1.23],lounge:[11.2,3.18,.43,.48,7.6,4.8,1.28],
     desks:[.32,0,.32,.6,15,12,1.04],all:[4,4.55,.155,.705,52.8,27.1],studio:[-13.6,3.6,.18,.65,13.5,21.3,1.04],
     reception:[-2.25,10.7,.32,.57,10.65,8.5,1.08],games:[7.91,10.64,.49,.59,12,8.3,1.11],
     court:[22.26,4.01,.92,.75,12,21,1.05]
   })[area]
   view=area
   wing.visible=!['lounge','kitchen','desks'].includes(area)
   span=[width,depth]
   target.set(x,area==='all'?1.65:1.45,z);rot=r;elev=e;zoom=k;dirty=true
 },reset(){this.focus('all')}}
}
