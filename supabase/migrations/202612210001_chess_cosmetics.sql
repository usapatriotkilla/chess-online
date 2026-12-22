CREATE TABLE IF NOT EXISTS public.chess_cosmetics (
  id text PRIMARY KEY,
  name text NOT NULL,
  slot text NOT NULL CHECK (
    slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'board', 'capture')
  ),
  rarity text NOT NULL CHECK (
    rarity IN ('common', 'rare', 'epic', 'legendary')
  ),
  description text NOT NULL,
  style_key text NOT NULL CHECK (
    style_key IN (
      'classic', 'wood', 'frost', 'ocean', 'amethyst', 'ember',
      'rose', 'solar', 'obsidian', 'celestial', 'aurora'
    )
  ),
  is_event boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.chess_chests (
  id text PRIMARY KEY,
  name text NOT NULL,
  price integer NOT NULL CHECK (price > 0),
  rarity_weights jsonb NOT NULL,
  is_event boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.chess_user_inventory (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cosmetic_id text NOT NULL REFERENCES public.chess_cosmetics(id),
  acquired_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, cosmetic_id)
);

CREATE TABLE IF NOT EXISTS public.chess_user_loadout (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slot text NOT NULL CHECK (
    slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'board', 'capture')
  ),
  cosmetic_id text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, slot),
  FOREIGN KEY (user_id, cosmetic_id)
    REFERENCES public.chess_user_inventory(user_id, cosmetic_id)
    ON DELETE CASCADE
);

ALTER TABLE public.chess_cosmetics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_chests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_user_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chess_user_loadout ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view active chess cosmetics"
  ON public.chess_cosmetics;
CREATE POLICY "Anyone can view active chess cosmetics"
  ON public.chess_cosmetics FOR SELECT
  USING (is_active);

DROP POLICY IF EXISTS "Anyone can view chess chests"
  ON public.chess_chests;
CREATE POLICY "Anyone can view chess chests"
  ON public.chess_chests FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Players can view their chess inventory"
  ON public.chess_user_inventory;
CREATE POLICY "Players can view their chess inventory"
  ON public.chess_user_inventory FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Players can view their chess loadout"
  ON public.chess_user_loadout;
CREATE POLICY "Players can view their chess loadout"
  ON public.chess_user_loadout FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

GRANT SELECT ON public.chess_cosmetics, public.chess_chests
  TO anon, authenticated;
GRANT SELECT ON public.chess_user_inventory, public.chess_user_loadout
  TO authenticated;

INSERT INTO public.chess_cosmetics
  (id, name, slot, rarity, description, style_key, is_event)
SELECT
  slot.id || '_' || skin.style_key,
  slot.label || ' · ' || skin.label,
  slot.id,
  skin.rarity,
  skin.description,
  skin.style_key,
  false
FROM (
  VALUES
    ('pawn', 'Пешка'),
    ('knight', 'Конь'),
    ('bishop', 'Слон'),
    ('rook', 'Ладья'),
    ('queen', 'Ферзь'),
    ('king', 'Король'),
    ('board', 'Доска'),
    ('capture', 'Эффект взятия')
) AS slot(id, label)
CROSS JOIN (
  VALUES
    ('common', 'Классика', 'classic', 'Чистый классический стиль.'),
    ('common', 'Тёплое дерево', 'wood', 'Тёплая фактура натурального дерева.'),
    ('rare', 'Ледяной узор', 'frost', 'Холодное сияние северного льда.'),
    ('rare', 'Океанская сталь', 'ocean', 'Глубокий синий блеск морской стали.'),
    ('epic', 'Аметистовая тайна', 'amethyst', 'Фиолетовая энергия редкого кристалла.'),
    ('epic', 'Жаркое пламя', 'ember', 'Пламенный след раскалённого металла.'),
    ('epic', 'Розовый кварц', 'rose', 'Мягкое сияние розового кристалла.'),
    ('legendary', 'Солнечная корона', 'solar', 'Золотой свет легендарной серии.'),
    ('legendary', 'Обсидиановый трон', 'obsidian', 'Тёмный блеск королевского обсидиана.'),
    ('legendary', 'Звёздное сияние', 'celestial', 'Сияние редких звёзд на фигуре.')
) AS skin(rarity, label, style_key, description)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slot = EXCLUDED.slot,
  rarity = EXCLUDED.rarity,
  description = EXCLUDED.description,
  style_key = EXCLUDED.style_key,
  is_event = false,
  is_active = true;

INSERT INTO public.chess_cosmetics
  (id, name, slot, rarity, description, style_key, is_event)
