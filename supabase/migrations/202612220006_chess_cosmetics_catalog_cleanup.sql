UPDATE public.chess_user_loadout AS equipped
SET cosmetic_id = replacement.id,
    updated_at = now()
FROM public.chess_cosmetics AS obsolete
JOIN public.chess_cosmetics AS replacement
  ON replacement.slot = obsolete.slot
  AND replacement.style_key = 'classic'
  AND replacement.is_active
  AND NOT replacement.is_event
WHERE equipped.cosmetic_id = obsolete.id
  AND equipped.slot = obsolete.slot
  AND equipped.slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'board')
  AND (
    (
      obsolete.slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
      AND obsolete.style_key NOT IN ('classic', 'green', 'purple', 'turquoise')
    )
    OR (
      obsolete.slot = 'board'
      AND obsolete.style_key NOT IN ('classic', 'wood', 'green_white', 'monochrome')
    )
    OR obsolete.slot = 'capture'
  )
  AND EXISTS (
    SELECT 1
    FROM public.chess_user_inventory AS owned
    WHERE owned.user_id = equipped.user_id
      AND owned.cosmetic_id = replacement.id
  );

UPDATE public.chess_arena_rewards AS reward
SET cosmetic_id = NULL
FROM public.chess_cosmetics AS obsolete
WHERE reward.cosmetic_id = obsolete.id
  AND (
    (
      obsolete.slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
      AND obsolete.style_key NOT IN ('classic', 'green', 'purple', 'turquoise')
    )
    OR (
      obsolete.slot = 'board'
      AND obsolete.style_key NOT IN ('classic', 'wood', 'green_white', 'monochrome')
    )
    OR obsolete.slot = 'capture'
  );

UPDATE public.chess_season_events AS event
SET cosmetic_id = NULL
FROM public.chess_cosmetics AS obsolete
WHERE event.cosmetic_id = obsolete.id
  AND (
    (
      obsolete.slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
      AND obsolete.style_key NOT IN ('classic', 'green', 'purple', 'turquoise')
    )
    OR (
      obsolete.slot = 'board'
      AND obsolete.style_key NOT IN ('classic', 'wood', 'green_white', 'monochrome')
    )
    OR obsolete.slot = 'capture'
  );

DELETE FROM public.chess_user_loadout AS equipped
USING public.chess_cosmetics AS obsolete
WHERE equipped.cosmetic_id = obsolete.id
  AND (
    (
      obsolete.slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
      AND obsolete.style_key NOT IN ('classic', 'green', 'purple', 'turquoise')
    )
    OR (
      obsolete.slot = 'board'
      AND obsolete.style_key NOT IN ('classic', 'wood', 'green_white', 'monochrome')
    )
    OR obsolete.slot = 'capture'
  );

DELETE FROM public.chess_user_inventory AS owned
USING public.chess_cosmetics AS obsolete
WHERE owned.cosmetic_id = obsolete.id
  AND (
    (
      obsolete.slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
      AND obsolete.style_key NOT IN ('classic', 'green', 'purple', 'turquoise')
    )
    OR (
      obsolete.slot = 'board'
      AND obsolete.style_key NOT IN ('classic', 'wood', 'green_white', 'monochrome')
    )
    OR obsolete.slot = 'capture'
  );

DELETE FROM public.chess_cosmetics AS obsolete
WHERE (
  (
    obsolete.slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
    AND obsolete.style_key NOT IN ('classic', 'green', 'purple', 'turquoise')
  )
  OR (
    obsolete.slot = 'board'
    AND obsolete.style_key NOT IN ('classic', 'wood', 'green_white', 'monochrome')
  )
  OR obsolete.slot = 'capture'
);

UPDATE public.chess_cosmetics
SET rarity = 'legendary',
    description = 'Легендарный контурный стиль с выразительной подсветкой.'
WHERE id = 'style_outline';

UPDATE public.chess_chests
SET name = 'Сундук коллекционера',
    rarity_weights = '{"rare":60,"epic":30,"legendary":10}'::jsonb,
    is_event = false
WHERE id = 'event';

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
      (
        slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
        AND style_key IN ('classic', 'green', 'purple', 'turquoise')
      )
      OR (
        slot = 'board'
        AND style_key IN ('classic', 'wood', 'green_white', 'monochrome')
      )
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
