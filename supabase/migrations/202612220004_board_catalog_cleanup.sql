ALTER TABLE public.chess_cosmetics
  DROP CONSTRAINT IF EXISTS chess_cosmetics_style_key_check;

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
      'green',
      'purple',
      'turquoise',
      'monochrome',
      'green_white',
      'blue_white',
      'purple_white'
    )
  );

INSERT INTO public.chess_cosmetics
  (id, name, slot, rarity, description, style_key, is_event)
VALUES
  ('board_classic', 'Доска · Классическая синебелая', 'board', 'common', 'Классическая синебелая шахматная доска.', 'classic', false),
  ('board_wood', 'Доска · Коричнево-бежевая', 'board', 'common', 'Тёплая коричнево-бежевая шахматная доска.', 'wood', false),
  ('board_green_white', 'Доска · Зелёно-белая', 'board', 'rare', 'Светлая зелёная и белая шахматная доска.', 'green_white', false),
  ('board_monochrome', 'Доска · Чёрно-белая', 'board', 'rare', 'Строгая чёрно-белая шахматная доска.', 'monochrome', false)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slot = EXCLUDED.slot,
  rarity = EXCLUDED.rarity,
  description = EXCLUDED.description,
  style_key = EXCLUDED.style_key,
  is_event = false,
  is_active = true;

UPDATE public.chess_cosmetics
SET is_active = false
WHERE slot = 'board'
  AND style_key NOT IN (
    'classic',
    'wood',
    'green_white',
    'monochrome'
  );

UPDATE public.chess_cosmetics
SET is_active = true
WHERE slot = 'board'
  AND style_key IN (
    'classic',
    'wood',
    'green_white',
    'monochrome'
  );

UPDATE public.chess_user_loadout
SET cosmetic_id = (
  SELECT id
  FROM public.chess_cosmetics
  WHERE slot = 'board'
    AND style_key = 'classic'
    AND is_active
  LIMIT 1
)
WHERE slot = 'board'
  AND cosmetic_id IN (
    SELECT id
    FROM public.chess_cosmetics
    WHERE slot = 'board'
      AND style_key NOT IN (
        'classic',
        'wood',
        'green_white',
        'monochrome'
      )
  );

UPDATE public.chess_cosmetics
SET name = 'Доска · Классическая синебелая',
    description = 'Классическая синебелая шахматная доска.'
WHERE slot = 'board'
  AND style_key = 'classic';

UPDATE public.chess_cosmetics
SET name = 'Доска · Коричнево-бежевая',
    description = 'Тёплая коричнево-бежевая шахматная доска.'
WHERE slot = 'board'
  AND style_key = 'wood';

UPDATE public.chess_cosmetics
SET name = 'Доска · Зелёно-белая',
    description = 'Светлая зелёная и белая шахматная доска.'
WHERE slot = 'board'
  AND style_key = 'green_white';

UPDATE public.chess_cosmetics
SET name = 'Доска · Чёрно-белая',
    description = 'Строгая чёрно-белая шахматная доска.'
WHERE slot = 'board'
  AND style_key = 'monochrome';
