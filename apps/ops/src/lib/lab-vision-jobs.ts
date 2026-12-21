import {sameRoster} from './scouting/tracking-roster'
import {validLandmarks} from './scouting/court-landmarks'
import {validCourt,validPoints,type VideoSetup} from './scouting/video-setup'
export async function jobBody(req:Request,max=160000){
 const reader=req.body?.getReader();if(!reader)throw Error('JSON required.');let n=0,text='';const dec=new TextDecoder();
 for(;;){const r=await reader.read();if(r.done)break;n+=r.value.byteLength;if(n>max){await reader.cancel();throw Error('Request too large.')}text+=dec.decode(r.value,{stream:true})}
 return JSON.parse(text+dec.decode())
}
// Read the upload and its authoritative roster together, independently of client-provided labels.
export const uploadWithRoster = `select v.*,
  case when v.match_kind='canonical' then
    (select array[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id]::text[]
     from public.matches m where m.id=v.match_id)
  when v.match_kind='manual' then
    (select array(select p->>'id' from jsonb_array_elements(m.players) with ordinality as x(p,i) order by i)
     from public.operator_manual_scouting_matches m where m.id=v.match_id)
  end as roster_ids
  from public.match_video_uploads v where v.id=$1 and v.owner_user_id=$2`

export function validateJobSetup(s:VideoSetup,video:{file_name:string;byte_size:number;duration_seconds:number;roster_ids:string[]}){
 if(s?.landmarks!==undefined&&!validLandmarks(s.landmarks))throw Error('Invalid additional court references.')
 if(!s||s.version!==1||s.confirmed!==true||!validPoints(s.points)||s.points.some(p=>!p)||!validCourt(s.points))throw Error('Confirm all court, net and player markers in video setup first.')
 if(!Array.isArray(s.playerNames)||s.playerNames.length!==4||new Set(s.playerNames).size!==4||s.playerNames.some(n=>typeof n!=='string'||!n.trim()||n.length>100)||!Array.isArray(s.identities)||s.identities.length!==4||new Set(s.identities).size!==4)throw Error('Confirm four different player identities.')
 // The wizard stores roster indices; older saved setups already contain names.
 const identities=s.identities.every(n=>typeof n==='string'&&/^[0-3]$/.test(n))?s.identities.map(n=>s.playerNames[Number(n)]):s.identities;
 if(identities.some(n=>!s.playerNames.includes(n))||new Set(identities).size!==4)throw Error('Confirm four different player identities.');
 if(s.file?.name!==video.file_name||s.file?.size!==Number(video.byte_size))throw Error('Setup belongs to a different video. Prepare the uploaded file first.')
 if(!sameRoster(s.playerIds,video.roster_ids))throw Error('Review court & players and confirm all four players against the current match roster.')
 if(!['broadcast','fixed'].includes(s.recording))throw Error('Choose broadcast or static recording.')
 if(![s.duration,s.matchStart,s.calibrationTime,s.offset].every(Number.isFinite)||s.matchStart<0||s.matchStart>=video.duration_seconds||s.calibrationTime<0||s.calibrationTime>=video.duration_seconds||Math.abs(s.duration-video.duration_seconds)>2)throw Error('Invalid video timing.')
 if(s.scoutingAnchor){const a=s.scoutingAnchor;if(!/^[0-9a-f-]{36}$/i.test(a.rallyId)||![a.sourceTime,a.videoTime].every(Number.isFinite)||a.sourceTime<0||a.videoTime<0||a.videoTime>=video.duration_seconds||Math.abs(a.sourceTime-a.videoTime-s.offset)>.001)throw Error('Invalid scouting alignment anchor.')}
 return {...s,identities}
}
export const jobJson=(b:unknown,status=200)=>Response.json(b,{status,headers:{'Cache-Control':'no-store'}})
