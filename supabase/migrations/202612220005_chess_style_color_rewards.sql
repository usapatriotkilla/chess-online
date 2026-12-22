ALTER TABLE public.chess_cosmetics
  DROP CONSTRAINT IF EXISTS chess_cosmetics_slot_check;

ALTER TABLE public.chess_cosmetics
  ADD CONSTRAINT chess_cosmetics_slot_check
  CHECK (
    slot IN (
      'pawn', 'knight', 'bishop', 'rook', 'queen', 'king',
      'board', 'capture', 'style', 'color'
    )
  );

ALTER TABLE public.chess_user_loadout
  DROP CONSTRAINT IF EXISTS chess_user_loadout_slot_check;

ALTER TABLE public.chess_user_loadout
  ADD CONSTRAINT chess_user_loadout_slot_check
  CHECK (
    slot IN (
      'pawn', 'knight', 'bishop', 'rook', 'queen', 'king',
      'board', 'capture', 'style', 'color'
    )
  );

INSERT INTO public.chess_cosmetics
  (id, name, slot, rarity, description, style_key, is_event)
VALUES
  ('style_classic', 'Классический стиль', 'style', 'common', 'Стандартная форма шахматных фигур.', 'classic', false),
  ('style_volumetric', 'Объёмный стиль', 'style', 'rare', 'Свет и тень создают объёмную форму фигур.', 'volumetric', false),
  ('style_outline', 'Контурный стиль', 'style', 'epic', 'Выразительный контур фигур с контрастной подсветкой.', 'outline', false),
  ('color_classic', 'Стандартный цвет', 'color', 'common', 'Классические белые и чёрные фигуры.', 'classic', false),
  ('color_green', 'Зелёный цвет', 'color', 'rare', 'Зелёная окраска всех фигур.', 'green', false),
  ('color_purple', 'Фиолетовый цвет', 'color', 'epic', 'Фиолетовая окраска всех фигур.', 'purple', false),
  ('color_turquoise', 'Бирюзовый цвет', 'color', 'epic', 'Бирюзовая окраска всех фигур.', 'turquoise', false)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slot = EXCLUDED.slot,
  rarity = EXCLUDED.rarity,
  description = EXCLUDED.description,
  style_key = EXCLUDED.style_key,
  is_event = EXCLUDED.is_event,
  is_active = true;

INSERT INTO public.chess_user_inventory (user_id, cosmetic_id)
SELECT profile.id, cosmetic.id
FROM public.profiles AS profile
CROSS JOIN public.chess_cosmetics AS cosmetic
WHERE cosmetic.slot IN ('style', 'color')
  AND cosmetic.style_key = 'classic'
  AND cosmetic.is_active
ON CONFLICT DO NOTHING;

INSERT INTO public.chess_user_loadout (user_id, slot, cosmetic_id)
SELECT profile.id, cosmetic.slot, cosmetic.id
FROM public.profiles AS profile
JOIN public.chess_cosmetics AS cosmetic
  ON cosmetic.slot IN ('style', 'color')
  AND cosmetic.style_key = 'classic'
  AND cosmetic.is_active
ON CONFLICT (user_id, slot) DO NOTHING;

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
  WHERE is_active
    AND is_event = false
    AND (
      (
        slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
        AND style_key IN ('classic', 'green', 'purple', 'turquoise')
      )
      OR (slot = 'board' AND style_key = 'classic')
      OR (slot IN ('style', 'color') AND style_key = 'classic')
    )
  ON CONFLICT DO NOTHING;

  INSERT INTO public.chess_user_loadout (user_id, slot, cosmetic_id)
  SELECT NEW.id, slot, id
  FROM public.chess_cosmetics
  WHERE is_active
    AND is_event = false
    AND style_key = 'classic'
  ON CONFLICT (user_id, slot) DO NOTHING;

  RETURN NEW;
END;
$$;