VALUES
  ('event_pawn_aurora', 'Пешка · Северное сияние', 'pawn', 'rare', 'Сезонный перелив на ледяной броне.', 'aurora', true),
  ('event_knight_aurora', 'Конь · Северное сияние', 'knight', 'rare', 'Сезонный перелив на ледяной броне.', 'aurora', true),
  ('event_bishop_aurora', 'Слон · Северное сияние', 'bishop', 'epic', 'Сияние полярного неба на резном силуэте.', 'aurora', true),
  ('event_rook_aurora', 'Ладья · Северное сияние', 'rook', 'epic', 'Сияние полярного неба на резном силуэте.', 'aurora', true),
  ('event_queen_aurora', 'Ферзь · Северное сияние', 'queen', 'epic', 'Сияние полярного неба на резном силуэте.', 'aurora', true),
  ('event_king_aurora', 'Король · Северное сияние', 'king', 'epic', 'Сияние полярного неба на резном силуэте.', 'aurora', true),
  ('event_board_aurora', 'Доска · Северное сияние', 'board', 'epic', 'Ледяные клетки в цветах полярного неба.', 'aurora', true),
  ('event_capture_aurora', 'Взятие · Северное сияние', 'capture', 'legendary', 'Яркая вспышка северного сияния при взятии.', 'aurora', true)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slot = EXCLUDED.slot,
  rarity = EXCLUDED.rarity,
  description = EXCLUDED.description,
  style_key = EXCLUDED.style_key,
  is_event = true,
  is_active = true;

INSERT INTO public.chess_chests (id, name, price, rarity_weights, is_event)
VALUES
  ('wooden', 'Ледяной сундук', 250,
    '{"common":74,"rare":22,"epic":3.5,"legendary":0.5}'::jsonb, false),
  ('silver', 'Серебряный сундук', 650,
    '{"common":35,"rare":48,"epic":15,"legendary":2}'::jsonb, false),
  ('epic', 'Эпический сундук', 1600,
    '{"common":10,"rare":35,"epic":45,"legendary":10}'::jsonb, false),
  ('legendary', 'Королевский сундук', 4200,
    '{"rare":10,"epic":55,"legendary":35}'::jsonb, false),
  ('event', 'Сундук северного сияния', 1000,
    '{"rare":60,"epic":30,"legendary":10}'::jsonb, true)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  price = EXCLUDED.price,
  rarity_weights = EXCLUDED.rarity_weights,
  is_event = EXCLUDED.is_event;

CREATE OR REPLACE FUNCTION public.seed_chess_cosmetics_for_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.chess_user_inventory (user_id, cosmetic_id)
  SELECT NEW.id, id
  FROM public.chess_cosmetics
  WHERE style_key = 'classic' AND is_event = false
  ON CONFLICT DO NOTHING;

  INSERT INTO public.chess_user_loadout (user_id, slot, cosmetic_id)
  SELECT NEW.id, slot, id
  FROM public.chess_cosmetics
  WHERE style_key = 'classic' AND is_event = false
  ON CONFLICT (user_id, slot) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS seed_chess_cosmetics_after_profile_insert
  ON public.profiles;
CREATE TRIGGER seed_chess_cosmetics_after_profile_insert
AFTER INSERT ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.seed_chess_cosmetics_for_profile();

INSERT INTO public.chess_user_inventory (user_id, cosmetic_id)
SELECT profile.id, cosmetic.id
FROM public.profiles AS profile
CROSS JOIN public.chess_cosmetics AS cosmetic
WHERE cosmetic.style_key = 'classic' AND cosmetic.is_event = false
ON CONFLICT DO NOTHING;

INSERT INTO public.chess_user_loadout (user_id, slot, cosmetic_id)
SELECT profile.id, cosmetic.slot, cosmetic.id
FROM public.profiles AS profile
CROSS JOIN public.chess_cosmetics AS cosmetic
WHERE cosmetic.style_key = 'classic' AND cosmetic.is_event = false
ON CONFLICT (user_id, slot) DO NOTHING;

CREATE OR REPLACE FUNCTION public.equip_chess_cosmetic(p_cosmetic_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_cosmetic public.chess_cosmetics%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Войди в аккаунт, чтобы экипировать предмет.';
  END IF;

  SELECT * INTO v_cosmetic
  FROM public.chess_cosmetics
  WHERE id = p_cosmetic_id AND is_active;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Косметический предмет не найден.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.chess_user_inventory
    WHERE user_id = v_user_id AND cosmetic_id = p_cosmetic_id
  ) THEN
    RAISE EXCEPTION 'Сначала получи этот предмет в коллекцию.';
  END IF;

  INSERT INTO public.chess_user_loadout (user_id, slot, cosmetic_id, updated_at)
  VALUES (v_user_id, v_cosmetic.slot, v_cosmetic.id, now())
  ON CONFLICT (user_id, slot)
  DO UPDATE SET cosmetic_id = EXCLUDED.cosmetic_id, updated_at = now();

  RETURN jsonb_build_object('slot', v_cosmetic.slot, 'cosmetic_id', v_cosmetic.id);
END;
$$;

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

REVOKE ALL ON FUNCTION public.seed_chess_cosmetics_for_profile() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.equip_chess_cosmetic(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.open_chess_chest(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.equip_chess_cosmetic(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.open_chess_chest(text) TO authenticated;
