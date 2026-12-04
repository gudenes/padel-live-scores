/** The roster preserves empty slots so a partial match cannot be certified from one player. */
export const trainingAnnotationsQuery = `
select a.payload,v.file_name,v.duration_seconds,v.match_id,j.id as source_job_id,j.video_id,
 m.category as match_category,t.id as tournament_id,t.name as tournament_name,t.level as tournament_level,
 roster.players as roster
from lab_vision_annotations a
join lab_vision_jobs j on j.id=a.job_id
join match_video_uploads v on v.id=j.video_id
left join matches m on v.match_kind='canonical' and m.id=v.match_id
left join tournaments t on t.id=m.tournament_id
left join operator_manual_scouting_matches pm on v.match_kind='manual' and pm.id=v.match_id
left join lateral (
 select jsonb_agg(jsonb_build_object('id',p.id,'category',p.category,'ranking',p.ranking) order by slot.n) as players
 from jsonb_array_elements(case
   when v.match_kind='manual' then coalesce(pm.players,'[]'::jsonb)
   when m.id is not null then jsonb_build_array(
     jsonb_build_object('id',m.pair1_player1_id),jsonb_build_object('id',m.pair1_player2_id),
     jsonb_build_object('id',m.pair2_player1_id),jsonb_build_object('id',m.pair2_player2_id))
   else '[]'::jsonb end) with ordinality as slot(player,n)
 left join players p on p.id=case
   when coalesce(slot.player->>'existingPlayerId',slot.player->>'id') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   then coalesce(slot.player->>'existingPlayerId',slot.player->>'id')::uuid else null end
) roster on true
order by a.created_at,a.id`
