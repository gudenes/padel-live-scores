// Server-only call sites. Bind the verified Auth.js user ID as $1.
export const summarySql = `
  SELECT p.id, p.display_name, p.avatar_url, p.preferred_country,
    p.referral_code AS "referralCode",
    (SELECT count(*)::int FROM public.user_badges WHERE user_id = $1) AS "badgeCount",
    EXISTS(SELECT FROM public.feature_interest WHERE user_id = $1
           AND feature_key = 'padel_genius') AS "geniusInterest",
    json_build_object(
      'playerFollowCount', b.players,
      'tournamentFollowCount', b.tournaments,
      'matchBookmarkCount', b.matches,
      'articleClickCount', a.clicks,
      'videoPlayCount', a.plays,
      'shareCount', a.shares,
      'ratingCount', (SELECT count(*) FROM public.match_ratings WHERE user_id = $1),
      'referralCount', (SELECT count(*) FROM public.profiles WHERE referred_by = $1),
      'loginStreak', coalesce(p.login_streak, 0),
      'longestStreak', coalesce(p.longest_streak, 0)
    ) AS counts
  FROM public.profiles p
  CROSS JOIN (
    SELECT count(*) FILTER (WHERE bookmark_type = 'player') AS players,
           count(*) FILTER (WHERE bookmark_type = 'tournament') AS tournaments,
           count(*) FILTER (WHERE bookmark_type = 'match') AS matches
    FROM public.user_bookmarks WHERE user_id = $1
  ) b
  CROSS JOIN (
    SELECT count(*) FILTER (WHERE action = 'article_click') AS clicks,
           count(*) FILTER (WHERE action = 'video_play') AS plays,
           count(*) FILTER (WHERE action = 'share') AS shares
    FROM public.user_activity_log WHERE user_id = $1
  ) a
  WHERE p.id = $1
`

export const optInSql = `
  INSERT INTO public.feature_interest (user_id, feature_key)
  VALUES ($1, 'padel_genius') ON CONFLICT (user_id, feature_key) DO NOTHING
`

// A competing request may win. The subsequent summary reads the committed code.
export const assignCodeSql = `
  UPDATE public.profiles SET referral_code = $2 WHERE id = $1 AND referral_code IS NULL
`

export const inviterSql = `
  SELECT display_name, avatar_url FROM public.profiles
  WHERE referral_code = $1 AND id IS DISTINCT FROM $2::uuid
`
