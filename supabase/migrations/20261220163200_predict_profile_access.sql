-- Keep the existing app profile + feature flag gate (public Predict launch #840).
-- Only trusted server code may pass an identity. Do not issue legacy invitations.
begin;
set local lock_timeout = '2s';
CREATE OR REPLACE FUNCTION public.play_shop_update(p_user uuid,p_season uuid,p_action text DEFAULT 'read',p_item text DEFAULT NULL,p_avatar text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_item play_shop_catalog%ROWTYPE; v_balance integer; v_wins integer; v_avatar text; v_equipped jsonb; v_owned jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user) THEN RAISE EXCEPTION 'not_found'; END IF;
 -- Same wallet lock used by market trades and settlement.
 SELECT balance INTO v_balance FROM user_guaca_balance WHERE user_id=p_user AND season_id=p_season FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'wallet_unavailable'; END IF;
 INSERT INTO play_wardrobes(user_id) VALUES(p_user) ON CONFLICT DO NOTHING;
 SELECT avatar,equipped INTO v_avatar,v_equipped FROM play_wardrobes WHERE user_id=p_user FOR UPDATE;
 SELECT count(*) INTO v_wins FROM market_positions pos JOIN markets m ON m.id=pos.market_id
 JOIN market_payouts payout ON payout.market_id=m.id AND payout.user_id=pos.user_id
 WHERE pos.user_id=p_user AND m.status='settled' AND m.settled_at IS NOT NULL
 AND m.settlement_revision=payout.revision AND pos.cost_basis>0 AND payout.yes_paid+payout.no_paid>pos.cost_basis;
 IF p_action IN ('buy','equip') THEN
  SELECT * INTO v_item FROM play_shop_catalog WHERE id=p_item;
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid_item'; END IF;
  IF v_item.price>0 AND NOT EXISTS(SELECT 1 FROM play_cosmetic_purchases WHERE user_id=p_user AND item_id=p_item) THEN
   IF p_action='equip' THEN RAISE EXCEPTION 'not_owned'; END IF;
   IF v_wins<v_item.wins THEN RAISE EXCEPTION 'performance_locked'; END IF;
   IF v_balance<v_item.price THEN RAISE EXCEPTION 'insufficient_balance'; END IF;
   UPDATE user_guaca_balance SET balance=balance-v_item.price,updated_at=now() WHERE user_id=p_user AND season_id=p_season RETURNING balance INTO v_balance;
   INSERT INTO guaca_ledger(user_id,season_id,kind,amount,memo) VALUES(p_user,p_season,'cosmetic',-v_item.price,p_item);
   INSERT INTO play_cosmetic_purchases(user_id,item_id,season_id,price) VALUES(p_user,p_item,p_season,v_item.price);
  END IF;
  v_equipped=jsonb_set(v_equipped,ARRAY[v_item.slot],to_jsonb(p_item));
 ELSIF p_action='avatar' THEN
  IF p_avatar !~ '^face-(0[1-9]|10)$' THEN
   IF p_avatar !~ '^custom:[a-f0-9-]{36}$' OR NOT EXISTS(
    SELECT 1 FROM storage.objects WHERE bucket_id='play-avatars' AND name=p_user::text||'/'||substring(p_avatar from 8)||'.png'
   ) THEN RAISE EXCEPTION 'invalid_avatar'; END IF;
  END IF;
  IF p_avatar IS NULL THEN RAISE EXCEPTION 'invalid_avatar'; END IF;
  v_avatar=p_avatar;
 ELSIF p_action='remove_sticker' THEN v_equipped=v_equipped-'sticker';
 ELSIF p_action<>'read' THEN RAISE EXCEPTION 'invalid_action';
 END IF;
 UPDATE play_wardrobes SET avatar=v_avatar,equipped=v_equipped,updated_at=now() WHERE user_id=p_user;
 SELECT coalesce(jsonb_agg(id),'[]') INTO v_owned FROM play_shop_catalog c WHERE c.price=0 OR EXISTS(SELECT 1 FROM play_cosmetic_purchases p WHERE p.user_id=p_user AND p.item_id=c.id);
 RETURN jsonb_build_object('balance',v_balance,'owned',v_owned,'equipped',v_equipped,'avatar',v_avatar,'wins',v_wins);
END $$;
REVOKE ALL ON FUNCTION public.play_shop_update(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.play_shop_update(uuid,uuid,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.play_wallet_changes(p_user uuid,p_season uuid,p_ack uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE current_balance integer; seen play_wallet_seen%ROWTYPE;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user) THEN RAISE EXCEPTION 'not_found'; END IF;
 SELECT balance INTO current_balance FROM user_guaca_balance WHERE user_id=p_user AND season_id=p_season FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('change',NULL); END IF;
 INSERT INTO play_wallet_seen(user_id,season_id,balance) VALUES(p_user,p_season,current_balance) ON CONFLICT DO NOTHING;
 SELECT * INTO seen FROM play_wallet_seen WHERE user_id=p_user AND season_id=p_season FOR UPDATE;
 IF p_ack IS NOT NULL THEN
  IF seen.pending_id=p_ack THEN
   UPDATE play_wallet_seen SET balance=pending_balance,pending_id=NULL,pending_balance=NULL WHERE user_id=p_user AND season_id=p_season;
  END IF;
  RETURN jsonb_build_object('acknowledged',seen.pending_id=p_ack);
 END IF;
 IF seen.pending_id IS NULL AND seen.balance<>current_balance THEN
  UPDATE play_wallet_seen SET pending_id=gen_random_uuid(),pending_balance=current_balance WHERE user_id=p_user AND season_id=p_season RETURNING * INTO seen;
 END IF;
 RETURN jsonb_build_object('change',CASE WHEN seen.pending_id IS NULL THEN NULL ELSE jsonb_build_object('id',seen.pending_id,'from',seen.balance,'to',seen.pending_balance) END);
END $$;
REVOKE ALL ON FUNCTION public.play_wallet_changes(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.play_wallet_changes(uuid,uuid,uuid) TO service_role;

notify pgrst, 'reload schema';
commit;
