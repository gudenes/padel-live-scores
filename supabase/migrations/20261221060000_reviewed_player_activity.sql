-- Only the reviewed projection is available to the existing read-only sports role.
-- Run in a transaction. The sports_mcp schema and reader are prerequisites.
CREATE SCHEMA activity_review;
REVOKE ALL ON SCHEMA activity_review FROM PUBLIC, anon, authenticated, sports_mcp_login, sports_mcp_reader;
CREATE TABLE activity_review.editions (
  season integer NOT NULL,
  edition_id integer NOT NULL,
  tournament_id uuid,
  tournament text NOT NULL,
  starts_on date NOT NULL,
  tour text NOT NULL,
  tier text NOT NULL,
  source_url text,
  PRIMARY KEY (season, edition_id),
  CHECK (extract(year from starts_on) = season)
);
CREATE TABLE activity_review.profiles (
  season integer NOT NULL,
  profile_id integer NOT NULL,
  player_id uuid NOT NULL,
  player text NOT NULL,
  category text NOT NULL CHECK (category IN ('men','women')),
  country text,
  verified_fip_id text,
  activity_url text,
  PRIMARY KEY (season,profile_id),
  UNIQUE (season,player_id),
  UNIQUE (season,verified_fip_id)
);
CREATE TABLE activity_review.player_links (
  season integer NOT NULL,
  player_id uuid NOT NULL,
  profile_id integer NOT NULL,
  PRIMARY KEY (season,player_id),
  FOREIGN KEY (season,profile_id) REFERENCES activity_review.profiles
);
CREATE TABLE activity_review.decisions (
  season integer NOT NULL,
  profile_id integer NOT NULL,
  edition_id integer NOT NULL,
  basis text NOT NULL CHECK (basis IN ('scored_match','scored_draw','fip_result','fip_activity','walkover_only','no_play','replacement')),
  source_url text,
  counted boolean GENERATED ALWAYS AS (basis IN ('scored_match','scored_draw','fip_result','fip_activity')) STORED,
  PRIMARY KEY (season,profile_id,edition_id),
  FOREIGN KEY (season,profile_id) REFERENCES activity_review.profiles,
  FOREIGN KEY (season,edition_id) REFERENCES activity_review.editions
);
CREATE TABLE activity_review.reviews (
  season integer NOT NULL,
  match_id uuid NOT NULL,
  match_code text NOT NULL,
  decision text NOT NULL CHECK(decision IN ('played','retired','walkover','unconfirmed','no_play')),
  expected_status text NOT NULL,
  expected_winner integer,
  expected_ids uuid[] NOT NULL CHECK (cardinality(expected_ids)=4),
  reason text NOT NULL,
  source_url text,
  PRIMARY KEY (season,match_id)
);
CREATE TABLE activity_review.releases (
  season integer PRIMARY KEY,
  through_date date NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  CHECK (extract(year from through_date)=season)
);
REVOKE ALL ON ALL TABLES IN SCHEMA activity_review FROM PUBLIC, anon, authenticated, sports_mcp_login, sports_mcp_reader;

CREATE VIEW sports_mcp.player_tournament_decisions WITH (security_barrier=true) AS
SELECT d.season,r.through_date,r.published_at,d.profile_id,p.player_id,p.player,p.category,p.country,
       p.verified_fip_id,p.activity_url,d.edition_id,e.tournament_id,e.tournament,e.starts_on,e.tour,e.tier,
       d.counted,d.basis,d.source_url
FROM activity_review.decisions d
JOIN activity_review.releases r USING(season)
JOIN activity_review.editions e USING(season,edition_id)
JOIN activity_review.profiles p USING(season,profile_id)
WHERE e.starts_on <= r.through_date;

CREATE VIEW sports_mcp.player_tournament_starts WITH (security_barrier=true) AS
SELECT * FROM sports_mcp.player_tournament_decisions WHERE counted;

