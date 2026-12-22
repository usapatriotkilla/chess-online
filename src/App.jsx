import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { io } from 'socket.io-client'
import Lobby from './Lobby'
import GameAnalysis from './GameAnalysis'
import { supabase } from './supabase'
import {
  DEFAULT_COSMETIC_LOADOUT,
  pieceSlot,
  safeBoardStyle,
  safeCosmeticStyle,
  safePieceColor,
  safePieceStyle,
} from './cosmetics'
import {
  audioEngine,
  DEFAULT_AUDIO_SETTINGS,
  readAudioSettings,
  saveAudioSettings,
} from './audio'
import './App.css'
import './OnlineGame.css'

const files = 'abcdefgh'

const ROOM_COLOR_CHOICES = [
  { id: 'w', label: 'Белыми' },
  { id: 'b', label: 'Чёрными' },
  { id: 'random', label: 'Случайно' },
]

const BOT_LEVELS = {
  beginner: { label: 'Лёгкий', skill: 0, movetime: 150 },
  easy: { label: 'Лёгкий', skill: 4, movetime: 300 },
  medium: { label: 'Нормальный', skill: 9, movetime: 600 },
  hard: { label: 'Сложный', skill: 15, movetime: 1000 },
  expert: { label: 'Сложный', skill: 20, movetime: 1600 },
}

const BOT_RATING_CONFIGS = [
  { rating: 250, skill: 0, movetime: 140, randomMoveChance: 0.72 },
  { rating: 500, skill: 1, movetime: 190, randomMoveChance: 0.55 },
  { rating: 750, skill: 2, movetime: 260, randomMoveChance: 0.4 },
  { rating: 1000, skill: 3, movetime: 330, randomMoveChance: 0.3 },
  { rating: 1100, skill: 4, movetime: 390, randomMoveChance: 0.25 },
  { rating: 1400, skill: 6, movetime: 520, randomMoveChance: 0.18 },
  { rating: 1700, skill: 8, movetime: 680, randomMoveChance: 0.12 },
  { rating: 2000, skill: 10, movetime: 850, randomMoveChance: 0.08 },
  { rating: 2400, skill: 15, movetime: 1100, randomMoveChance: 0.04 },
  { rating: 2800, skill: 20, movetime: 1600, randomMoveChance: 0.01 },
]

function isKnightMoveTarget(from, to) {
  if (!from || !to) return false

  const fileDelta = Math.abs(files.indexOf(from[0]) - files.indexOf(to[0]))
  const rankDelta = Math.abs(Number(from[1]) - Number(to[1]))

  return (
    (fileDelta === 1 && rankDelta === 2) ||
    (fileDelta === 2 && rankDelta === 1)
  )
}

const BOT_AVATARS = {
  'Кот Ориентал': {
    src: '/bots/oriental-cat.png',
    position: '50% 32%',
    scale: 1.08,
  },
  ВВС: {
    src: '/bots/vvs-1.png',
    position: '50% 25%',
    scale: 1.18,
  },
  Вендин: {
    src: '/bots/vendin.png',
    position: '50% 34%',
    scale: 1.12,
  },
  Семен: {
    src: '/bots/semen.png',
    position: '50% 24%',
    scale: 1.14,
  },
  Хлопов: {
    src: '/bots/khlopov.png',
    position: '50% 22%',
    scale: 1.12,
  },
  Сафонов: {
    src: '/bots/safonov.png',
    position: '50% 25%',
    scale: 1.14,
  },
  Пастор: {
    src: '/bots/pastor.png',
    position: '50% 24%',
    scale: 1.14,
  },
  Смекта: {
    src: '/bots/smecta.png',
    position: '50% 22%',
    scale: 1.12,
  },
  Момот: {
    src: '/bots/momot.png',
    position: '50% 22%',
    scale: 1.12,
  },
  Курбатов: {
    src: '/bots/kurbatov.png',
    position: '50% 24%',
    scale: 1.12,
  },
}

function getBotEngineConfig(rating) {
  const numericRating = Number(rating)
  const safeRating = Number.isFinite(numericRating)
    ? Math.min(3000, Math.max(200, numericRating))
    : 500

  return (
    BOT_RATING_CONFIGS.slice()
      .reverse()
      .find((config) => safeRating >= config.rating) ||
    BOT_RATING_CONFIGS[0]
  )
}

function getBotReplyDelay(rating) {
  const numericRating = Number(rating)
  const safeRating = Number.isFinite(numericRating)
    ? Math.min(3000, Math.max(200, numericRating))
    : 500
  const progress = (safeRating - 200) / 2800
  const minDelay = Math.round(390 + progress * 170)
  const maxDelay = Math.round(720 + progress * 280)

  return minDelay + Math.floor(Math.random() * (maxDelay - minDelay + 1))
}

const TIME_CONTROLS = [
  {
    id: 'bullet_1_0',
    group: 'Bullet',
    label: '1 + 0',
    description: '1 минута, без добавления',
  },
  {
    id: 'bullet_2_1',
    group: 'Bullet',
    label: '2 + 1',
    description: '2 минуты и 1 секунда за ход',
  },
  {
    id: 'blitz_3_0',
    group: 'Blitz',
    label: '3 + 0',
    description: '3 минуты, без добавления',
  },
  {
    id: 'blitz_3_2',
    group: 'Blitz',
    label: '3 + 2',
    description: '3 минуты и 2 секунды за ход',
  },
  {
    id: 'blitz_5_0',
    group: 'Blitz',
    label: '5 + 0',
    description: '5 минут, без добавления',
  },
  {
    id: 'blitz_5_3',
    group: 'Blitz',
    label: '5 + 3',
    description: '5 минут и 3 секунды за ход',
  },
  {
    id: 'rapid_10_0',
    group: 'Rapid',
    label: '10 + 0',
    description: '10 минут, без добавления',
  },
  {
    id: 'rapid_15_10',
    group: 'Rapid',
    label: '15 + 10',
    description: '15 минут и 10 секунд за ход',
  },
]

const BOT_OPENING_LINES = {
  italian: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'],
  sicilian: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4'],
  french: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1c3', 'g8f6'],
  caro_kann: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'b1c3', 'd5e4'],
  scandinavian: ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5'],
  slav: [
    'd2d4',
    'd7d5',
    'c2c4',
    'c7c6',
    'g1f3',
    'g8f6',
    'b1c3',
    'd5c4',
  ],
  kings_indian: [
    'd2d4',
    'g8f6',
    'c2c4',
    'g7g6',
    'b1c3',
    'f8g7',
    'e2e4',
    'd7d6',
  ],
}

const pieceSymbols = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
}

function getStoredRoomId() {
  if (typeof window === 'undefined') return ''

  try {
    return window.sessionStorage.getItem('chess-online-room') || ''
  } catch {
    return ''
  }
}

function getOpeningReply(openingId, game, botColor) {
  const line = BOT_OPENING_LINES[openingId]
  if (!line || game.turn() !== botColor) return null

  const history = game.history({ verbose: true }).map((move) => {
    return `${move.from}${move.to}${move.promotion || ''}`
  })

  if (history.length >= line.length) return null

  for (let index = 0; index < history.length; index += 1) {
    if (history[index] !== line[index]) return null
  }

  const expectedMove = line[history.length]
  if (!expectedMove) return null

  const isLegal = game.moves({ verbose: true }).some((move) => {
    return `${move.from}${move.to}${move.promotion || ''}` === expectedMove
  })

  return isLegal ? expectedMove : null
}

function gameFromRoomState(state) {
  if (typeof state?.pgn === 'string') {
    try {
      const restoredGame = new Chess()

      if (state.pgn.trim()) {
        restoredGame.loadPgn(state.pgn)
      }

      if (!state.fen || restoredGame.fen() === state.fen) {
        return restoredGame
      }
    } catch {
      // Если PGN прочитать не удалось, используем FEN комнаты.
    }
  }

  return state?.fen ? new Chess(state.fen) : new Chess()
}

/**
 * Создаёт копию партии, сохраняя последовательность ходов.
 * Если восстановить историю не получилось, возвращает позицию из FEN.
 */
function cloneGameWithHistory(sourceGame) {
  if (!sourceGame || typeof sourceGame.fen !== 'function') {
    return new Chess()
  }

  const currentFen = sourceGame.fen()

  try {
    const pgn =
      typeof sourceGame.pgn === 'function' ? sourceGame.pgn() : ''

    if (typeof pgn === 'string' && pgn.trim()) {
      const restoredGame = new Chess()
      restoredGame.loadPgn(pgn)

      if (restoredGame.fen() === currentFen) {
        return restoredGame
      }
    }
  } catch {
    // Если PGN не загрузился, попробуем восстановить ходы отдельно.
  }

  try {
    const headers =
      typeof sourceGame.header === 'function'
        ? sourceGame.header()
        : {}

    const initialFen = headers?.FEN
    const restoredGame = initialFen
      ? new Chess(initialFen)
      : new Chess()

    const history =
      typeof sourceGame.history === 'function'
        ? sourceGame.history({ verbose: true })
        : []

    for (const move of history) {
      restoredGame.move({
        from: move.from,
        to: move.to,
        ...(move.promotion ? { promotion: move.promotion } : {}),
      })
    }

    if (restoredGame.fen() === currentFen) {
      return restoredGame
    }
  } catch {
    // Если история не восстановилась, ниже используем FEN.
  }

  return new Chess(currentFen)
}

