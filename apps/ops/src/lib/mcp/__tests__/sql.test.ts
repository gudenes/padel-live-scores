import {describe,it,expect} from 'vitest'
import {validateSportsSql} from '../sql'
const tables=new Set(['players','matches','sets'])
describe('sports SQL boundary',()=>{
 it.each([
  "SELECT p.name,count(*) FROM players p JOIN matches m ON m.pair1_player1_id=p.id GROUP BY p.name ORDER BY count(*) DESC LIMIT 20 OFFSET 20",
  "SELECT * FROM matches WHERE id IN (SELECT match_id FROM sets WHERE pair1_games > 6)",
  "SELECT round(avg(ranking)::numeric,2) FROM players",
  "SELECT (stats->>'winners')::integer FROM matches",
 ])('accepts bounded analytics: %s',sql=>expect(validateSportsSql(sql,tables)).toContain('SELECT'))
 it.each([
  'DELETE FROM players','SELECT * FROM users','SELECT * FROM public.players',
  'SELECT * FROM pg_catalog.pg_authid','SELECT * FROM information_schema.columns',
  'SELECT * FROM players; DROP TABLE players','SELECT pg_sleep(10)',
  "SELECT set_config('transaction_read_only','off',true)",
  "SELECT dblink('secret','select * from users')",'SELECT * INTO stolen FROM players',
  'SELECT * FROM players FOR UPDATE','WITH stolen AS (DELETE FROM players RETURNING *) SELECT * FROM stolen',
  'SELECT * FROM players UNION SELECT * FROM users','SELECT current_setting(\'DATABASE_URL\')',
  'SELECT * FROM players p JOIN users u ON true','SELECT public.lower(name) FROM players',
  'SELECT * FROM players WHERE EXISTS (SELECT * FROM users)',
  'SELECT count(*) OVER () FROM players','SELECT CAST(id AS regclass) FROM players',
  'SELECT * FROM generate_series(1,100000000)',
 ])('rejects escape: %s',sql=>expect(()=>validateSportsSql(sql,tables)).toThrow())
})
