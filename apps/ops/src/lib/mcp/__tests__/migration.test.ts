import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {it,expect} from 'vitest'
const migration=readFileSync(new URL('../../../../../../supabase/migrations/20261128230000_sports_mcp.sql',import.meta.url),'utf8')
it('enforces sports-only SELECT at the database layer and freezes future columns',async()=>{
 const db=new PGlite()
 try{
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE TABLE public.users(id uuid PRIMARY KEY,email text,password_hash text);
   INSERT INTO public.users VALUES('00000000-0000-0000-0000-000000000001','private@example.test','secret');`)
  const list=migration.split('FOREACH relation_name IN ARRAY ARRAY[')[1].split('] LOOP')[0]
  const names=[...list.matchAll(/'([a-z_]+)'/g)].map(m=>m[1])
  for(const name of names)await db.exec(`CREATE TABLE public.${name}(id int,name text,user_id uuid,notes text); INSERT INTO public.${name}(id,name,notes) VALUES(1,'Sports data','Private note');`)
  await db.exec(`ALTER TABLE public.operator_video_scouting_sessions ADD COLUMN document jsonb;
   UPDATE public.operator_video_scouting_sessions SET document='{"setup":{"videoSourceUrl":"https://private.test?token=secret","names":["Player"]},"rallies":[]}'::jsonb;`)
  await db.exec(migration)
  await db.exec('ALTER TABLE public.players ADD COLUMN future_secret text; SET ROLE sports_mcp_reader')
  expect((await db.query('SELECT * FROM sports_mcp.players')).rows).toEqual([{id:1,name:'Sports data'}])
  expect((await db.query('SELECT document FROM sports_mcp.operator_video_scouting_sessions')).rows).toEqual([{document:{setup:{names:['Player']},rallies:[]}}])
  for(const sql of ['SELECT * FROM public.users','SELECT * FROM public.sports_mcp_grants','SELECT * FROM public.players',"UPDATE sports_mcp.players SET name='changed'",'DELETE FROM sports_mcp.players',"INSERT INTO sports_mcp.players(id,name) VALUES(2,'changed')",'CREATE TABLE sports_mcp.stolen(id int)'])await expect(db.exec(sql)).rejects.toThrow(/permission denied/)
  await db.exec('RESET ROLE; SET ROLE anon')
  await expect(db.query('SELECT * FROM sports_mcp.players')).rejects.toThrow(/permission denied/)
  await db.exec('RESET ROLE; SET ROLE sports_mcp_login; SET ROLE sports_mcp_reader; BEGIN READ ONLY')
  await expect(db.exec("UPDATE sports_mcp.players SET name='changed'")).rejects.toThrow()
  await db.exec('ROLLBACK; RESET ROLE')
  expect((await db.query('SELECT name FROM public.players')).rows).toEqual([{name:'Sports data'}])
 }finally{await db.close()}
},30000)
