import type {SpeedSample} from './movement-series';
import {normalizeShotPosition} from '../lab-vision/shot-map';
import type {SprintEvent} from './sprint-events';

export type CourtWindow={start:number;end:number};
export function mergeCourtWindows(points:{start:number|null;end:number|null}[]):CourtWindow[]{
 const sorted=points.flatMap(p=>p.start!==null&&p.end!==null&&Number.isFinite(p.start)&&Number.isFinite(p.end)&&p.end>p.start?[{start:p.start,end:p.end}]:[]).sort((a,b)=>a.start-b.start);
 const windows:CourtWindow[]=[];
 for(const w of sorted){const last=windows.at(-1);if(last&&w.start<=last.end)last.end=Math.max(last.end,w.end);else windows.push({...w});}
 return windows;
}

/** Time-weighted occupancy from saved observed dwell cells, never sample counts.
 * One-second samples must fit completely inside a selected rally window. */
export function courtOccupancy(data:Record<string,SpeedSample[]>|null,keys:string[],windows:CourtWindow[]){
 const cells=Array.from({length:25},(_,i)=>({x:i%5,y:Math.floor(i/5),seconds:0,percent:0}));
 const zones=[0,0,0]; // Back glass 0–3 m; transition 3–5 m; net 5–10 m.
 let seconds=0;
 for(const key of new Set(keys))for(const s of data?.[key]??[]){
  if(!windows.some(w=>s.time-s.duration>=w.start-.0001&&s.time<=w.end+.0001))continue;
  for(const [cell,dwell] of Object.entries(s.heat??{})){
   const [x,y]=cell.split(',').map(Number);
   if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>=10||y<0||y>=20||!Number.isFinite(dwell)||dwell<=0)continue;
   const [nx,ny]=normalizeShotPosition([x+.5,y+.5]);
   cells[Math.floor(ny/2)*5+Math.floor(nx/2)].seconds+=dwell;
   zones[ny<3?0:ny<5?1:2]+=dwell;seconds+=dwell;
  }
 }
 for(const c of cells)c.percent=seconds?c.seconds/seconds*100:0;
 const possible=windows.reduce((sum,w)=>sum+w.end-w.start,0)*new Set(keys).size;
 return {cells,seconds,possible,coverage:possible?Math.min(100,seconds/possible*100):0,zones:zones.map(s=>({seconds:s,percent:seconds?s/seconds*100:0}))};
}

/** Both endpoints must belong to one court end; never draw a cross-cut arrow. */
export function normalizedSprint(s:SprintEvent){
 if([s.from,s.to].some(p=>p.length!==2||!p.every(Number.isFinite)||p[0]<0||p[0]>10||p[1]<0||p[1]>20)||(s.from[1]>10)!==(s.to[1]>10))return null;
 return {...s,from:normalizeShotPosition(s.from),to:normalizeShotPosition(s.to)};
}
