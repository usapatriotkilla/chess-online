export const PIECE_SLOTS = [
  { id: 'pawn', label: 'Пешка', symbol: '♙', group: 'pieces' },
  { id: 'knight', label: 'Конь', symbol: '♘', group: 'pieces' },
  { id: 'bishop', label: 'Слон', symbol: '♗', group: 'pieces' },
  { id: 'rook', label: 'Ладья', symbol: '♖', group: 'pieces' },
  { id: 'queen', label: 'Ферзь', symbol: '♕', group: 'pieces' },
  { id: 'king', label: 'Король', symbol: '♔', group: 'pieces' },
]

export const COSMETIC_SLOTS = [
  ...PIECE_SLOTS,
  { id: 'board', label: 'Доска', symbol: '▦', group: 'board' },
]

export const PIECE_STYLE_OPTIONS = [
  { id: 'classic', label: 'Классический' },
  { id: 'volumetric', label: 'Объёмный' },
  { id: 'outline', label: 'Контурный' },
]

export const PIECE_COLOR_OPTIONS = [
  { id: 'classic', label: 'Стандартный' },
  { id: 'green', label: 'Зелёный' },
  { id: 'purple', label: 'Фиолетовый' },
  { id: 'turquoise', label: 'Бирюзовый' },
]

export const BOARD_STYLE_OPTIONS = [
  { id: 'classic', label: 'Классическая синебелая' },
  { id: 'wood', label: 'Коричнево-бежевая' },
  { id: 'monochrome', label: 'Чёрно-белая' },
  { id: 'green_white', label: 'Зелёно-белая' },
]

export const RARITIES = {
  common: { label: 'Обычный', className: 'common' },
  rare: { label: 'Редкий', className: 'rare' },
  epic: { label: 'Эпический', className: 'epic' },
  legendary: { label: 'Легендарный', className: 'legendary' },
}

export const CHEST_CATALOG = [
  {
    id: 'wooden',
    name: 'Ледяной сундук',
    subtitle: 'Первый шаг в коллекцию',
    price: 250,
    icon: '▣',
    odds: [
      ['common', 74],
      ['rare', 22],
      ['epic', 3.5],
      ['legendary', 0.5],
    ],
  },
  {
    id: 'silver',
    name: 'Серебряный сундук',
    subtitle: 'Больше шансов на редкость',
    price: 650,
    icon: '❖',
    odds: [
      ['common', 35],
      ['rare', 48],
      ['epic', 15],
      ['legendary', 2],
    ],
  },
  {
    id: 'epic',
    name: 'Эпический сундук',
    subtitle: 'Сильный шанс на эпический стиль',
    price: 1600,
    icon: '✧',
    odds: [
      ['common', 10],
      ['rare', 35],
      ['epic', 45],
      ['legendary', 10],
    ],
  },
  {
    id: 'legendary',
    name: 'Королевский сундук',
    subtitle: 'Легендарное содержимое',
    price: 4200,
    icon: '♛',
    odds: [
      ['rare', 10],
      ['epic', 55],
      ['legendary', 35],
    ],
  },
  {
    id: 'event',
    name: 'Сундук коллекционера',
    subtitle: 'Редкие, эпические и легендарные предметы',
    price: 1000,
    icon: '✺',
    odds: [
      ['rare', 60],
      ['epic', 30],
      ['legendary', 10],
    ],
  },
]

export const DEFAULT_COSMETIC_LOADOUT = {
  ...Object.fromEntries(COSMETIC_SLOTS.map((slot) => [slot.id, 'classic'])),
  pieceStyle: 'classic',
  pieceColor: 'classic',
}

const styleKeys = new Set([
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
  'purple_white',
  'frost',
  'ocean',
  'amethyst',
  'ember',
  'rose',
  'solar',
  'obsidian',
  'celestial',
  'aurora',
])

const boardStyleKeys = new Set(
  BOARD_STYLE_OPTIONS.map((option) => option.id),
)

const pieceStyleKeys = new Set(
  PIECE_STYLE_OPTIONS.map((option) => option.id),
)

const pieceColorKeys = new Set(
  PIECE_COLOR_OPTIONS.map((option) => option.id),
)

export function safeCosmeticStyle(styleKey) {
  return styleKeys.has(styleKey) ? styleKey : 'classic'
}

export function safeBoardStyle(styleKey) {
  return boardStyleKeys.has(styleKey) ? styleKey : 'classic'
}

export function safePieceStyle(styleKey) {
  return pieceStyleKeys.has(styleKey) ? styleKey : 'classic'
}

export function safePieceColor(colorKey) {
  return pieceColorKeys.has(colorKey) ? colorKey : 'classic'
}

export function cosmeticSlot(slotId) {
  return COSMETIC_SLOTS.find((slot) => slot.id === slotId)
}

export function pieceSlot(pieceType) {
  return {
    p: 'pawn',
    n: 'knight',
    b: 'bishop',
    r: 'rook',
    q: 'queen',
    k: 'king',
  }[pieceType]
}
