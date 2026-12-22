CREATE TABLE IF NOT EXISTS public.chess_friends (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  friend_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id <> friend_id)
);

CREATE TABLE IF NOT EXISTS public.chess_friend_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CHECK (sender_id <> recipient_id)
);

DROP INDEX IF EXISTS public.chess_friend_requests_pending_pair_idx;
CREATE UNIQUE INDEX chess_friend_requests_pending_pair_idx
  ON public.chess_friend_requests (
    least(sender_id, recipient_id),
    greatest(sender_id, recipient_id)
  )
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.chess_game_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  room_code text NOT NULL CHECK (room_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  responded_at timestamptz,
  CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS chess_game_invites_recipient_status_idx
  ON public.chess_game_invites (recipient_id, status, expires_at);

CREATE TABLE IF NOT EXISTS public.chess_arena_rewards (
  id text PRIMARY KEY,
  arena_name text NOT NULL,
  min_rating integer NOT NULL UNIQUE CHECK (min_rating > 0),
  title text NOT NULL,
  description text NOT NULL,
  reward_coins integer NOT NULL DEFAULT 0 CHECK (reward_coins >= 0),
  cosmetic_id text REFERENCES public.chess_cosmetics(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.chess_user_arena_rewards (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reward_id text NOT NULL REFERENCES public.chess_arena_rewards(id),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, reward_id)
);

CREATE TABLE IF NOT EXISTS public.chess_season_events (
  id text PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL,
  required_puzzles integer NOT NULL CHECK (required_puzzles > 0),
  reward_coins integer NOT NULL DEFAULT 0 CHECK (reward_coins >= 0),
  cosmetic_id text REFERENCES public.chess_cosmetics(id) ON DELETE SET NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS public.chess_user_event_claims (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_id text NOT NULL REFERENCES public.chess_season_events(id),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);

INSERT INTO public.chess_arena_rewards
  (id, arena_name, min_rating, title, description, reward_coins, cosmetic_id)
VALUES
  ('arena_600', 'Снежный перевал', 600, 'Первый перевал', 'Преодолей 600 рейтинга.', 100, 'event_pawn_aurora'),
  ('arena_800', 'Лесная крепость', 800, 'Страж леса', 'Доберись до 800 рейтинга.', 150, NULL),
  ('arena_1000', 'Хрустальная бухта', 1000, 'Кристальная волна', 'Открой арену 1000 рейтинга.', 200, 'event_board_aurora'),
  ('arena_1250', 'Аметистовая долина', 1250, 'Кристалл мастера', 'Покори отметку 1250 рейтинга.', 250, 'event_knight_aurora'),
  ('arena_1500', 'Пылающий бастион', 1500, 'Пламя бастиона', 'Достигни 1500 рейтинга.', 300, 'event_bishop_aurora'),
  ('arena_1800', 'Обсидиановый замок', 1800, 'Трон из обсидиана', 'Достигни 1800 рейтинга.', 400, 'event_capture_aurora'),
  ('arena_2200', 'Небесная цитадель', 2200, 'Небесный дозор', 'Поднимись до 2200 рейтинга.', 600, 'event_rook_aurora'),
  ('arena_2700', 'Королевская вершина', 2700, 'Королевская вершина', 'Заверши рейтинговый путь.', 1000, 'event_queen_aurora')
ON CONFLICT (id) DO UPDATE SET
  arena_name = EXCLUDED.arena_name,
  min_rating = EXCLUDED.min_rating,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  reward_coins = EXCLUDED.reward_coins,
  cosmetic_id = EXCLUDED.cosmetic_id,
  is_active = true;

INSERT INTO public.chess_season_events
  (id, title, description, required_puzzles, reward_coins, cosmetic_id, starts_at, ends_at, is_active)
VALUES
  (
    'winter-puzzle-marathon',
    'Зимний марафон задач',
    'Реши три разные шахматные задачи до окончания зимнего события.',
    3,
    300,
    'event_capture_aurora',
    now(),
    now() + interval '42 days',
    true
  )
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  required_puzzles = EXCLUDED.required_puzzles,
  reward_coins = EXCLUDED.reward_coins,
  cosmetic_id = EXCLUDED.cosmetic_id,
  starts_at = EXCLUDED.starts_at,
  ends_at = EXCLUDED.ends_at,
  is_active = true;

ALTER TABLE public.chess_friends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_game_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_arena_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_user_arena_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_season_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_user_event_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Players can view their chess friends"
  ON public.chess_friends;
CREATE POLICY "Players can view their chess friends"
  ON public.chess_friends FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Players can view their chess friend requests"
  ON public.chess_friend_requests;
CREATE POLICY "Players can view their chess friend requests"
  ON public.chess_friend_requests FOR SELECT TO authenticated
  USING (
    sender_id = (SELECT auth.uid())
    OR recipient_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS "Players can view their chess game invites"
  ON public.chess_game_invites;
CREATE POLICY "Players can view their chess game invites"
  ON public.chess_game_invites FOR SELECT TO authenticated
  USING (
    sender_id = (SELECT auth.uid())
    OR recipient_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS "Anyone can view active chess arena rewards"
  ON public.chess_arena_rewards;
CREATE POLICY "Anyone can view active chess arena rewards"
  ON public.chess_arena_rewards FOR SELECT
  USING (is_active);

DROP POLICY IF EXISTS "Players can view their claimed arena rewards"
  ON public.chess_user_arena_rewards;
CREATE POLICY "Players can view their claimed arena rewards"
  ON public.chess_user_arena_rewards FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Anyone can view current chess season events"
  ON public.chess_season_events;
CREATE POLICY "Anyone can view current chess season events"
  ON public.chess_season_events FOR SELECT
  USING (is_active AND starts_at <= now() AND ends_at > now());

DROP POLICY IF EXISTS "Players can view their claimed chess events"
  ON public.chess_user_event_claims;
CREATE POLICY "Players can view their claimed chess events"
  ON public.chess_user_event_claims FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

GRANT SELECT ON public.chess_friends, public.chess_friend_requests,
  public.chess_game_invites, public.chess_user_arena_rewards,
  public.chess_user_event_claims TO authenticated;
GRANT SELECT ON public.chess_arena_rewards, public.chess_season_events
  TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.search_chess_players(p_query text)
RETURNS TABLE (user_id uuid, username text, rating integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_query text := lower(trim(coalesce(p_query, '')));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы искать игроков.';
  END IF;

  IF char_length(v_query) < 2 THEN
    RAISE EXCEPTION 'Введи не меньше двух символов имени.';
  END IF;

  RETURN QUERY
  SELECT p.id, p.username, coalesce(p.rating, 500)::integer
  FROM public.profiles AS p
  WHERE p.id <> auth.uid()
    AND position(v_query IN lower(p.username)) > 0
    AND NOT EXISTS (
      SELECT 1
      FROM public.chess_friends AS f
      WHERE f.user_id = auth.uid() AND f.friend_id = p.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.chess_friend_requests AS r
      WHERE r.status = 'pending'
        AND (
          (r.sender_id = auth.uid() AND r.recipient_id = p.id)
          OR (r.sender_id = p.id AND r.recipient_id = auth.uid())
        )
    )
  ORDER BY lower(p.username)
  LIMIT 10;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_chess_social_state()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы открыть список друзей.';
  END IF;

  RETURN jsonb_build_object(
    'friends', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'user_id', p.id,
          'username', p.username,
          'rating', coalesce(p.rating, 500)
        )
        ORDER BY lower(p.username)
      )
      FROM public.chess_friends AS f
      JOIN public.profiles AS p ON p.id = f.friend_id
      WHERE f.user_id = v_user_id
    ), '[]'::jsonb),
    'incoming_requests', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'request_id', r.id,
          'user_id', p.id,
          'username', p.username,
          'rating', coalesce(p.rating, 500)
        )
        ORDER BY r.created_at
      )
      FROM public.chess_friend_requests AS r
      JOIN public.profiles AS p ON p.id = r.sender_id
      WHERE r.recipient_id = v_user_id AND r.status = 'pending'
    ), '[]'::jsonb),
    'outgoing_requests', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'request_id', r.id,
          'user_id', p.id,
          'username', p.username
        )
        ORDER BY r.created_at
      )
      FROM public.chess_friend_requests AS r
      JOIN public.profiles AS p ON p.id = r.recipient_id
      WHERE r.sender_id = v_user_id AND r.status = 'pending'
    ), '[]'::jsonb),
    'incoming_invites', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'invite_id', i.id,
          'user_id', p.id,
          'username', p.username,
          'room_code', i.room_code,
          'expires_at', i.expires_at
        )
        ORDER BY i.created_at DESC
      )
      FROM public.chess_game_invites AS i
      JOIN public.profiles AS p ON p.id = i.sender_id
      WHERE i.recipient_id = v_user_id
        AND i.status = 'pending'
        AND i.expires_at > now()
    ), '[]'::jsonb),
    'outgoing_invites', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'invite_id', i.id,
          'user_id', p.id,
          'username', p.username,
          'room_code', i.room_code,
          'expires_at', i.expires_at
        )
        ORDER BY i.created_at DESC
      )
      FROM public.chess_game_invites AS i
      JOIN public.profiles AS p ON p.id = i.recipient_id
      WHERE i.sender_id = v_user_id
        AND i.status = 'pending'
        AND i.expires_at > now()
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.send_chess_friend_request(p_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы добавить друга.';
  END IF;

  IF p_target_user_id IS NULL OR p_target_user_id = v_user_id THEN
    RAISE EXCEPTION 'Нельзя отправить запрос самому себе.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'Игрок не найден.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.chess_friends
    WHERE user_id = v_user_id AND friend_id = p_target_user_id
  ) THEN
    RAISE EXCEPTION 'Этот игрок уже есть в друзьях.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.chess_friend_requests
    WHERE status = 'pending'
      AND (
        (sender_id = v_user_id AND recipient_id = p_target_user_id)
        OR (sender_id = p_target_user_id AND recipient_id = v_user_id)
      )
  ) THEN
    RAISE EXCEPTION 'Запрос в друзья для этого игрока уже ожидает ответа.';
  END IF;

  INSERT INTO public.chess_friend_requests (sender_id, recipient_id)
  VALUES (v_user_id, p_target_user_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_chess_friend_request(
  p_request_id uuid,
  p_accept boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_sender_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы ответить на запрос.';
  END IF;

  SELECT sender_id INTO v_sender_id
  FROM public.chess_friend_requests
  WHERE id = p_request_id
    AND recipient_id = v_user_id
    AND status = 'pending'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Запрос не найден или уже обработан.';
  END IF;

  UPDATE public.chess_friend_requests
  SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
      responded_at = now()
  WHERE id = p_request_id;

  IF p_accept THEN
    INSERT INTO public.chess_friends (user_id, friend_id)
    VALUES (v_user_id, v_sender_id), (v_sender_id, v_user_id)
    ON CONFLICT DO NOTHING;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_chess_friend(p_friend_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы удалить друга.';
  END IF;

  DELETE FROM public.chess_friends
  WHERE (user_id = v_user_id AND friend_id = p_friend_user_id)
     OR (user_id = p_friend_user_id AND friend_id = v_user_id);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Этот игрок не найден в списке друзей.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_chess_game_invite(
  p_friend_user_id uuid,
  p_room_code text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_invite_id uuid;
  v_room_code text := upper(trim(coalesce(p_room_code, '')));
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы пригласить друга.';
  END IF;

  IF p_friend_user_id IS NULL OR p_friend_user_id = v_user_id THEN
    RAISE EXCEPTION 'Нельзя пригласить самого себя.';
  END IF;

  IF v_room_code !~ '^[A-HJ-NP-Z2-9]{6}$' THEN
    RAISE EXCEPTION 'Код комнаты имеет неверный формат.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.chess_friends
    WHERE user_id = v_user_id AND friend_id = p_friend_user_id
  ) THEN
    RAISE EXCEPTION 'Приглашать можно только игроков из списка друзей.';
  END IF;

  UPDATE public.chess_game_invites
  SET status = 'expired', responded_at = now()
  WHERE sender_id = v_user_id
    AND recipient_id = p_friend_user_id
    AND status = 'pending';

  INSERT INTO public.chess_game_invites
    (sender_id, recipient_id, room_code)
  VALUES (v_user_id, p_friend_user_id, v_room_code)
  RETURNING id INTO v_invite_id;

  RETURN v_invite_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_chess_game_invite(
  p_invite_id uuid,
  p_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_room_code text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы ответить на приглашение.';
  END IF;

  SELECT room_code INTO v_room_code
  FROM public.chess_game_invites
  WHERE id = p_invite_id
    AND recipient_id = v_user_id
    AND status = 'pending'
    AND expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Приглашение истекло или уже обработано.';
  END IF;

  UPDATE public.chess_game_invites
  SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
      responded_at = now()
  WHERE id = p_invite_id;

  RETURN jsonb_build_object(
    'accepted', coalesce(p_accept, false),
    'room_code', CASE WHEN p_accept THEN v_room_code ELSE NULL END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_chess_arena_reward(p_reward_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_reward public.chess_arena_rewards%ROWTYPE;
  v_rating integer;
  v_coins integer;
  v_inserted integer;
  v_inventory_inserted integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы забрать награду арены.';
  END IF;

  SELECT coalesce(rating, 500)::integer, coalesce(coins, 0)::integer
  INTO v_rating, v_coins
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Профиль игрока не найден.';
  END IF;

  SELECT * INTO v_reward
  FROM public.chess_arena_rewards
  WHERE id = p_reward_id AND is_active;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Награда арены не найдена.';
  END IF;

  IF v_rating < v_reward.min_rating THEN
    RAISE EXCEPTION 'Сначала достигни рейтинга %.', v_reward.min_rating;
  END IF;

  INSERT INTO public.chess_user_arena_rewards (user_id, reward_id)
  VALUES (v_user_id, v_reward.id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN jsonb_build_object(
      'already_claimed', true,
      'coins', v_coins,
      'reward_id', v_reward.id
    );
  END IF;

  UPDATE public.profiles
  SET coins = coalesce(coins, 0) + v_reward.reward_coins
  WHERE id = v_user_id
  RETURNING coalesce(coins, 0)::integer INTO v_coins;

  IF v_reward.cosmetic_id IS NOT NULL THEN
    INSERT INTO public.chess_user_inventory (user_id, cosmetic_id)
    VALUES (v_user_id, v_reward.cosmetic_id)
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_inventory_inserted = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'already_claimed', false,
    'coins', v_coins,
    'reward_id', v_reward.id,
    'reward_coins', v_reward.reward_coins,
    'cosmetic_id', v_reward.cosmetic_id,
    'cosmetic_duplicate', v_reward.cosmetic_id IS NOT NULL
      AND v_inventory_inserted = 0
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_chess_season_event(p_event_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_event public.chess_season_events%ROWTYPE;
  v_solved_count integer;
  v_coins integer;
  v_inserted integer;
  v_inventory_inserted integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы забрать награду события.';
  END IF;

  PERFORM 1
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Профиль игрока не найден.';
  END IF;

  SELECT * INTO v_event
  FROM public.chess_season_events
  WHERE id = p_event_id
    AND is_active
    AND starts_at <= now()
    AND ends_at > now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Событие уже завершилось или недоступно.';
  END IF;

  SELECT count(DISTINCT puzzle_id)::integer INTO v_solved_count
  FROM public.user_puzzle_solves
  WHERE user_id = v_user_id;

  IF v_solved_count < v_event.required_puzzles THEN
    RAISE EXCEPTION 'Реши ещё % задач, чтобы получить награду.',
      v_event.required_puzzles - v_solved_count;
  END IF;

  INSERT INTO public.chess_user_event_claims (user_id, event_id)
  VALUES (v_user_id, v_event.id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  SELECT coalesce(coins, 0)::integer INTO v_coins
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_inserted = 0 THEN
    RETURN jsonb_build_object(
      'already_claimed', true,
      'coins', v_coins,
      'event_id', v_event.id
    );
  END IF;

  UPDATE public.profiles
  SET coins = coalesce(coins, 0) + v_event.reward_coins
  WHERE id = v_user_id
  RETURNING coalesce(coins, 0)::integer INTO v_coins;

  IF v_event.cosmetic_id IS NOT NULL THEN
    INSERT INTO public.chess_user_inventory (user_id, cosmetic_id)
    VALUES (v_user_id, v_event.cosmetic_id)
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_inventory_inserted = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'already_claimed', false,
    'coins', v_coins,
    'event_id', v_event.id,
    'reward_coins', v_event.reward_coins,
    'cosmetic_id', v_event.cosmetic_id,
    'cosmetic_duplicate', v_event.cosmetic_id IS NOT NULL
      AND v_inventory_inserted = 0
  );
END;
$$;

REVOKE ALL ON FUNCTION public.search_chess_players(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_chess_social_state() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.send_chess_friend_request(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.respond_chess_friend_request(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_chess_friend(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_chess_game_invite(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.respond_chess_game_invite(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_chess_arena_reward(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_chess_season_event(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.search_chess_players(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_chess_social_state() TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_chess_friend_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_chess_friend_request(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_chess_friend(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_chess_game_invite(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_chess_game_invite(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_chess_arena_reward(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_chess_season_event(text) TO authenticated;
