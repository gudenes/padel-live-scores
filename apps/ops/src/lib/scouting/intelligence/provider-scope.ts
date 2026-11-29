import {createHmac,timingSafeEqual} from 'node:crypto'
export type ProviderScope={v:1;aud:string;iss:string;iat:number;exp:number;nonce:string;actor:string;organization:string;team:string;year:string;players:{id:string;matches:string[]}[]}
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)
export function verifyProviderScope(body:string,signature:string|null,secret:string,now=Math.floor(Date.now()/1000)):ProviderScope{
 if(secret.length<32||body.length>65536||!signature||! /^[a-f0-9]{64}$/.test(signature))throw Error('Invalid provider authorization')
 if(!timingSafeEqual(Buffer.from(signature,'hex'),createHmac('sha256',secret).update(body).digest()))throw Error('Invalid provider authorization')
 const s=JSON.parse(body)
 if(s.v!==1||s.aud!=='padelnachos-player-provider'||s.iss!=='vision-hub'||!Number.isInteger(s.iat)||!Number.isInteger(s.exp)||s.iat>now+3||s.exp<=now||s.exp-s.iat>20||s.exp<=s.iat||!uuid(s.nonce)||typeof s.actor!=='string'||!s.actor||s.actor.length>200||!uuid(s.organization)||!uuid(s.team)||!/^20\d{2}$/.test(s.year))throw Error('Invalid scope')
 if(!Array.isArray(s.players)||!s.players.length||s.players.length>12||s.players.some((p:ProviderScope['players'][number])=>!p||!uuid(p.id)||!Array.isArray(p.matches)||p.matches.some(id=>!uuid(id))||new Set(p.matches).size!==p.matches.length)||new Set(s.players.map((p:ProviderScope['players'][number])=>p.id)).size!==s.players.length||s.players.reduce((n:number,p:ProviderScope['players'][number])=>n+p.matches.length,0)>500)throw Error('Invalid scope')
 return s
}