function getStatus(game) {
  if (game.isCheckmate()) {
    return game.turn() === 'w'
      ? 'Мат — победили чёрные'
      : 'Мат — победили белые'
  }

  if (game.isDraw()) return 'Ничья'

  const side = game.turn() === 'w' ? 'белых' : 'чёрных'
  return game.isCheck() ? `Шах — ход ${side}` : `Ход ${side}`
}

function getBotSpeech({
  botName,
  botThinking,
  game,
  botColor,
  moveCount,
}) {
  if (botThinking) return `${botName} думает: сейчас найду хороший ход…`

  if (game.isCheckmate()) {
    return game.turn() === botColor
      ? 'Ты меня поймал. Хорошая партия!'
      : 'Мат! Я выиграл эту партии.'
  }

  if (game.isDraw()) return 'Ничья. Партия получилась ровной.'

  if (game.isCheck()) {
    return game.turn() === botColor
      ? 'Шах мне! Нужно искать выход.'
      : 'Шах! Не расслабляйся.'
  }

  if (moveCount === 0) return `${botName} готов. Начинаем!`
  if (moveCount < 4) return 'Хороший старт. Посмотрим, что ты приготовил.'
  if (moveCount < 10) return 'Интересный ход. Я тоже хочу поострее.'
  if (moveCount < 20) return 'Позиция становится напряжённой.'

  return 'До конца партии ещё далеко. Будем играть!'
}

function formatClock(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = String(totalSeconds % 60).padStart(2, '0')

  return `${minutes}:${seconds}`
}

function getResultTitle(result, ownColor) {
  if (!result) return 'Партия завершена'
  if (result.result === 'draw') return 'Ничья'

  const winningColor = result.result === 'white_win' ? 'w' : 'b'
  return winningColor === ownColor ? 'Ты победил!' : 'Победил соперник'
}

function getResultReason(reason) {
  const reasons = {
    checkmate: 'Партия закончилась матом.',
    resignation: 'Игрок сдался.',
    timeout: 'Время одного из игроков закончилось.',
    draw_agreement: 'Игроки согласились на ничью.',
    stalemate: 'Пат.',
    insufficient_material: 'Недостаточно материала для мата.',
    threefold_repetition: 'Троекратное повторение позиции.',
    fifty_move_rule: 'Правило пятидесяти ходов.',
    draw: 'Партия завершилась вничью.',
  }

  return reasons[reason] || 'Партия завершена.'
}

function getSquarePoint(square, blackPerspective) {
  if (typeof square !== 'string' || square.length < 2) return null

  const fileIndex = files.indexOf(square[0])
  const rank = Number(square[1])

  if (fileIndex < 0 || rank < 1 || rank > 8) return null

  const column = blackPerspective ? 7 - fileIndex : fileIndex
  const row = blackPerspective ? rank - 1 : 8 - rank

  return {
    x: (column + 0.5) * 12.5,
    y: (row + 0.5) * 12.5,
  }
}

function BoardAnnotations({
  arrows,
  circles,
  preview,
  blackPerspective,
}) {
  function point(square) {
    const value = getSquarePoint(square, blackPerspective)
    return value ? { x: value.x * 8, y: value.y * 8 } : null
  }

  function renderShape(
    from,
    to,
    key,
    isPreview = false,
    isKnightMove = false,
  ) {
    const start = point(from)
    const end = point(to)
    if (!start || !end) return null

    if (isKnightMove) {
      const dx = end.x - start.x
      const dy = end.y - start.y
      let path = ''

      if (dx !== 0 && dy !== 0) {
        const corner =
          Math.abs(dx) >= Math.abs(dy)
            ? { x: end.x, y: start.y }
            : { x: start.x, y: end.y }

        path = `M ${start.x} ${start.y} L ${corner.x} ${corner.y} L ${end.x} ${end.y}`
      } else {
        const bend = 50
        const first =
          dx === 0
            ? { x: start.x + bend, y: start.y }
            : { x: start.x, y: start.y + bend }
        const second =
          dx === 0
            ? { x: start.x + bend, y: end.y }
            : { x: end.x, y: start.y + bend }

        path = `M ${start.x} ${start.y} L ${first.x} ${first.y} L ${second.x} ${second.y} L ${end.x} ${end.y}`
      }

      return (
        <path
          key={key}
          className={`board-annotation-arrow ${
            isPreview ? 'is-preview' : ''
          }`}
          d={path}
          fill="none"
          markerEnd="url(#board-arrowhead)"
        />
      )
    }

    if (from === to) {
      return (
        <rect
          key={key}
          className={`board-annotation-square ${
            isPreview ? 'is-preview' : ''
          }`}
          x={start.x - 50}
          y={start.y - 50}
          width="100"
          height="100"
          rx="8"
        />
      )
    }

    return (
      <line
        key={key}
        className={`board-annotation-arrow ${
          isPreview ? 'is-preview' : ''
        }`}
        x1={start.x}
        y1={start.y}
        x2={end.x}
        y2={end.y}
        markerEnd="url(#board-arrowhead)"
      />
    )
  }

  return (
    <svg
      className="board-annotations"
      viewBox="0 0 800 800"
      aria-hidden="true"
    >
      <defs>
        <marker
          id="board-arrowhead"
          markerWidth="28"
          markerHeight="28"
          refX="14"
          refY="14"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M 0 0 L 28 14 L 0 28 z" />
        </marker>
      </defs>

      {circles.map((square, index) =>
        renderShape(square, square, `circle-${square}-${index}`),
      )}
      {arrows.map((arrow, index) =>
        renderShape(
          arrow.from,
          arrow.to,
          `arrow-${arrow.from}-${arrow.to}-${index}`,
          false,
          arrow.isKnightMove,
        ),
      )}
      {preview &&
        (preview.kind === 'square'
          ? renderShape(preview.from, preview.from, 'preview', true)
          : renderShape(
              preview.from,
              preview.to,
              'preview',
              true,
              isKnightMoveTarget(preview.from, preview.to),
            ))}

    </svg>
  )
}

function AnalysisSquareBadge({ annotation }) {
  if (!annotation) return null

  const symbols = {
    brilliant: '◆',
    best: '!',
    good: '!',
    inaccuracy: '?',
    mistake: '?',
    blunder: '??',
    unknown: '·',
  }

  const title =
    annotation.kind === 'brilliant'
      ? 'Эвристическая метка; это не официальная классификация Chess.com.'
      : annotation.label

  return (
    <span
      className={`analysis-square-badge is-${annotation.kind}`}
      role="img"
      aria-label={annotation.label}
      title={title}
    >
      {annotation.kind === 'book' ? (
        <svg
          className="analysis-book-icon"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M4 5.5h4.4A3.6 3.6 0 0 1 12 9.1V19a3.4 3.4 0 0 0-3.4-3.4H4z" />
          <path d="M20 5.5h-4.4A3.6 3.6 0 0 0 12 9.1V19a3.4 3.4 0 0 1 3.4-3.4H20z" />
          <path d="M7 8h2M7 11h2M15 8h2M15 11h2" />
        </svg>
      ) : (
        symbols[annotation.kind] || '·'
      )}
    </span>
  )
}

