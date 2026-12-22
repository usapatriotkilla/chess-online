UPDATE public.chess_arena_rewards
SET reward_coins = CASE id
  WHEN 'arena_600' THEN 50
  WHEN 'arena_800' THEN 75
  WHEN 'arena_1000' THEN 100
  WHEN 'arena_1250' THEN 125
  WHEN 'arena_1500' THEN 150
  WHEN 'arena_1800' THEN 200
  WHEN 'arena_2200' THEN 250
  WHEN 'arena_2700' THEN 350
END
WHERE id IN (
  'arena_600',
  'arena_800',
  'arena_1000',
  'arena_1250',
  'arena_1500',
  'arena_1800',
  'arena_2200',
  'arena_2700'
);

UPDATE public.puzzles
SET reward_coins = CASE
  WHEN difficulty <= 1 THEN 20
  WHEN difficulty <= 2 THEN 30
  WHEN difficulty <= 3 THEN 40
  ELSE 50
END;

UPDATE public.chess_season_events
SET reward_coins = 150
WHERE id = 'winter-puzzle-marathon';

CREATE TABLE IF NOT EXISTS public.chess_rating_milestones (
  rating_threshold integer PRIMARY KEY CHECK (
    rating_threshold BETWEEN 600 AND 3000
    AND rating_threshold % 100 = 0
  ),
  reward_coins integer NOT NULL CHECK (reward_coins >= 0)
);

INSERT INTO public.chess_rating_milestones (rating_threshold, reward_coins)
SELECT thresholds.rating_threshold, 25
FROM generate_series(600, 3000, 100) AS thresholds(rating_threshold)
ON CONFLICT (rating_threshold) DO UPDATE
SET reward_coins = EXCLUDED.reward_coins;

CREATE TABLE IF NOT EXISTS public.chess_user_rating_milestones (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating_threshold integer NOT NULL
    REFERENCES public.chess_rating_milestones(rating_threshold),
  reward_coins integer NOT NULL CHECK (reward_coins >= 0),
  match_id uuid NOT NULL REFERENCES public.chess_matches(id) ON DELETE CASCADE,
  awarded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, rating_threshold)
);

CREATE TABLE IF NOT EXISTS public.chess_match_coin_rewards (
  match_id uuid NOT NULL REFERENCES public.chess_matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  win_coins integer NOT NULL DEFAULT 0 CHECK (win_coins >= 0),
  milestone_coins integer NOT NULL DEFAULT 0 CHECK (milestone_coins >= 0),
  awarded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, user_id)
);

CREATE INDEX IF NOT EXISTS chess_match_coin_rewards_daily_wins_idx
  ON public.chess_match_coin_rewards (user_id, awarded_at)
  WHERE win_coins > 0;

CREATE TABLE IF NOT EXISTS public.chess_admin_adjustment_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id uuid NOT NULL REFERENCES auth.users(id),
  target_user_id uuid NOT NULL REFERENCES auth.users(id),
  reason text NOT NULL,
  coin_delta integer NOT NULL,
  rating_delta integer NOT NULL,
  coins_before integer NOT NULL,
  coins_after integer NOT NULL,
  rating_before integer NOT NULL,
  rating_after integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.chess_rating_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_user_rating_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_match_coin_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_admin_adjustment_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Players can view rating milestones"
  ON public.chess_rating_milestones;
CREATE POLICY "Players can view rating milestones"
  ON public.chess_rating_milestones
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Players can view their rating milestone rewards"
  ON public.chess_user_rating_milestones;
CREATE POLICY "Players can view their rating milestone rewards"
  ON public.chess_user_rating_milestones
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.chess_rating_milestones,
  public.chess_user_rating_milestones,
  public.chess_match_coin_rewards,
  public.chess_admin_adjustment_audit
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.chess_rating_milestones,
  public.chess_user_rating_milestones
TO authenticated;

DO $bootstrap_admin$
DECLARE
  v_admin_ids uuid[];
  v_admin_id uuid;
