UPDATE public.chess_cosmetics
SET is_active = false
WHERE slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
  AND style_key IN ('volumetric', 'outline');

UPDATE public.chess_user_loadout
SET cosmetic_id = (
  SELECT cosmetic.id
  FROM public.chess_cosmetics AS cosmetic
  WHERE cosmetic.slot = chess_user_loadout.slot
    AND cosmetic.style_key = 'classic'
    AND cosmetic.is_active
  LIMIT 1
)
WHERE slot IN ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
  AND cosmetic_id IN (
    SELECT id
    FROM public.chess_cosmetics
    WHERE style_key IN ('volumetric', 'outline')
  );