function App({
  profile,
  profileLoading,
  profileError,
  onLogout,
  onProfileUpdate,
}) {
  const socket = useMemo(
    () =>
      io(
        import.meta.env.DEV
          ? 'http://localhost:3001'
          : window.location.origin,
        { autoConnect: false },
      ),
    [],
  )

  const pendingActionRef = useRef(null)
  const pendingFriendInviteRef = useRef(null)
  const activeRoomIdRef = useRef(getStoredRoomId())
  const processedMatchRewardRef = useRef('')
  const profileUpdateRef = useRef(onProfileUpdate)
  const stockfishRef = useRef(null)
  const gameRef = useRef(null)
  const previousAudioGameRef = useRef(null)
  const botActiveRef = useRef(false)
  const botPendingFenRef = useRef(null)
  const botReplyTimerRef = useRef(null)
  const boardRef = useRef(null)
  const dragRef = useRef(null)
  const annotationRef = useRef(null)
  const suppressBoardClickRef = useRef(false)

  const [screen, setScreen] = useState('home')
  const [game, setGame] = useState(() => new Chess())
  const [roomState, setRoomState] = useState(null)
  const [roomInput, setRoomInput] = useState(getStoredRoomId)
  const [roomError, setRoomError] = useState('')
  const [connected, setConnected] = useState(false)
  const [copied, setCopied] = useState(false)
  const [selectedSquare, setSelectedSquare] = useState(null)
  const [legalMoves, setLegalMoves] = useState([])
  const [lastMove, setLastMove] = useState(null)
  const [dragPreview, setDragPreview] = useState(null)
  const [annotationPreview, setAnnotationPreview] = useState(null)
  const [boardAnnotations, setBoardAnnotations] = useState({
    arrows: [],
    circles: [],
  })

  const [showTimePicker, setShowTimePicker] = useState(false)
  const [selectedTimeControlId, setSelectedTimeControlId] =
    useState('blitz_5_0')
  const [roomColorChoice, setRoomColorChoice] = useState('w')
  const [clockSnapshot, setClockSnapshot] = useState(null)
  const [clockNow, setClockNow] = useState(Date.now())

  const [botLevel, setBotLevel] = useState('beginner')
  const [botProfile, setBotProfile] = useState({
    name: 'Кот Ориентал',
    rating: 250,
    opening: 'none',
  })
  const botProfileRef = useRef(botProfile)
  const [botPlayerColor, setBotPlayerColor] = useState('w')
  const [engineReady, setEngineReady] = useState(false)
  const [botThinking, setBotThinking] = useState(false)
  const [botError, setBotError] = useState('')

  useEffect(() => {
    botProfileRef.current = botProfile
  }, [botProfile])

  const [showGameAnalysis, setShowGameAnalysis] = useState(false)
  const [reviewPosition, setReviewPosition] = useState(null)
  const [cosmeticLoadout, setCosmeticLoadout] = useState(
    DEFAULT_COSMETIC_LOADOUT,
  )
  const [, setLastCapture] = useState(null)
  const [audioSettings, setAudioSettings] = useState(readAudioSettings)
  const [audioError, setAudioError] = useState('')
  const audioSettingsRef = useRef(audioSettings)

  gameRef.current = game
  const cosmeticLoadoutRef = useRef(cosmeticLoadout)
  cosmeticLoadoutRef.current = cosmeticLoadout

  useEffect(() => {
    audioSettingsRef.current = audioSettings
  }, [audioSettings])

  useEffect(() => {
    profileUpdateRef.current = onProfileUpdate
  }, [onProfileUpdate])

  async function updateAudioSettings(patch) {
    const nextSettings = {
      ...DEFAULT_AUDIO_SETTINGS,
      ...audioSettings,
      ...patch,
    }

    try {
      saveAudioSettings(nextSettings)
      audioSettingsRef.current = nextSettings
      setAudioSettings(nextSettings)
      setAudioError('')

      if (
        patch.musicEnabled !== undefined ||
        patch.musicVolume !== undefined
      ) {
        if (nextSettings.musicEnabled && screen === 'home') {
          await audioEngine.startMusic(nextSettings.musicVolume)
        } else if (!nextSettings.musicEnabled || screen !== 'home') {
          audioEngine.stopMusic()
        }
      }
    } catch (error) {
      const message =
        error?.message || 'Не удалось изменить настройки звука.'
      setAudioError(message)
      throw new Error(message)
    }
  }

  function playAudioEffect(action) {
    if (!audioSettingsRef.current.soundEffectsEnabled) return

    audioEngine
      .resumeContext()
      .then(action)
      .catch((error) => {
        setAudioError(
          error?.message || 'Не удалось воспроизвести звук.',
        )
      })
  }

  function playPuzzleMoveAudio(move, status) {
    playAudioEffect(() =>
      audioEngine.playMove(move, {
        volume: audioSettingsRef.current.effectsVolume,
        ...status,
      }),
    )
  }

  useEffect(() => {
    const settings = audioSettingsRef.current

    if (screen === 'home' && settings.musicEnabled) {
      audioEngine
        .startMusic(settings.musicVolume)
        .catch((error) => {
          setAudioError(
            error?.message || 'Не удалось включить музыку главного меню.',
          )
        })
    } else {
      audioEngine.stopMusic()
    }

    return () => audioEngine.stopMusic()
  }, [screen])

  useEffect(() => {
    function handleButtonClick(event) {
      const button = event.target?.closest?.('button')
      if (
        !button ||
        button.classList.contains('square') ||
        button.closest('.chessboard') ||
        button.classList.contains('puzzle-square') ||
        button.closest('.puzzle-board-grid') ||
        button.dataset.audioSilent === 'true'
      ) {
        return
      }

      const volume = audioSettingsRef.current.effectsVolume
      playAudioEffect(() =>
        audioEngine.playUiClick(volume),
      )
    }

    document.addEventListener('click', handleButtonClick, true)
    return () =>
      document.removeEventListener('click', handleButtonClick, true)
  }, [])

  useEffect(() => {
    const moveHistory = game.history({ verbose: true })
    const isOnlineReady =
      screen === 'online' && roomState?.status === 'playing'
    const isReady =
      screen === 'bot' || screen === 'local' || isOnlineReady
    const isFinished =
      screen === 'online'
        ? roomState?.status === 'finished'
        : screen !== 'home' && game.isGameOver()
    const previous = previousAudioGameRef.current

    if (previous && audioSettingsRef.current.soundEffectsEnabled) {
      if (
        (isReady && !previous.isReady) ||
        (isReady &&
          moveHistory.length === 0 &&
          previous.moveCount > 0 &&
          game.fen() !== previous.fen)
      ) {
        playAudioEffect(() =>
          audioEngine.playGameStart(
            audioSettingsRef.current.effectsVolume,
          ),
        )
      } else if (moveHistory.length > previous.moveCount) {
        const latestMove = moveHistory[moveHistory.length - 1]

        playAudioEffect(() =>
          audioEngine.playMove(latestMove, {
            volume: audioSettingsRef.current.effectsVolume,
            inCheck: game.isCheck(),
            isCheckmate: game.isCheckmate(),
            isDraw: game.isDraw(),
          }),
        )
      } else if (isFinished && !previous.isFinished) {
        playAudioEffect(() =>
          audioEngine.playGameEnd(
            audioSettingsRef.current.effectsVolume,
          ),
        )
      }
    }

    previousAudioGameRef.current = {
      fen: game.fen(),
      moveCount: moveHistory.length,
      isReady,
      isFinished,
    }
  }, [game, roomState, screen])

  useEffect(() => {
    const handleConnect = () => {
      setConnected(true)
      setRoomError('')
      socket.emit('updateCosmetics', cosmeticLoadoutRef.current)

      const action = pendingActionRef.current
      pendingActionRef.current = null

      if (action) {
        action()
      } else if (activeRoomIdRef.current) {
        socket.emit('joinRoom', activeRoomIdRef.current)
      }
    }

    const handleDisconnect = () => {
      setConnected(false)
    }

    const handleRoomState = (state) => {
      if (botPendingFenRef.current) {
        stockfishRef.current?.postMessage('stop')
      }

      botActiveRef.current = false
      botPendingFenRef.current = null
      setBotThinking(false)

      const nextGame = gameFromRoomState(state)
      const history = nextGame.history({ verbose: true })
      const latestMove = history[history.length - 1]
      let resultError = ''

      if (
        state.result?.saveStatus === 'saved' &&
        state.result.matchId &&
        processedMatchRewardRef.current !== state.result.matchId
      ) {
        const playerKey = state.playerColor === 'b' ? 'black' : 'white'
        const coins = Number(
          state.result.saveData?.[`${playerKey}_coins_after`],
        )
        const rating = Number(
          state.result.saveData?.[`${playerKey}_rating_after`],
        )

        if (Number.isFinite(coins) && Number.isFinite(rating)) {
          profileUpdateRef.current?.({ coins, rating })
        } else {
          resultError =
            'Партия сохранена, но сервер не вернул обновлённый баланс. Проверь миграцию экономики.'
        }

        processedMatchRewardRef.current = state.result.matchId
      }

      gameRef.current = nextGame
      activeRoomIdRef.current = state.roomId

      try {
        window.sessionStorage.setItem('chess-online-room', state.roomId)
      } catch {
        // Игра продолжится, даже если браузер запретил sessionStorage.
      }

      if (state.clock) {
        setClockSnapshot({
          ...state.clock,
          roomId: state.roomId,
          receivedAt: Date.now(),
        })
      }

      if (state.status === 'playing') {
        setShowGameAnalysis(false)
        setReviewPosition(null)
      }

      setRoomState(state)
      setGame(nextGame)
      setScreen('online')
      setSelectedSquare(null)
      setLegalMoves([])
      setLastMove(latestMove ? [latestMove.from, latestMove.to] : null)
      setLastCapture(
        latestMove?.captured
          ? { square: latestMove.to, color: latestMove.color }
          : null,
      )
      setRoomError(resultError)

      const friendUserId = pendingFriendInviteRef.current
      if (friendUserId && state.status === 'waiting') {
        pendingFriendInviteRef.current = null
        supabase
          .rpc('create_chess_game_invite', {
            p_friend_user_id: friendUserId,
            p_room_code: state.roomId,
          })
          .then(({ error }) => {
            if (error) throw error
            setRoomError('Приглашение отправлено другу.')
          })
          .catch((error) => {
            setRoomError(
              `Не удалось отправить приглашение: ${
                error?.message || String(error)
              }`,
            )
          })
      }
    }

    const handleRoomClock = (snapshot) => {
      if (
        snapshot?.roomId &&
        activeRoomIdRef.current &&
        snapshot.roomId !== activeRoomIdRef.current
      ) {
        return
      }

      setClockSnapshot({
        ...snapshot,
        receivedAt: Date.now(),
      })
    }

    const handleRoomError = (message) => {
      setRoomError(String(message || 'Ошибка онлайн-партии.'))
    }

    const handleConnectError = (error) => {
      setRoomError(
        error?.message ||
          'Не удалось подключиться. Проверь, что шахматный сервер запущен.',
      )
    }

    const authListener = supabase.auth.onAuthStateChange((event, session) => {
      socket.auth = session?.access_token
        ? { accessToken: session.access_token }
        : {}

      if (event === 'SIGNED_OUT') {
        pendingActionRef.current = null
        activeRoomIdRef.current = null
        socket.disconnect()

        try {
          window.sessionStorage.removeItem('chess-online-room')
        } catch {
          // Ничего делать не нужно.
        }
      }
    })

    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)
    socket.on('roomState', handleRoomState)
    socket.on('roomClock', handleRoomClock)
    socket.on('roomError', handleRoomError)
    socket.on('connect_error', handleConnectError)

    return () => {
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
      socket.off('roomState', handleRoomState)
      socket.off('roomClock', handleRoomClock)
      socket.off('roomError', handleRoomError)
      socket.off('connect_error', handleConnectError)
      authListener?.data?.subscription?.unsubscribe()
      socket.disconnect()
    }
  }, [socket])

  useEffect(() => {
    if (socket.connected) {
      socket.emit('updateCosmetics', cosmeticLoadout)
    }
  }, [cosmeticLoadout, socket])

  useEffect(() => {
    let worker

    try {
      worker = new Worker('/stockfish/stockfish-19-lite-single.js')
    } catch {
      setBotError('Не удалось запустить Stockfish.')
      return undefined
    }

    stockfishRef.current = worker

    worker.onmessage = (event) => {
      const lines = String(event.data ?? '').split(/\r?\n/)

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line) continue

        if (line === 'uciok') {
          worker.postMessage('isready')
          continue
        }

        if (line === 'readyok') {
          setEngineReady(true)
          setBotError('')
          continue
        }

        const match = line.match(/^bestmove\s+(\S+)/)
        if (!match) continue

        const fen = botPendingFenRef.current

        if (
          !fen ||
          !botActiveRef.current ||
          gameRef.current?.fen() !== fen
        ) {
          continue
        }

        const uciMove = match[1]

        if (uciMove === '(none)' || uciMove === '0000') continue

        if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uciMove)) {
          setBotError('Stockfish вернул ход, который не удалось распознать.')
          continue
        }

        const level = getBotEngineConfig(botProfileRef.current?.rating)
        const replyDelay = getBotReplyDelay(
          botProfileRef.current?.rating,
        )

        window.clearTimeout(botReplyTimerRef.current)
        botReplyTimerRef.current = window.setTimeout(() => {
          if (
            !botActiveRef.current ||
            botPendingFenRef.current !== fen ||
            gameRef.current?.fen() !== fen
          ) {
            return
          }

          let selectedUciMove = uciMove

          if (Math.random() < level.randomMoveChance) {
            const legalMoves = gameRef.current.moves({ verbose: true })
            const randomMove =
              legalMoves[
                Math.floor(Math.random() * legalMoves.length)
              ]

            if (randomMove) {
              selectedUciMove =
                `${randomMove.from}${randomMove.to}${randomMove.promotion ?? ''}`
            }
          }

          const nextGame = cloneGameWithHistory(gameRef.current)

          try {
            const move = nextGame.move({
              from: selectedUciMove.slice(0, 2),
              to: selectedUciMove.slice(2, 4),
              promotion: selectedUciMove[4] ?? 'q',
            })

            gameRef.current = nextGame
            setGame(nextGame)
            setLastMove([move.from, move.to])
            setLastCapture(
              move.captured
                ? { square: move.to, color: move.color }
                : null,
            )
            setSelectedSquare(null)
            setLegalMoves([])
          } catch {
            setBotError(
              'Не удалось применить ход Stockfish. Начни новую партию.',
            )
          } finally {
            botPendingFenRef.current = null
            botReplyTimerRef.current = null
            setBotThinking(false)
          }
        }, replyDelay)
      }
    }

    worker.onerror = () => {
      botPendingFenRef.current = null
      botActiveRef.current = false
      setEngineReady(false)
      setBotThinking(false)
      setBotError(
        'Stockfish не загрузился. Проверь файлы в public/stockfish.',
      )
    }

    worker.postMessage('uci')

    return () => {
      botActiveRef.current = false
      botPendingFenRef.current = null
      window.clearTimeout(botReplyTimerRef.current)
      botReplyTimerRef.current = null
      worker.terminate()

      if (stockfishRef.current === worker) {
        stockfishRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    const botColor = botPlayerColor === 'w' ? 'b' : 'w'

    if (
      screen !== 'bot' ||
      !botActiveRef.current ||
      !engineReady ||
      botThinking ||
      game.turn() !== botColor ||
      game.isGameOver()
    ) {
      return
    }

    const fen = game.fen()
    let openingMove = getOpeningReply(
      botProfile?.opening,
      game,
      botColor,
    )

    if (openingMove) {
      try {
        const validationGame = cloneGameWithHistory(gameRef.current)
        validationGame.move({
          from: openingMove.slice(0, 2),
          to: openingMove.slice(2, 4),
          promotion: openingMove[4] ?? 'q',
        })
      } catch {
        openingMove = null
      }
    }

    if (openingMove) {
      const openingFen = fen
      const replyDelay = getBotReplyDelay(botProfile?.rating)
      setBotThinking(true)
      setBotError('')

      window.clearTimeout(botReplyTimerRef.current)
      botReplyTimerRef.current = window.setTimeout(() => {
        if (
          !botActiveRef.current ||
          gameRef.current?.fen() !== openingFen
        ) {
          return
        }

        try {
          const nextGame = cloneGameWithHistory(gameRef.current)
          const move = nextGame.move({
            from: openingMove.slice(0, 2),
            to: openingMove.slice(2, 4),
            promotion: openingMove[4] ?? 'q',
          })

          gameRef.current = nextGame
          setGame(nextGame)
          setLastMove([move.from, move.to])
          setLastCapture(
            move.captured
              ? { square: move.to, color: move.color }
              : null,
          )
          setSelectedSquare(null)
          setLegalMoves([])
          setBotError('')
        } catch {
          // Если линия дебюта не подходит к позиции, ответит Stockfish.
        } finally {
          botReplyTimerRef.current = null
          setBotThinking(false)
        }
      }, replyDelay)

      return
    }

    const worker = stockfishRef.current
    if (!worker) return

    const level = getBotEngineConfig(botProfile?.rating)

    botPendingFenRef.current = fen
    setBotThinking(true)
    setBotError('')

    try {
      worker.postMessage('ucinewgame')
      worker.postMessage(`setoption name Skill Level value ${level.skill}`)
      worker.postMessage(`position fen ${fen}`)
      worker.postMessage(`go movetime ${level.movetime}`)
    } catch {
      botPendingFenRef.current = null
      setBotThinking(false)
      setBotError('Не удалось передать позицию Stockfish.')
    }
  }, [
    screen,
    game,
    botLevel,
    botProfile?.opening,
    botProfile?.rating,
    botPlayerColor,
    engineReady,
    botThinking,
  ])

  useEffect(() => {
    if (screen !== 'online') return undefined

    const timer = window.setInterval(() => {
      setClockNow(Date.now())
    }, 150)

    return () => window.clearInterval(timer)
  }, [screen])

  async function sendOnlineEvent(eventName, data) {
    setRoomError('')

    try {
      const { data: sessionData, error } = await supabase.auth.getSession()

      if (error) {
        throw error
      }

      const accessToken = sessionData?.session?.access_token

      if (!accessToken) {
        setRoomError('Войди в аккаунт Supabase, чтобы играть онлайн.')
        return
      }

      socket.auth = { accessToken }

      const send = () => socket.emit(eventName, data)

      if (socket.connected) {
        send()
      } else {
        pendingActionRef.current = send
        socket.connect()
      }
    } catch (error) {
      setRoomError(error?.message || 'Не удалось проверить сессию Supabase.')
    }
  }

  function stopOnlineSession() {
    pendingActionRef.current = null
    pendingFriendInviteRef.current = null
    activeRoomIdRef.current = null
    socket.disconnect()

    try {
      window.sessionStorage.removeItem('chess-online-room')
    } catch {
      // Ничего делать не нужно.
    }

    setConnected(false)
    setRoomState(null)
    setClockSnapshot(null)
  }

  function joinRoom(roomCode) {
    const code = String(roomCode || roomInput).trim().toUpperCase()

    if (!code) {
      setRoomError('Сначала введи код комнаты.')
      return
    }

    sendOnlineEvent('joinRoom', code)
  }

  function openCreateRoom(colorChoice = 'w', friendUserId = null) {
    setRoomError('')
    pendingFriendInviteRef.current = friendUserId
    setRoomColorChoice(
      colorChoice === 'b' || colorChoice === 'random'
        ? colorChoice
        : 'w',
    )
    setShowTimePicker(true)
  }

  function createRoom() {
    setShowTimePicker(false)
    sendOnlineEvent('createRoom', {
      timeControlId: selectedTimeControlId,
      playerColor: roomColorChoice,
    })
  }

  function startBotGame(colorChoice = 'w') {
    if (!engineReady || botThinking) return

    const selectedColor =
      colorChoice === 'random'
        ? Math.random() < 0.5
          ? 'w'
          : 'b'
        : colorChoice === 'b'
          ? 'b'
          : 'w'

    stopOnlineSession()
    window.clearTimeout(botReplyTimerRef.current)
    botReplyTimerRef.current = null

    botActiveRef.current = true
    botPendingFenRef.current = null
    setBotThinking(false)
    setBotPlayerColor(selectedColor)
    setShowGameAnalysis(false)
    setReviewPosition(null)

    const nextGame = new Chess()
    gameRef.current = nextGame

    setGame(nextGame)
    setScreen('bot')
    setSelectedSquare(null)
    setLegalMoves([])
    setLastMove(null)
    setLastCapture(null)
    setDragPreview(null)
    setAnnotationPreview(null)
    setBoardAnnotations({ arrows: [], circles: [] })
    dragRef.current = null
    annotationRef.current = null
    setBotError('')
    setRoomError('')
  }

  function startLocalGame() {
    if (botPendingFenRef.current) {
      stockfishRef.current?.postMessage('stop')
    }

    stopOnlineSession()
    window.clearTimeout(botReplyTimerRef.current)
    botReplyTimerRef.current = null

    botPendingFenRef.current = null
    botActiveRef.current = false
    setBotThinking(false)
    setShowGameAnalysis(false)
    setReviewPosition(null)

    const nextGame = new Chess()
    gameRef.current = nextGame

    setGame(nextGame)
    setScreen('local')
    setSelectedSquare(null)
    setLegalMoves([])
    setLastMove(null)
    setLastCapture(null)
    setDragPreview(null)
    setAnnotationPreview(null)
    setBoardAnnotations({ arrows: [], circles: [] })
    dragRef.current = null
    annotationRef.current = null
    setRoomError('')
  }

  function goToMenu() {
    if (botPendingFenRef.current) {
      stockfishRef.current?.postMessage('stop')
    }

    stopOnlineSession()
    window.clearTimeout(botReplyTimerRef.current)
    botReplyTimerRef.current = null

    botPendingFenRef.current = null
    botActiveRef.current = false
    setBotThinking(false)
    setShowGameAnalysis(false)
    setReviewPosition(null)

    const nextGame = new Chess()
    gameRef.current = nextGame

    setGame(nextGame)
    setScreen('home')
    setSelectedSquare(null)
    setLegalMoves([])
    setLastMove(null)
    setLastCapture(null)
    setDragPreview(null)
    setAnnotationPreview(null)
    setBoardAnnotations({ arrows: [], circles: [] })
    dragRef.current = null
    annotationRef.current = null
    setRoomError('')
  }

  function startNewGame() {
    if (screen === 'online') {
      sendOnlineEvent('offerRematch')
      return
    }

    window.clearTimeout(botReplyTimerRef.current)
    botReplyTimerRef.current = null

    setSelectedSquare(null)
    setLegalMoves([])
    setLastMove(null)
    setLastCapture(null)
    setDragPreview(null)
    setAnnotationPreview(null)
    setBoardAnnotations({ arrows: [], circles: [] })
    dragRef.current = null
    annotationRef.current = null
    setBotError('')
    setShowGameAnalysis(false)
    setReviewPosition(null)

    if (botPendingFenRef.current) {
      stockfishRef.current?.postMessage('stop')
    }

    botPendingFenRef.current = null
    botActiveRef.current = screen === 'bot'
    setBotThinking(false)

    const nextGame = new Chess()
    gameRef.current = nextGame
    setGame(nextGame)
  }

  function canActOnBoard() {
    const isOnline = screen === 'online'
    const isBot = screen === 'bot'

    if (
      isOnline &&
      (!roomState ||
        roomState.status !== 'playing' ||
        !connected ||
        roomState.playerColor !== game.turn())
    ) {
      return false
    }

    if (
      isBot &&
      (!engineReady || botThinking || game.turn() !== botPlayerColor)
    ) {
      return false
    }

    return true
  }

  function attemptMove(from, to) {
    if (
      game.isGameOver() ||
      showGameAnalysis ||
      !canActOnBoard()
    ) {
      return false
    }

    const nextGame = cloneGameWithHistory(game)

    try {
      const move = nextGame.move({
        from,
        to,
        promotion: 'q',
      })

      if (screen === 'online') {
        sendOnlineEvent('makeMove', {
          from: move.from,
          to: move.to,
          promotion: move.promotion ?? 'q',
        })
      } else {
        gameRef.current = nextGame
        setGame(nextGame)
        setLastMove([move.from, move.to])
        setLastCapture(
          move.captured ? { square: move.to, color: move.color } : null,
        )
      }

      setSelectedSquare(null)
      setLegalMoves([])
      return true
    } catch {
      return false
    }
  }

  function selectSquare(square) {
    if (
      game.isGameOver() ||
      showGameAnalysis ||
      !canActOnBoard()
    ) {
      return
    }

    const clickedPiece = game.get(square)
    const isOnline = screen === 'online'

    if (
      clickedPiece &&
      clickedPiece.color === game.turn() &&
      (!isOnline || clickedPiece.color === roomState?.playerColor)
    ) {
      setSelectedSquare(square)
      setLegalMoves(
        game.moves({ square, verbose: true }).map((move) => move.to),
      )
    } else {
      setSelectedSquare(null)
      setLegalMoves([])
    }
  }

  function handleSquareClick(square) {
    if (suppressBoardClickRef.current) {
      suppressBoardClickRef.current = false
      return
    }

    if (game.isGameOver() || showGameAnalysis) return

    if (selectedSquare && attemptMove(selectedSquare, square)) {
      return
    }

    selectSquare(square)
  }

  function getSquareAtPoint(clientX, clientY) {
    const board = boardRef.current
    if (!board) return null

    const rect = board.getBoundingClientRect()
    if (
      clientX < rect.left ||
      clientX >= rect.right ||
      clientY < rect.top ||
      clientY >= rect.bottom
    ) {
      return null
    }

    const column = Math.floor(((clientX - rect.left) / rect.width) * 8)
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8)

    if (blackPerspective) {
      return `${files[7 - column]}${row + 1}`
    }

    return `${files[column]}${8 - row}`
  }

  function clearBoardAnnotations() {
    setBoardAnnotations({ arrows: [], circles: [] })
    setAnnotationPreview(null)
    annotationRef.current = null
  }

  function handleBoardPointerDown(event, square, piece) {
    if (showGameAnalysis) return

    if (event.button === 2) {
      event.preventDefault()
      const nextAnnotation = {
        from: square,
        to: square,
        kind: 'square',
        isKnightMove: true,
      }
      annotationRef.current = nextAnnotation
      event.currentTarget.setPointerCapture?.(event.pointerId)
      return
    }

    if (event.button !== 0 || !piece) return

    const isOwnPiece =
      piece.color === game.turn() &&
      (screen !== 'online' ||
        piece.color === roomState?.playerColor) &&
      (screen !== 'bot' || piece.color === botPlayerColor)

    if (!isOwnPiece) return

    clearBoardAnnotations()
    suppressBoardClickRef.current = true

    const drag = {
      source: square,
      piece,
      target: square,
      x: event.clientX,
      y: event.clientY,
      startedAt: event.clientX,
      startedY: event.clientY,
      moved: false,
    }
    dragRef.current = drag
    setDragPreview(drag)
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  function handleBoardPointerMove(event) {
    const target = getSquareAtPoint(event.clientX, event.clientY)

    if (dragRef.current) {
      const distance = Math.hypot(
        event.clientX - dragRef.current.startedAt,
        event.clientY - dragRef.current.startedY,
      )
      const nextDrag = {
        ...dragRef.current,
        target,
        x: event.clientX,
        y: event.clientY,
        moved: dragRef.current.moved || distance >= 8,
      }
      dragRef.current = nextDrag
      setDragPreview(nextDrag)
    }

    if (annotationRef.current) {
      const kind =
        target && target !== annotationRef.current.from
          ? 'arrow'
          : 'square'
      const nextAnnotation = {
        ...annotationRef.current,
        to: target,
        kind,
        isKnightMove: isKnightMoveTarget(
          annotationRef.current.from,
          target,
        ),
      }
      annotationRef.current = nextAnnotation
      setAnnotationPreview(kind === 'arrow' ? nextAnnotation : null)
    }
  }

  function handleBoardPointerUp(event) {
    const target = getSquareAtPoint(event.clientX, event.clientY)

    if (dragRef.current) {
      const source = dragRef.current.source
      const moved = dragRef.current.moved
      dragRef.current = null
      setDragPreview(null)

      if (moved && target && target !== source) {
        attemptMove(source, target)
      } else if (target === source) {
        selectSquare(source)
      }

      window.setTimeout(() => {
        suppressBoardClickRef.current = false
      }, 0)

      if (!moved) {
        return
      }
    }

    if (annotationRef.current) {
      const annotation = annotationRef.current
      annotationRef.current = null
      setAnnotationPreview(null)

      if (target) {
        if (annotation.kind === 'square' || annotation.from === target) {
          setBoardAnnotations((current) => {
            const exists = current.circles.includes(target)

            return {
              ...current,
              circles: exists
                ? current.circles.filter((square) => square !== target)
                : [...current.circles, target],
            }
          })
        } else {
          setBoardAnnotations((current) => ({
            ...current,
            arrows: [
              ...current.arrows,
              {
                from: annotation.from,
                to: target,
                isKnightMove: isKnightMoveTarget(
                  annotation.from,
                  target,
                ),
              },
            ],
          }))
        }
      }
    }
  }

  function handleBoardPointerCancel() {
    dragRef.current = null
    annotationRef.current = null
    setDragPreview(null)
    setAnnotationPreview(null)
    suppressBoardClickRef.current = false
  }

  async function copyRoomCode() {
    if (!roomState) return

    try {
      await navigator.clipboard.writeText(roomState.roomId)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setRoomError('Не удалось скопировать код. Скопируй его вручную.')
    }
  }

  function getClockRemaining(color) {
    const snapshot = clockSnapshot || roomState?.clock

    if (!snapshot?.clocks) {
      const initialSeconds = Number(roomState?.timeControl?.initialSeconds)
      return Number.isFinite(initialSeconds) ? initialSeconds * 1000 : 0
    }

    const key = color === 'w' ? 'white' : 'black'
    let remaining = Number(snapshot.clocks[key])

    if (!Number.isFinite(remaining)) return 0

    if (
      snapshot.status === 'playing' &&
      snapshot.turn === color &&
      Number.isFinite(snapshot.serverNow)
    ) {
      const receivedAt = Number(snapshot.receivedAt) || clockNow
      const serverOffset = Number(snapshot.serverNow) - receivedAt
      const estimatedServerNow = clockNow + serverOffset
      const elapsed = Math.max(0, estimatedServerNow - snapshot.serverNow)

      remaining -= elapsed
    }

    return Math.max(0, remaining)
  }

  const isOnline = screen === 'online'
  const isBot = screen === 'bot'
  const botInfo = BOT_LEVELS[botLevel] ?? BOT_LEVELS.beginner
  const displayBotName = botProfile?.name?.trim() || 'Stockfish'
  const botRating = Number(botProfile?.rating) || 500
  const botAvatar = BOT_AVATARS[displayBotName]
  const botSpeech = getBotSpeech({
    botName: displayBotName,
    botThinking,
    game,
    botColor: botPlayerColor === 'w' ? 'b' : 'w',
    moveCount: game.history().length,
  })

  const ownColor = isOnline
    ? roomState?.playerColor ?? 'w'
    : isBot
      ? botPlayerColor
      : 'w'

  const opponentColor = ownColor === 'w' ? 'b' : 'w'
  const topColor = isOnline || isBot ? opponentColor : 'b'
  const bottomColor = isOnline || isBot ? ownColor : 'w'

  const getOnlinePlayer = (color) => {
    const key = color === 'w' ? 'white' : 'black'
    return roomState?.players?.[key] || null
  }

  const ownPlayer = isOnline ? getOnlinePlayer(ownColor) : null
  const opponentPlayer = isOnline ? getOnlinePlayer(opponentColor) : null
  const topPlayer = isOnline ? getOnlinePlayer(topColor) : null
  const getPlayerCosmetics = (color) => {
    if (isOnline) {
      if (color === ownColor) return cosmeticLoadout
      return getOnlinePlayer(color)?.cosmetics || DEFAULT_COSMETIC_LOADOUT
    }

    if (isBot) {
      return color === botPlayerColor
        ? cosmeticLoadout
        : DEFAULT_COSMETIC_LOADOUT
    }

    return color === 'w' ? cosmeticLoadout : DEFAULT_COSMETIC_LOADOUT
  }

  const topName = isOnline
    ? topPlayer?.name || 'Соперник'
    : isBot
      ? displayBotName
      : topColor === 'w'
        ? 'Белые'
        : 'Чёрные'

  const bottomName = isOnline
    ? `${ownPlayer?.name || profile?.username || 'Ты'} · ${
        bottomColor === 'w' ? 'Белые' : 'Чёрные'
      }`
    : isBot
      ? `Ты · ${bottomColor === 'w' ? 'Белые' : 'Чёрные'}`
      : bottomColor === 'w'
        ? 'Белые'
        : 'Чёрные'

  const topCaption = isOnline
    ? topPlayer?.connected
      ? `Рейтинг ${topPlayer.rating ?? '—'}`
      : 'Нет подключения'
    : isBot
      ? `${botInfo.label} · ≈${botRating}`
      : 'Игрок 2'

  const bottomCaption = isOnline
    ? connected
      ? `Рейтинг ${ownPlayer?.rating ?? profile?.rating ?? '—'}`
      : 'Нет связи'
    : isBot
      ? `Ты играешь ${bottomColor === 'w' ? 'белыми' : 'чёрными'}`
      : 'Игрок 1'

  const isReviewing = showGameAnalysis && Boolean(reviewPosition)
  const boardGame = isReviewing
    ? new Chess(reviewPosition.fen)
    : game

  const boardLastMove = isReviewing
    ? reviewPosition.move
      ? [reviewPosition.move.from, reviewPosition.move.to]
      : null
    : lastMove

  let gameStatus

  if (isReviewing) {
    gameStatus =
      reviewPosition.ply === 0
        ? 'Начальная позиция'
        : `Позиция после ${reviewPosition.ply} ${
            reviewPosition.ply === 1 ? 'хода' : 'ходов'
          }`
  } else if (isOnline) {
    if (!connected) {
      gameStatus = 'Нет связи с сервером'
    } else if (!roomState) {
      gameStatus = 'Подключаемся к комнате…'
    } else if (roomState.status === 'waiting') {
      gameStatus = 'Ждём соперника'
    } else if (roomState.status === 'finished') {
      gameStatus = getResultTitle(roomState.result, ownColor)
    } else {
      gameStatus = getStatus(game)
    }
  } else if (isBot && !engineReady) {
    gameStatus = 'Загрузка Stockfish…'
  } else if (isBot && botThinking) {
    gameStatus = `${displayBotName} думает…`
  } else {
    gameStatus = getStatus(game)
  }

  const onlineDescription = !connected
    ? 'Нет связи с сервером. Проверь, запущен ли шахматный сервер.'
    : !roomState
      ? 'Подключаемся к комнате…'
      : roomState.status === 'waiting'
        ? 'Отправь код комнаты другу. Партия начнётся, когда он подключится.'
        : roomState.status === 'playing' &&
            opponentPlayer &&
            !opponentPlayer.connected
          ? 'Соперник отключился. Его часы продолжают идти; он сможет подключиться снова по коду комнаты.'
          : roomState.status === 'finished'
            ? getResultReason(roomState.result?.reason)
            : ''

  const drawOfferedByOpponent = Boolean(
    roomState?.offers?.drawBy &&
      roomState.offers.drawBy !== ownColor,
  )

  const rematchOfferedByOpponent = Boolean(
    roomState?.offers?.rematchBy &&
      roomState.offers.rematchBy !== ownColor,
  )

  const blackPerspective =
    (isOnline || isBot) && ownColor === 'b'

  const boardRows = boardGame.board()
  const displayedBoard = blackPerspective
    ? boardRows.slice().reverse().map((row) => row.slice().reverse())
    : boardRows

  const canAnalyze =
    (isOnline && roomState?.status === 'finished') ||
    (isBot && game.isGameOver()) ||
    (screen === 'local' && game.isGameOver())

  const analysisLayoutActive = canAnalyze && showGameAnalysis

  const analysisPgn =
    isOnline &&
    typeof roomState?.pgn === 'string' &&
    roomState.pgn.trim()
      ? roomState.pgn
      : game.pgn()

  const reviewMove = isReviewing ? reviewPosition?.move : null
  const reviewAnnotation = isReviewing
    ? reviewPosition?.annotation
    : null
  const arrowStart = reviewMove
    ? getSquarePoint(reviewMove.from, blackPerspective)
    : null

  const arrowEnd = reviewMove
    ? getSquarePoint(reviewMove.to, blackPerspective)
    : null

  function confirmResign() {
    if (window.confirm('Точно сдаться? Результат партии будет записан.')) {
      sendOnlineEvent('resign')
    }
  }

  function closeGameAnalysis() {
    setShowGameAnalysis(false)
    setReviewPosition(null)
  }

  return (
    <div
      className={`app-shell ${
        analysisLayoutActive ? 'analysis-screen-open' : ''
      }`}
    >
      {screen !== 'home' && (
        <header className="topbar">
          <div className="brand-icon">♞</div>

          <div className="brand-copy">
            <p>ШАХМАТЫ В БРАУЗЕРЕ</p>
            <h1>ХОД ЗА ТОБОЙ</h1>
          </div>

          <button className="back-button" type="button" onClick={goToMenu}>
            ← В меню
          </button>
        </header>
      )}

      {screen === 'home' ? (
        <>
          <Lobby
            onCreateRoom={openCreateRoom}
            onJoinRoom={joinRoom}
            onInviteFriend={(friendUserId) =>
              openCreateRoom('random', friendUserId)
            }
            onStartBot={startBotGame}
            onStartLocal={startLocalGame}
            botLevel={botLevel}
            setBotLevel={setBotLevel}
            botProfile={botProfile}
            onBotProfileChange={setBotProfile}
            engineReady={engineReady}
            botThinking={botThinking}
            roomInput={roomInput}
            setRoomInput={setRoomInput}
            roomError={roomError}
            profile={profile}
            profileLoading={profileLoading}
            profileError={profileError}
            onLogout={onLogout}
            onProfileUpdate={onProfileUpdate}
            onCosmeticLoadoutChange={setCosmeticLoadout}
            audioSettings={audioSettings}
            audioError={audioError}
            onAudioSettingsChange={updateAudioSettings}
            onPuzzleMoveAudio={playPuzzleMoveAudio}
          />

          {showTimePicker && (
            <div
              className="time-control-backdrop"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  pendingFriendInviteRef.current = null
                  setShowTimePicker(false)
                }
              }}
            >
              <section
                className="time-control-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="time-control-title"
              >
                <p className="time-control-eyebrow">НОВАЯ ОНЛАЙН-ПАРТИЯ</p>
                <h2 id="time-control-title">Выбери контроль времени</h2>
                <p className="time-control-description">
                  Время будет одинаковым для обоих игроков.
                </p>

                <div className="time-control-color-picker">
                  <span>Твой цвет</span>
                  <div role="group" aria-label="Выбери свою сторону">
                    {ROOM_COLOR_CHOICES.map((choice) => (
                      <button
                        key={choice.id}
                        type="button"
                        aria-pressed={roomColorChoice === choice.id}
                        className={
                          roomColorChoice === choice.id ? 'is-selected' : ''
                        }
                        onClick={() => setRoomColorChoice(choice.id)}
                      >
                        {choice.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="time-control-grid">
                  {TIME_CONTROLS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={`time-control-option ${
                        selectedTimeControlId === option.id ? 'is-selected' : ''
                      }`}
                      onClick={() => setSelectedTimeControlId(option.id)}
                    >
                      <span>{option.group}</span>
                      <strong>{option.label}</strong>
                      <small>{option.description}</small>
                    </button>
                  ))}
                </div>

                <div className="time-control-footer">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                      pendingFriendInviteRef.current = null
                      setShowTimePicker(false)
                    }}
                  >
                    Отмена
                  </button>

                  <button
                    className="new-game-button"
                    type="button"
                    onClick={createRoom}
                  >
                    Создать комнату
                  </button>
                </div>
              </section>
            </div>
          )}
        </>
      ) : (
        <main
          className={`game-layout ${
            analysisLayoutActive ? 'analysis-open' : ''
          }`}
        >
          {analysisLayoutActive && (
            <GameAnalysis
              key={`${screen}-${analysisPgn || game.fen()}`}
              pgn={analysisPgn}
              fen={game.fen()}
              onPositionChange={setReviewPosition}
              onClose={closeGameAnalysis}
            />
          )}

          <section className="board-area" aria-label="Шахматная доска">
            <div
              className={`player-row ${
                boardGame.turn() === topColor ? 'is-active' : ''
              }`}
            >
              <div
                className={`player-avatar ${
                  topColor === 'w' ? 'light-avatar' : 'dark-avatar'
                }`}
              >
                {pieceSymbols[topColor].k}
              </div>

              <div className="player-details">
                <span className="player-name">{topName}</span>
                <span className="player-caption">{topCaption}</span>
              </div>

              {isOnline && (
                <strong className="player-clock">
                  {formatClock(getClockRemaining(topColor))}
                </strong>
              )}

              <span className="turn-tag">ХОД</span>
            </div>

            <div className="board-frame">
              <div
                ref={boardRef}
                className={`chessboard board-skin--${safeBoardStyle(
                  getPlayerCosmetics(bottomColor).board,
                )}`}
                onPointerMove={handleBoardPointerMove}
                onPointerUp={handleBoardPointerUp}
                onPointerCancel={handleBoardPointerCancel}
                onContextMenu={(event) => event.preventDefault()}
              >
                {displayedBoard.map((row, rowIndex) =>
                  row.map((piece, columnIndex) => {
                    const square = blackPerspective
                      ? `${files[7 - columnIndex]}${rowIndex + 1}`
                      : `${files[columnIndex]}${8 - rowIndex}`

                    const isLight = (rowIndex + columnIndex) % 2 === 0
                    const isLegalTarget = legalMoves.includes(square)
                    const isLastMove = boardLastMove?.includes(square) ?? false
                    const isDragSource =
                      dragPreview?.source === square

                    const squareClassName = [
                      'square',
                      isLight ? 'light' : 'dark',
                      selectedSquare === square ? 'selected' : '',
                      isLastMove ? 'last-move' : '',
                      isDragSource ? 'is-drag-source' : '',
                    ].join(' ')

                    return (
                      <button
                        key={square}
                        type="button"
                        className={squareClassName}
                        onClick={() => handleSquareClick(square)}
                        onPointerDown={(event) =>
                          handleBoardPointerDown(event, square, piece)
                        }
                        aria-label={square}
                      >
                        {piece && (
                          <span
                            className={`piece ${
                              piece.color === 'w'
                                ? 'white-piece'
                                : 'black-piece'
                            } piece-style--${safePieceStyle(
                              getPlayerCosmetics(piece.color).pieceStyle,
                            )} piece-color--${safePieceColor(
                              getPlayerCosmetics(piece.color).pieceColor,
                            )} piece-skin--${safeCosmeticStyle(
                              getPlayerCosmetics(piece.color)[
                                pieceSlot(piece.type)
                              ],
                            )}`}
                          >
                            {pieceSymbols[piece.color][piece.type]}
                          </span>
                        )}

                        {isLegalTarget && (
                          <span
                            className={
                              piece ? 'capture-marker' : 'move-marker'
                            }
                          />
                        )}

                        {columnIndex === 0 && (
                          <span className="rank-coordinate">
                            {blackPerspective ? rowIndex + 1 : 8 - rowIndex}
                          </span>
                        )}

                        {rowIndex === 7 && (
                          <span className="file-coordinate">
                            {
                              files[
                                blackPerspective
                                  ? 7 - columnIndex
                                  : columnIndex
                              ]
                            }
                          </span>
                        )}

                        {isReviewing &&
                          reviewMove?.to === square &&
                          reviewAnnotation && (
                            <AnalysisSquareBadge
                              annotation={reviewAnnotation}
                            />
                          )}
                      </button>
                    )
                  }),
                )}

                {arrowStart && arrowEnd && (
                  <svg
                    className="analysis-arrow-overlay"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <defs>
                      <marker
                        id="analysis-move-arrowhead"
                        viewBox="0 0 10 10"
                        refX="9"
                        refY="5"
                        markerWidth="3"
                        markerHeight="3"
                        markerUnits="strokeWidth"
                        orient="auto"
                      >
                        <path d="M 0 0 L 10 5 L 0 10 z" />
                      </marker>
                    </defs>

                    <line
                      x1={arrowStart.x}
                      y1={arrowStart.y}
                      x2={arrowEnd.x}
                      y2={arrowEnd.y}
                      markerEnd="url(#analysis-move-arrowhead)"
                    />
                  </svg>
                )}

                <BoardAnnotations
                  arrows={boardAnnotations.arrows}
                  circles={boardAnnotations.circles}
                  preview={annotationPreview}
                  blackPerspective={blackPerspective}
                />
              </div>
            </div>

            <div
              className={`player-row ${
                boardGame.turn() === bottomColor ? 'is-active' : ''
              }`}
            >
              <div
                className={`player-avatar ${
                  bottomColor === 'w' ? 'light-avatar' : 'dark-avatar'
                }`}
              >
                {pieceSymbols[bottomColor].k}
              </div>

              <div className="player-details">
                <span className="player-name">{bottomName}</span>
                <span className="player-caption">{bottomCaption}</span>
              </div>

              {isOnline && (
                <strong className="player-clock">
                  {formatClock(getClockRemaining(bottomColor))}
                </strong>
              )}

              <span className="turn-tag">ХОД</span>
            </div>

            {dragPreview && (
              <span
                className={`drag-piece ${
                  dragPreview.piece.color === 'w'
                    ? 'white-piece'
                    : 'black-piece'
                }`}
                style={{
                  left: dragPreview.x,
                  top: dragPreview.y,
                }}
                aria-hidden="true"
              >
                {pieceSymbols[dragPreview.piece.color][
                  dragPreview.piece.type
                ]}
              </span>
            )}
          </section>

          <aside className="sidebar">
            {isBot && botAvatar && (
              <section className="bot-portrait-card">
                <div className="bot-portrait-visual">
                  <img
                    className="bot-portrait-image"
                    src={botAvatar.src}
                    alt={displayBotName}
                    style={{
                      objectPosition: botAvatar.position,
                      transform: `scale(${botAvatar.scale})`,
                    }}
                  />
                </div>

                <div className="bot-speech" role="status">
                  <span>{displayBotName}</span>
                  <p>{botSpeech}</p>
                </div>
              </section>
            )}

            <section className="info-card">
              {!isOnline && (
                <div className="card-label">
                  <span
                    className={`turn-chip ${
                      game.turn() === 'w' ? 'white-turn' : 'black-turn'
                    }`}
                  />
                  {isBot
                    ? `ИГРА ПРОТИВ ${displayBotName.toLocaleUpperCase('ru-RU')}`
                    : 'ЛОКАЛЬНАЯ ПАРТИЯ'}
                </div>
              )}

              <h2>{gameStatus}</h2>

              {isOnline ? (
                onlineDescription && (
                  <p className="description">{onlineDescription}</p>
                )
              ) : isBot ? (
                <p className="description">
                  {botThinking
                    ? `${displayBotName} рассчитывает ответный ход.`
                    : `Ты играешь ${
                        ownColor === 'w' ? 'белыми' : 'чёрными'
                      }. Сила бота около ${botRating}; это примерная оценка, а не официальный рейтинг.`}
                </p>
              ) : (
                <p className="description">
                  Выбери свою фигуру, затем нажми на подсвеченную клетку.
                </p>
              )}

              {isBot && botError && (
                <p className="error-message" role="alert">
                  {botError}
                </p>
              )}

              {isOnline && roomState && (
                <div className="room-code-panel">
                  <span className="room-code-label">КОД КОМНАТЫ</span>

                  <div className="room-code-row">
                    <strong className="room-code-value">
                      {roomState.roomId}
                    </strong>

                    <button
                      className="secondary-button copy-button"
                      type="button"
                      onClick={copyRoomCode}
                    >
                      {copied ? 'Скопировано' : 'Копировать'}
                    </button>
                  </div>
                </div>
              )}

              {isOnline && roomState?.status === 'playing' && (
                <div className="online-action-row">
                  <button
                    className="secondary-button online-action-button"
                    type="button"
                    disabled={Boolean(roomState.offers?.drawBy)}
                    onClick={() => sendOnlineEvent('offerDraw')}
                  >
                    {roomState.offers?.drawBy === ownColor
                      ? 'Ничья предложена'
                      : 'Предложить ничью'}
                  </button>

                  <button
                    className="secondary-button online-action-button"
                    type="button"
                    onClick={confirmResign}
                  >
                    Сдаться
                  </button>
                </div>
              )}

              {isOnline && drawOfferedByOpponent && (
                <div className="online-offer-panel">
                  <strong>Соперник предлагает ничью</strong>

                  <div className="online-action-row">
                    <button
                      className="new-game-button"
                      type="button"
                      onClick={() => sendOnlineEvent('acceptDraw')}
                    >
                      Принять
                    </button>

                    <button
                      className="secondary-button online-action-button"
                      type="button"
                      onClick={() => sendOnlineEvent('declineDraw')}
                    >
                      Отклонить
                    </button>
                  </div>
                </div>
              )}

              {isOnline && roomState?.status === 'finished' && (
                <div className="online-offer-panel">
                  {rematchOfferedByOpponent ? (
                    <>
                      <strong>Соперник предлагает реванш</strong>

                      <div className="online-action-row">
                        <button
                          className="new-game-button"
                          type="button"
                          onClick={() => sendOnlineEvent('acceptRematch')}
                        >
                          Принять реванш
                        </button>

                        <button
                          className="secondary-button online-action-button"
                          type="button"
                          onClick={() => sendOnlineEvent('declineRematch')}
                        >
                          Не сейчас
                        </button>
                      </div>
                    </>
                  ) : roomState.offers?.rematchBy === ownColor ? (
                    <p>
                      Предложение реванша отправлено. Ждём ответа соперника.
                    </p>
                  ) : (
                    <button
                      className="new-game-button"
                      type="button"
                      onClick={startNewGame}
                    >
                      Предложить реванш
                    </button>
                  )}
                </div>
              )}

              {isOnline && roomState?.result?.saveStatus === 'saving' && (
                <p className="room-result-save" role="status">
                  Сохраняем результат и рейтинг…
                </p>
              )}

              {isOnline && roomState?.result?.saveStatus === 'saved' && (
                <p className="room-result-save" role="status">
                  {(() => {
                    const playerKey = ownColor === 'w' ? 'white' : 'black'
                    const data = roomState.result.saveData
                    const total = Number(
                      data?.[`${playerKey}_coins_awarded`] ?? 0,
                    )
                    const winCoins = Number(
                      data?.[`${playerKey}_win_coins`] ?? 0,
                    )
                    const milestoneCoins = Number(
                      data?.[`${playerKey}_milestone_coins`] ?? 0,
                    )

                    return total > 0
                      ? `Награда за партию: +${total} монет (победа +${winCoins}, рейтинг +${milestoneCoins}).`
                      : 'За эту партию монеты не начислены.'
                  })()}
                </p>
              )}

              {isOnline && roomState?.result?.saveStatus === 'error' && (
                <p className="room-result-save is-error" role="alert">
                  Партия завершена, но сервер не смог сохранить результат.
                  Проверь серверную настройку Supabase.
                </p>
              )}

              {roomError && (
                <p className="error-message" role="alert">
                  {roomError}
                </p>
              )}

              {!isOnline && (
                <button
                  className="new-game-button"
                  type="button"
                  onClick={startNewGame}
                  disabled={isBot && botThinking}
                >
                  <span>↻</span>
                  Новая партия
                </button>
              )}

              {canAnalyze && !showGameAnalysis && (
                <button
                  className="secondary-button game-analysis-launch"
                  type="button"
                  onClick={() => {
                    clearBoardAnnotations()
                    setReviewPosition(null)
                    setShowGameAnalysis(true)
                  }}
                >
                  Анализ партии
                </button>
              )}

              <button
                className="secondary-button leave-button"
                type="button"
                onClick={goToMenu}
              >
                Выйти в меню
              </button>

              {!isOnline && !isBot && (
                <div className="how-to">
                  <span className="how-to-icon">♟</span>

                  <div>
                    <strong>
                      {isBot
                        ? `${displayBotName} · ${botInfo.label}`
                        : 'Игра за одним компьютером'}
                    </strong>

                    <p>
                      {isBot
                        ? `Ты играешь ${
                            ownColor === 'w' ? 'белыми' : 'чёрными'
                          }; бот ходит выбранным дебютом, если линия подходит к позиции, или Stockfish.`
                        : 'Белые ходят первыми. Подсвеченные клетки — возможные ходы.'}
                    </p>
                  </div>
                </div>
              )}
            </section>

            {!isOnline && (
              <section className="next-card">
                <p className="next-label">ШАХМАТНАЯ ПАРТИЯ</p>

                <h3>
                  {isBot
                    ? `${displayBotName} · около ${botRating}`
                    : 'Ходы по правилам'}
                </h3>

                <p>
                  {isBot
                    ? 'Уровень соперника ориентировочный. Дебют используется, пока ходы партии соответствуют выбранной линии.'
                    : 'Игра распознаёт шах, мат и ничью.'}
                </p>
              </section>
            )}
          </aside>
        </main>
      )}
    </div>
  )
}

export default App