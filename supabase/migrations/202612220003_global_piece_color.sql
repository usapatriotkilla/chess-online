UPDATE public.chess_cosmetics
SET is_active = false
WHERE slot = 'board'
  AND style_key = 'outline';

UPDATE public.chess_cosmetics
SET is_active = false
WHERE slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
  AND style_key NOT IN ('classic', 'green', 'purple', 'turquoise');

INSERT INTO public.chess_user_inventory (user_id, cosmetic_id)
SELECT profile.id, cosmetic.id
FROM public.profiles AS profile
CROSS JOIN public.chess_cosmetics AS cosmetic
WHERE cosmetic.is_active
  AND cosmetic.slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
  AND cosmetic.style_key IN ('classic', 'green', 'purple', 'turquoise')
ON CONFLICT DO NOTHING;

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