BEGIN
  SELECT array_agg(p.id)
  INTO v_admin_ids
  FROM public.profiles AS p
  WHERE lower(p.username) = 'admin';

  IF coalesce(array_length(v_admin_ids, 1), 0) <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one existing ADMIN profile to bootstrap the admin panel.';
  END IF;

  v_admin_id := v_admin_ids[1];

  UPDATE auth.users
  SET raw_app_meta_data =
    coalesce(raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('is_chess_admin', true)
  WHERE id = v_admin_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The ADMIN profile is not linked to an auth user.';
  END IF;
END;
$bootstrap_admin$;

CREATE OR REPLACE FUNCTION public.is_chess_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users AS u
    WHERE u.id = auth.uid()
      AND u.raw_app_meta_data ->> 'is_chess_admin' = 'true'
  );
$$;

CREATE OR REPLACE FUNCTION public.admin_list_chess_players(
  p_query text DEFAULT '',
  p_limit integer DEFAULT 40
)
RETURNS TABLE (
  user_id uuid,
  username text,
  rating integer,
  coins integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_query text := lower(trim(coalesce(p_query, '')));
  v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 50);
BEGIN
  IF NOT public.is_chess_admin() THEN
    RAISE EXCEPTION 'Недостаточно прав для просмотра игроков.';
  END IF;

  IF char_length(v_query) > 40 THEN
    RAISE EXCEPTION 'Поисковый запрос слишком длинный.';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.username,
    coalesce(p.rating, 500),
    coalesce(p.coins, 0)
  FROM public.profiles AS p
  WHERE v_query = ''
     OR position(v_query IN lower(p.username)) > 0
  ORDER BY lower(p.username)
  LIMIT v_limit;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_adjust_chess_player(
  p_target_user uuid,
  p_coin_delta integer,
  p_rating_delta integer,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_coin_delta integer := coalesce(p_coin_delta, 0);
  v_rating_delta integer := coalesce(p_rating_delta, 0);
  v_reason text := trim(coalesce(p_reason, ''));
  v_username text;
  v_coins_before integer;
  v_coins_after bigint;
  v_rating_before integer;
  v_rating_after integer;
BEGIN
  IF NOT public.is_chess_admin() THEN
    RAISE EXCEPTION 'Недостаточно прав для изменения баланса игрока.';
  END IF;

  IF p_target_user IS NULL THEN
    RAISE EXCEPTION 'Выбери игрока.';
  END IF;

  IF v_coin_delta = 0 AND v_rating_delta = 0 THEN
    RAISE EXCEPTION 'Укажи изменение монет или рейтинга.';
  END IF;

  IF v_coin_delta < -100000 OR v_coin_delta > 100000
     OR v_rating_delta < -3000 OR v_rating_delta > 3000 THEN
    RAISE EXCEPTION 'Слишком большое изменение.';
  END IF;

  IF char_length(v_reason) < 3 OR char_length(v_reason) > 200 THEN
    RAISE EXCEPTION 'Причина должна содержать от 3 до 200 символов.';
  END IF;

  SELECT
    p.username,
    coalesce(p.coins, 0),
    coalesce(p.rating, 500)
  INTO v_username, v_coins_before, v_rating_before
  FROM public.profiles AS p
  WHERE p.id = p_target_user
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Профиль игрока не найден.';
  END IF;

  v_coins_after := v_coins_before::bigint + v_coin_delta;
  IF v_coins_after < 0 OR v_coins_after > 2147483647 THEN
    RAISE EXCEPTION 'Баланс монет должен оставаться от 0 до 2147483647.';
  END IF;

  v_rating_after := least(3000, greatest(0, v_rating_before + v_rating_delta));

  UPDATE public.profiles
  SET coins = v_coins_after::integer,
      rating = v_rating_after
  WHERE id = p_target_user;

  INSERT INTO public.chess_admin_adjustment_audit (
    admin_id,
    target_user_id,
    reason,
    coin_delta,
    rating_delta,
    coins_before,
    coins_after,
    rating_before,
    rating_after
  )
  VALUES (
    v_admin_id,
    p_target_user,
    v_reason,
    v_coins_after::integer - v_coins_before,
    v_rating_after - v_rating_before,
    v_coins_before,
    v_coins_after::integer,
    v_rating_before,
    v_rating_after
  );

  RETURN jsonb_build_object(
    'user_id', p_target_user,
    'username', v_username,
    'coins', v_coins_after,
    'rating', v_rating_after,
    'coin_delta', v_coins_after - v_coins_before,
    'rating_delta', v_rating_after - v_rating_before
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_chess_match_economy_rewards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_player record;
  v_milestone record;
  v_win_coins integer;
  v_milestone_coins integer;
  v_daily_wins integer;
  v_total_coins integer;
  v_day_start timestamptz :=
    date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
BEGIN
  FOR v_player IN
    SELECT player.user_id, player.rating_before, player.rating_after,
      player.is_winner
    FROM (
      VALUES
        (
          NEW.white_player,
          NEW.white_rating_before,
          NEW.white_rating_after,
          NEW.result = 'white_win'
        ),
        (
          NEW.black_player,
          NEW.black_rating_before,
          NEW.black_rating_after,
          NEW.result = 'black_win'
        )
    ) AS player(user_id, rating_before, rating_after, is_winner)
  LOOP
    v_win_coins := 0;
    v_milestone_coins := 0;

    IF v_player.is_winner THEN
      SELECT count(*)::integer
      INTO v_daily_wins
      FROM public.chess_match_coin_rewards AS rewards
      WHERE rewards.user_id = v_player.user_id
        AND rewards.win_coins > 0
        AND rewards.awarded_at >= v_day_start;

      IF v_daily_wins < 5 THEN
        v_win_coins := 25;
      END IF;
    END IF;

    IF v_player.rating_after > v_player.rating_before THEN
      FOR v_milestone IN
        SELECT milestones.rating_threshold, milestones.reward_coins
        FROM public.chess_rating_milestones AS milestones
        WHERE milestones.rating_threshold > v_player.rating_before
          AND milestones.rating_threshold <= v_player.rating_after
        ORDER BY milestones.rating_threshold
      LOOP
        INSERT INTO public.chess_user_rating_milestones (
          user_id,
          rating_threshold,
          reward_coins,
          match_id
        )
        VALUES (
          v_player.user_id,
          v_milestone.rating_threshold,
          v_milestone.reward_coins,
          NEW.id
        )
        ON CONFLICT (user_id, rating_threshold) DO NOTHING;

        IF FOUND THEN
          v_milestone_coins := v_milestone_coins + v_milestone.reward_coins;
        END IF;
      END LOOP;
    END IF;

    v_total_coins := v_win_coins + v_milestone_coins;

    IF v_total_coins > 0 THEN
      UPDATE public.profiles
      SET coins = coalesce(coins, 0) + v_total_coins
      WHERE id = v_player.user_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Не удалось начислить награду игроку.';
      END IF;

      INSERT INTO public.chess_match_coin_rewards (
        match_id,
        user_id,
        win_coins,
        milestone_coins
      )
      VALUES (
        NEW.id,
        v_player.user_id,
        v_win_coins,
        v_milestone_coins
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS chess_match_economy_rewards
  ON public.chess_matches;
CREATE TRIGGER chess_match_economy_rewards
AFTER INSERT ON public.chess_matches
FOR EACH ROW
EXECUTE FUNCTION public.apply_chess_match_economy_rewards();

CREATE OR REPLACE FUNCTION public.record_chess_result(
  p_match_id uuid,
  p_room_id text,
  p_white_player uuid,
  p_black_player uuid,
  p_result text,
  p_reason text,
  p_time_control text,
  p_pgn text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_existing public.chess_matches%ROWTYPE;
  v_white_rating integer;
  v_black_rating integer;
  v_white_after integer;
  v_black_after integer;
  v_white_delta integer;
  v_black_delta integer;
  v_white_score numeric;
  v_expected_white numeric;
  v_white_win_coins integer := 0;
  v_black_win_coins integer := 0;
  v_white_milestone_coins integer := 0;
  v_black_milestone_coins integer := 0;
  v_white_coins_after integer;
  v_black_coins_after integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Недостаточно прав для записи результата партии.';
  END IF;

  IF p_match_id IS NULL
     OR p_white_player IS NULL
     OR p_black_player IS NULL
     OR p_white_player = p_black_player THEN
    RAISE EXCEPTION 'Некорректные участники или идентификатор партии.';
  END IF;

  IF p_result IS NULL
     OR p_result NOT IN ('white_win', 'black_win', 'draw') THEN
    RAISE EXCEPTION 'Некорректный результат партии.';
  END IF;

  IF p_reason IS NULL OR char_length(p_reason) > 40 THEN
    RAISE EXCEPTION 'Некорректная причина завершения партии.';
  END IF;

  IF p_room_id IS NULL
     OR char_length(p_room_id) < 1
     OR char_length(p_room_id) > 32 THEN
    RAISE EXCEPTION 'Некорректный номер комнаты.';
  END IF;

  IF p_time_control IS NULL
     OR char_length(p_time_control) < 1
     OR char_length(p_time_control) > 32 THEN
    RAISE EXCEPTION 'Некорректный контроль времени.';
  END IF;

  IF char_length(coalesce(p_pgn, '')) > 50000 THEN
    RAISE EXCEPTION 'Запись партии слишком длинная.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_match_id::text, 0));

  SELECT *
  INTO v_existing
  FROM public.chess_matches
  WHERE id = p_match_id;

  IF FOUND THEN
    SELECT
      coalesce(sum(rewards.win_coins), 0)::integer,
      coalesce(sum(rewards.milestone_coins), 0)::integer
    INTO v_white_win_coins, v_white_milestone_coins
    FROM public.chess_match_coin_rewards AS rewards
    WHERE rewards.match_id = p_match_id
      AND rewards.user_id = p_white_player;

    SELECT
      coalesce(sum(rewards.win_coins), 0)::integer,
      coalesce(sum(rewards.milestone_coins), 0)::integer
    INTO v_black_win_coins, v_black_milestone_coins
    FROM public.chess_match_coin_rewards AS rewards
    WHERE rewards.match_id = p_match_id
      AND rewards.user_id = p_black_player;

    SELECT coalesce(p.coins, 0)
    INTO v_white_coins_after
    FROM public.profiles AS p
    WHERE p.id = p_white_player;

    SELECT coalesce(p.coins, 0)
    INTO v_black_coins_after
    FROM public.profiles AS p
    WHERE p.id = p_black_player;

    RETURN jsonb_build_object(
      'already_recorded', true,
      'white_rating_before', v_existing.white_rating_before,
      'black_rating_before', v_existing.black_rating_before,
      'white_rating_after', v_existing.white_rating_after,
      'black_rating_after', v_existing.black_rating_after,
      'white_rating_delta', v_existing.white_rating_delta,
      'black_rating_delta', v_existing.black_rating_delta,
      'white_win_coins', v_white_win_coins,
      'black_win_coins', v_black_win_coins,
      'white_milestone_coins', v_white_milestone_coins,
      'black_milestone_coins', v_black_milestone_coins,
      'white_coins_awarded', v_white_win_coins + v_white_milestone_coins,
      'black_coins_awarded', v_black_win_coins + v_black_milestone_coins,
      'white_coins_after', v_white_coins_after,
      'black_coins_after', v_black_coins_after
    );
  END IF;

  PERFORM 1
  FROM public.profiles AS p
  WHERE p.id IN (p_white_player, p_black_player)
  ORDER BY p.id
  FOR UPDATE;

  SELECT coalesce(p.rating, 500)
  INTO v_white_rating
  FROM public.profiles AS p
  WHERE p.id = p_white_player;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Профиль белых не найден.';
  END IF;

  SELECT coalesce(p.rating, 500)
  INTO v_black_rating
  FROM public.profiles AS p
  WHERE p.id = p_black_player;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Профиль чёрных не найден.';
  END IF;

  IF p_result = 'white_win' THEN
    v_white_score := 1;
  ELSIF p_result = 'black_win' THEN
    v_white_score := 0;
  ELSE
    v_white_score := 0.5;
  END IF;

  v_expected_white :=
    1::numeric
    / (
      1::numeric
      + power(
          10::numeric,
          (v_black_rating - v_white_rating)::numeric / 400
        )
    );

  v_white_delta := round(32 * (v_white_score - v_expected_white))::integer;

  v_white_after := least(3000, greatest(0, v_white_rating + v_white_delta));
  v_black_after := least(3000, greatest(0, v_black_rating - v_white_delta));
  v_white_delta := v_white_after - v_white_rating;
  v_black_delta := v_black_after - v_black_rating;

  UPDATE public.profiles
  SET rating = v_white_after
  WHERE id = p_white_player;

  UPDATE public.profiles
  SET rating = v_black_after
  WHERE id = p_black_player;

  INSERT INTO public.chess_matches (
    id,
    room_id,
    white_player,
    black_player,
    result,
    reason,
    time_control,
    pgn,
    white_rating_before,
    black_rating_before,
    white_rating_after,
    black_rating_after,
    white_rating_delta,
    black_rating_delta
  )
  VALUES (
    p_match_id,
    p_room_id,
    p_white_player,
    p_black_player,
    p_result,
    p_reason,
    p_time_control,
    coalesce(p_pgn, ''),
    v_white_rating,
    v_black_rating,
    v_white_after,
    v_black_after,
    v_white_delta,
    v_black_delta
  );

  SELECT
    coalesce(sum(rewards.win_coins), 0)::integer,
    coalesce(sum(rewards.milestone_coins), 0)::integer
  INTO v_white_win_coins, v_white_milestone_coins
  FROM public.chess_match_coin_rewards AS rewards
  WHERE rewards.match_id = p_match_id
    AND rewards.user_id = p_white_player;

  SELECT
    coalesce(sum(rewards.win_coins), 0)::integer,
    coalesce(sum(rewards.milestone_coins), 0)::integer
  INTO v_black_win_coins, v_black_milestone_coins
  FROM public.chess_match_coin_rewards AS rewards
  WHERE rewards.match_id = p_match_id
    AND rewards.user_id = p_black_player;

  SELECT coalesce(p.coins, 0)
  INTO v_white_coins_after
  FROM public.profiles AS p
  WHERE p.id = p_white_player;

  SELECT coalesce(p.coins, 0)
  INTO v_black_coins_after
  FROM public.profiles AS p
  WHERE p.id = p_black_player;

  RETURN jsonb_build_object(
    'already_recorded', false,
    'white_rating_before', v_white_rating,
    'black_rating_before', v_black_rating,
    'white_rating_after', v_white_after,
    'black_rating_after', v_black_after,
    'white_rating_delta', v_white_delta,
    'black_rating_delta', v_black_delta,
    'white_win_coins', v_white_win_coins,
    'black_win_coins', v_black_win_coins,
    'white_milestone_coins', v_white_milestone_coins,
    'black_milestone_coins', v_black_milestone_coins,
    'white_coins_awarded', v_white_win_coins + v_white_milestone_coins,
    'black_coins_awarded', v_black_win_coins + v_black_milestone_coins,
    'white_coins_after', v_white_coins_after,
    'black_coins_after', v_black_coins_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_chess_admin()
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_chess_players(text, integer)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_adjust_chess_player(uuid, integer, integer, text)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_chess_match_economy_rewards()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_chess_result(
  uuid,
  text,
  uuid,
  uuid,
  text,
  text,
  text,
  text
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_chess_admin()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_chess_players(text, integer)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_chess_player(uuid, integer, integer, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_chess_result(
  uuid,
  text,
  uuid,
  uuid,
  text,
  text,
  text,
  text
)
TO service_role;
