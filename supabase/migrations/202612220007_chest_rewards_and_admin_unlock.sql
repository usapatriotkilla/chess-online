CREATE TABLE IF NOT EXISTS public.chess_admin_cosmetic_unlock_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id uuid NOT NULL REFERENCES auth.users(id),
  target_user_id uuid NOT NULL REFERENCES auth.users(id),
  granted_count integer NOT NULL CHECK (granted_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.chess_admin_cosmetic_unlock_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chess_admin_cosmetic_unlock_audit
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_unlock_all_chess_cosmetics(
  p_target_user uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_username text;
  v_granted_count integer;
  v_total_owned integer;
BEGIN
  IF NOT public.is_chess_admin() THEN
    RAISE EXCEPTION 'Недостаточно прав для выдачи предметов.';
  END IF;

  IF p_target_user IS NULL THEN
    RAISE EXCEPTION 'Выбери игрока.';
  END IF;

  SELECT username
  INTO v_username
  FROM public.profiles
  WHERE id = p_target_user
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Профиль игрока не найден.';
  END IF;

  INSERT INTO public.chess_user_inventory (user_id, cosmetic_id)
  SELECT p_target_user, cosmetic.id
  FROM public.chess_cosmetics AS cosmetic
  WHERE cosmetic.is_active
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_granted_count = ROW_COUNT;

  SELECT count(*)::integer
  INTO v_total_owned
  FROM public.chess_user_inventory
  WHERE user_id = p_target_user;

  INSERT INTO public.chess_admin_cosmetic_unlock_audit (
    admin_id,
    target_user_id,
    granted_count
  )
  VALUES (v_admin_id, p_target_user, v_granted_count);

  RETURN jsonb_build_object(
    'user_id', p_target_user,
    'username', v_username,
    'granted_count', v_granted_count,
    'total_owned', v_total_owned
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_unlock_all_chess_cosmetics(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_unlock_all_chess_cosmetics(uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.open_chess_chest(p_chest_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_chest public.chess_chests%ROWTYPE;
  v_cosmetic public.chess_cosmetics%ROWTYPE;
  v_coins integer;
  v_remaining numeric;
  v_total_weight numeric;
  v_entry record;
  v_rarity text;
  v_duplicate boolean := false;
  v_bonus integer := 0;
  v_rows_inserted integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы открыть сундук.';
  END IF;

  SELECT * INTO v_chest
  FROM public.chess_chests
  WHERE id = p_chest_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Сундук не найден.';
  END IF;

  SELECT COALESCE(coins, 0) INTO v_coins
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Профиль игрока не найден.';
  END IF;

  IF v_coins < v_chest.price THEN
    RAISE EXCEPTION 'Недостаточно монет для этого сундука.';
  END IF;

  SELECT COALESCE(SUM(value::numeric), 0) INTO v_total_weight
  FROM jsonb_each_text(v_chest.rarity_weights);

  IF v_total_weight <= 0 THEN
    RAISE EXCEPTION 'Для сундука не настроены шансы наград.';
  END IF;

  v_remaining := random() * v_total_weight;

  FOR v_entry IN
    SELECT key, value::numeric AS weight
    FROM jsonb_each_text(v_chest.rarity_weights)
  LOOP
    v_remaining := v_remaining - v_entry.weight;
    IF v_remaining < 0 THEN
      v_rarity := v_entry.key;
      EXIT;
    END IF;
  END LOOP;

  SELECT * INTO v_cosmetic
  FROM public.chess_cosmetics
  WHERE rarity = v_rarity
    AND is_event = v_chest.is_event
    AND is_active
    AND (
      (slot = 'board' AND style_key IN ('classic', 'wood', 'green_white', 'monochrome'))
      OR (slot = 'style' AND style_key IN ('classic', 'volumetric', 'outline'))
      OR (slot = 'color' AND style_key IN ('classic', 'green', 'purple', 'turquoise'))
    )
  ORDER BY random()
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'В сундуке пока нет предметов этой редкости.';
  END IF;

  UPDATE public.profiles
  SET coins = coins - v_chest.price
  WHERE id = v_user_id;

  INSERT INTO public.chess_user_inventory (user_id, cosmetic_id)
  VALUES (v_user_id, v_cosmetic.id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows_inserted = ROW_COUNT;

  IF v_rows_inserted = 0 THEN
    v_duplicate := true;
    v_bonus := GREATEST(1, floor(v_chest.price * 0.15)::integer);
    UPDATE public.profiles
    SET coins = coins + v_bonus
    WHERE id = v_user_id;
  END IF;

  SELECT COALESCE(coins, 0) INTO v_coins
  FROM public.profiles
  WHERE id = v_user_id;

  RETURN jsonb_build_object(
    'coins', v_coins,
    'duplicate', v_duplicate,
    'bonus_coins', v_bonus,
    'item', to_jsonb(v_cosmetic)
  );
END;
$$;