CREATE VIEW sports_mcp.player_tournament_totals WITH (security_barrier=true) AS
SELECT season,through_date,published_at,profile_id,player_id,player,category,country,verified_fip_id,
       count(*) AS tournaments,
       count(*) FILTER (WHERE tour='FIP Tour') AS fip_tour,
       count(*) FILTER (WHERE tour='Premier Padel') AS premier_padel
FROM sports_mcp.player_tournament_starts
GROUP BY season,through_date,published_at,profile_id,player_id,player,category,country,verified_fip_id;

CREATE VIEW sports_mcp.player_identity_links WITH (security_barrier=true) AS
SELECT l.season,r.through_date,l.player_id AS source_player_id,p.profile_id,p.player_id,p.player,
       p.verified_fip_id,p.activity_url,
       (p.verified_fip_id IS NOT NULL AND p.verified_fip_id IS DISTINCT FROM db.fip_id) AS code_conflict
FROM activity_review.player_links l
JOIN activity_review.profiles p USING(season,profile_id)
JOIN activity_review.releases r USING(season)
LEFT JOIN public.players db ON db.id=p.player_id;

CREATE VIEW sports_mcp.fip_match_reviews WITH (security_barrier=true) AS
SELECT v.season,r.through_date,v.match_id,v.match_code,v.decision,v.reason,v.source_url,
       v.expected_status,v.expected_winner,v.expected_ids[1] AS pair1_player1_id,v.expected_ids[2] AS pair1_player2_id,
       v.expected_ids[3] AS pair2_player1_id,v.expected_ids[4] AS pair2_player2_id,
       (m.id IS NULL OR v.expected_status IS DISTINCT FROM m.status OR v.expected_winner IS DISTINCT FROM m.winner_pair
        OR v.expected_ids IS DISTINCT FROM ARRAY[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id]) AS source_changed
FROM activity_review.reviews v JOIN activity_review.releases r USING(season)
LEFT JOIN public.matches m ON m.id=v.match_id;

-- Fresh score evidence is visible immediately. A candidate is not an approved start.
-- Never use the entry list, unplayed walkovers or byes to construct candidates.
CREATE VIEW sports_mcp.tournament_start_candidates WITH (security_barrier=true) AS
SELECT extract(year FROM t.starts_at AT TIME ZONE 'UTC')::integer AS season,t.id AS tournament_id,t.name AS tournament,
       m.id AS match_id,m.widget_id_composite AS match_code,m.status,l.player_id AS source_player_id,
       coalesce(p.player_id,l.player_id) AS player_id,m.category
FROM public.matches m JOIN public.tournaments t ON t.id=m.tournament_id
CROSS JOIN LATERAL unnest(ARRAY[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id]) l(player_id)
JOIN public.players db ON db.id=l.player_id AND db.category=m.category
LEFT JOIN sports_mcp.player_identity_links p ON p.source_player_id=l.player_id AND p.season=extract(year FROM t.starts_at AT TIME ZONE 'UTC')
WHERE m.status IN ('finished','retired') AND m.widget_id_composite LIKE 'FIP-%'
  AND m.pair1_player1_id<>m.pair1_player2_id AND m.pair2_player1_id<>m.pair2_player2_id
  AND m.pair1_player1_id NOT IN (m.pair2_player1_id,m.pair2_player2_id)
  AND m.pair1_player2_id NOT IN (m.pair2_player1_id,m.pair2_player2_id)
  AND EXISTS (SELECT 1 FROM public.sets s WHERE s.match_id=m.id AND (s.pair1_games>0 OR s.pair2_games>0))
  AND NOT EXISTS (SELECT 1 FROM activity_review.reviews a WHERE a.match_id=m.id AND a.decision NOT IN ('played','retired'));
GRANT SELECT ON sports_mcp.player_tournament_decisions,sports_mcp.player_tournament_starts,
  sports_mcp.player_tournament_totals,sports_mcp.player_identity_links,
  sports_mcp.fip_match_reviews,sports_mcp.tournament_start_candidates TO sports_mcp_reader;
