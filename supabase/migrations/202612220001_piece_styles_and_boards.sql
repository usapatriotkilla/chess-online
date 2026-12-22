ALTER TABLE public.chess_cosmetics
  DROP CONSTRAINT IF EXISTS chess_cosmetics_style_key_check;

UPDATE public.chess_cosmetics
SET is_active = false
WHERE
  (
    slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
    AND style_key NOT IN (
      'classic',
      'volumetric',
      'outline',
      'green',
      'purple',
      'turquoise'
    )
  )
  OR
  (
    slot = 'board'
    AND style_key NOT IN (
      'classic',
      'wood',
      'monochrome',
      'green_white',
      'blue_white',
      'purple_white'
    )
  )
  OR slot = 'capture';

UPDATE public.chess_cosmetics
SET style_key = 'outline'
WHERE style_key NOT IN (
  'classic',
  'wood',
  'volumetric',
  'outline',
  'green',
  'purple',
  'turquoise',
  'monochrome',
  'green_white',
  'blue_white',
  'purple_white'
);

ALTER TABLE public.chess_cosmetics
  ADD CONSTRAINT chess_cosmetics_style_key_check
  CHECK (
    style_key IN (
      'classic',
      'wood',
      'volumetric',
      'outline',
      'monochrome',
      'green_white',
      'blue_white',
      'purple_white'
    )
  );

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
    ('king', 'Король')
) AS slot(id, label)
CROSS JOIN (
  VALUES
    ('volumetric', 'Объёмный стиль', 'rare', 'Свет и тень создают объёмную форму фигуры.'),
    ('outline', 'Контурный стиль', 'epic', 'Чёткий контур с минимальной заливкой.'),
    ('green', 'Зелёный скин', 'rare', 'Зелёная окраска стандартной формы фигуры.'),
    ('purple', 'Фиолетовый скин', 'epic', 'Фиолетовая окраска стандартной формы фигуры.'),
    ('turquoise', 'Бирюзовый скин', 'epic', 'Бирюзовая окраска стандартной формы фигуры.')
) AS skin(style_key, label, rarity, description)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slot = EXCLUDED.slot,
  rarity = EXCLUDED.rarity,
  description = EXCLUDED.description,
  style_key = EXCLUDED.style_key,
  is_event = false,
  is_active = true;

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
  WHERE style_key = 'classic'
    AND is_event = false
    AND is_active
  ON CONFLICT DO NOTHING;

  INSERT INTO public.chess_user_loadout (user_id, slot, cosmetic_id)
  SELECT NEW.id, slot, id
  FROM public.chess_cosmetics
  WHERE style_key = 'classic'
    AND is_event = false
    AND is_active
  ON CONFLICT (user_id, slot) DO NOTHING;

  RETURN NEW;
END;
$$;

INSERT INTO public.chess_cosmetics
  (id, name, slot, rarity, description, style_key, is_event)
VALUES
  ('board_monochrome', 'Доска · Чёрно-белая', 'board', 'rare', 'Строгая чёрно-белая шахматная доска.', 'monochrome', false),
  ('board_green_white', 'Доска · Зелёно-белая', 'board', 'rare', 'Светлая зелёная и белая клетка.', 'green_white', false),
  ('board_blue_white', 'Доска · Сине-белая', 'board', 'epic', 'Холодное сине-белое сочетание.', 'blue_white', false),
  ('board_purple_white', 'Доска · Фиолетово-белая', 'board', 'epic', 'Фиолетовая и белая шахматная доска.', 'purple_white', false)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slot = EXCLUDED.slot,
  rarity = EXCLUDED.rarity,
  description = EXCLUDED.description,
  style_key = EXCLUDED.style_key,
  is_event = false,
  is_active = true;
