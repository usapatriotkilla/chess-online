UPDATE public.chess_arena_rewards
SET min_rating = 334
WHERE id = 'arena_600';

UPDATE public.chess_arena_rewards
SET min_rating = 667
WHERE id = 'arena_800';

UPDATE public.chess_arena_rewards
SET min_rating = 1000
WHERE id = 'arena_1000';

UPDATE public.chess_arena_rewards
SET min_rating = 1334
WHERE id = 'arena_1250';

UPDATE public.chess_arena_rewards
SET min_rating = 1667
WHERE id = 'arena_1500';

UPDATE public.chess_arena_rewards
SET min_rating = 2000
WHERE id = 'arena_1800';

UPDATE public.chess_arena_rewards
SET min_rating = 2334
WHERE id = 'arena_2200';

UPDATE public.chess_arena_rewards
SET min_rating = 2667
WHERE id = 'arena_2700';

CREATE OR REPLACE FUNCTION public.list_public_chess_clans(
  p_query text DEFAULT '',
  p_limit integer DEFAULT 30
)
RETURNS TABLE (
  id uuid,
  name text,
  tag text,
  member_count integer,
  total_rating integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_query text := lower(trim(coalesce(p_query, '')));
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 50);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы искать кланы.';
  END IF;

  IF char_length(v_query) > 40 THEN
    RAISE EXCEPTION 'Запрос слишком длинный.';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.name,
    c.tag,
    count(cm.user_id)::integer,
    coalesce(sum(coalesce(p.rating, 500)), 0)::integer
  FROM public.clans AS c
  LEFT JOIN public.clan_members AS cm ON cm.clan_id = c.id
  LEFT JOIN public.profiles AS p ON p.id = cm.user_id
  WHERE v_query = ''
     OR position(v_query IN lower(c.name)) > 0
     OR position(v_query IN lower(c.tag)) > 0
  GROUP BY c.id
  ORDER BY count(cm.user_id) DESC, coalesce(sum(coalesce(p.rating, 500)), 0) DESC, lower(c.name)
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.list_public_chess_clans(text, integer)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_chess_clans(text, integer)
  TO authenticated;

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
    RETURN jsonb_build_object(
      'already_recorded', true,
      'white_rating_before', v_existing.white_rating_before,
      'black_rating_before', v_existing.black_rating_before,
      'white_rating_after', v_existing.white_rating_after,
      'black_rating_after', v_existing.black_rating_after,
      'white_rating_delta', v_existing.white_rating_delta,
      'black_rating_delta', v_existing.black_rating_delta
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

  RETURN jsonb_build_object(
    'already_recorded', false,
    'white_rating_before', v_white_rating,
    'black_rating_before', v_black_rating,
    'white_rating_after', v_white_after,
    'black_rating_after', v_black_after,
    'white_rating_delta', v_white_delta,
    'black_rating_delta', v_black_delta
  );
END;
$$;
