import lichessPuzzles from './puzzle-data.json';

export const PUZZLE_TYPE_FILTERS = [
  { id: 'mate-1', label: 'Мат в 1 ход' },
  { id: 'mate-2', label: 'Мат в 2 хода' },
  { id: 'mate-3', label: 'Мат в 3 хода' },
  { id: 'fork', label: 'Вилка' },
  { id: 'pin', label: 'Связка' },
  { id: 'double-attack', label: 'Двойной удар' },
  { id: 'endgame', label: 'Эндшпиль' },
  { id: 'other', label: 'Другие задачи' },
];

export const PUZZLE_TYPE_LABELS = Object.fromEntries(
  PUZZLE_TYPE_FILTERS.map((item) => [item.id, item.label]),
);

/**
 * Локальная подборка Lichess распространяется под лицензией CC0.
 *
 * В solutionUci записываются ВСЕ полуходы комбинации в формате UCI:
 * сначала ход решающего, затем ответ соперника, затем следующий ход и т.д.
 *
 * Прогресс локальных задач сохраняется в браузере.
 * Локальные задачи не начисляют серверные монеты.
 */
export const LOCAL_PUZZLES = lichessPuzzles;

function parseSolutionLine(value) {
  if (Array.isArray(value)) {
    return value.map((move) => String(move).trim().toLowerCase()).filter(Boolean);
  }

  if (typeof value !== 'string' || !value.trim()) {
    return [];
  }

  const text = value.trim();

  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed.map((move) => String(move).trim().toLowerCase()).filter(Boolean);
    }
  } catch {
    // Если строка не JSON, ниже читаем ходы через пробел или запятую.
  }

  return text
    .split(/[\s,]+/)
    .map((move) => move.trim().toLowerCase())
    .filter(Boolean);
}

function detectCategory(puzzle) {
  const values = [
    puzzle?.category,
    puzzle?.type,
    puzzle?.theme,
    puzzle?.title,
  ].flatMap((value) => (Array.isArray(value) ? value : [value]));

  const text = values.filter(Boolean).join(' ').toLowerCase();

  if (/mate.?in.?1|мат.{0,15}(?:в|за)\s*(?:1|один)/i.test(text)) return 'mate-1';
  if (/mate.?in.?2|мат.{0,15}(?:в|за)\s*(?:2|два)/i.test(text)) return 'mate-2';
  if (/mate.?in.?3|мат.{0,15}(?:в|за)\s*(?:3|три)/i.test(text)) return 'mate-3';
  if (/fork|вилк/i.test(text)) return 'fork';
  if (/pin|связк/i.test(text)) return 'pin';
  if (/double.?attack|двойн.{0,10}удар/i.test(text)) return 'double-attack';
  if (/endgame|эндшпил/i.test(text)) return 'endgame';

  return 'other';
}

export function getPuzzleRule(puzzle) {
  return {
    category: detectCategory(puzzle ?? {}),
    solutionUci: parseSolutionLine(
      puzzle?.solutionUci ?? puzzle?.solution_uci,
    ),
    hints: Array.isArray(puzzle?.hints)
      ? puzzle.hints
      : [],
    localOnly:
      puzzle?.localOnly === true ||
      puzzle?.source === 'local',
  };
}

export function getPuzzleTypeLabel(category) {
  return PUZZLE_TYPE_LABELS[category] ?? 'Другие задачи';
}
