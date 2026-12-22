const http = require('node:http')
const path = require('node:path')
const fs = require('node:fs')
const crypto = require('node:crypto')
const express = require('express')
const { Server } = require('socket.io')
const { Chess } = require('chess.js')

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return

  const contents = fs.readFileSync(filePath, 'utf8')

  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim()

    if (!trimmed || trimmed.startsWith('#')) continue

    const separatorIndex = trimmed.indexOf('=')
    if (separatorIndex < 1) continue

    const key = trimmed.slice(0, separatorIndex).trim()
    let value = trimmed.slice(separatorIndex + 1).trim()

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }

    if (process.env[key] === undefined) {
      process.env[key] = value.replace(/\\n/g, '\n')
    }
  }
}

// Локально берём публичные настройки Supabase из корневого .env.local.
// Секрет сервера читается отдельно из server/.env.
loadEnvFile(path.join(__dirname, '..', '.env.local'))
loadEnvFile(path.join(__dirname, '.env'))

const SUPABASE_URL = String(
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
).replace(/\/+$/, '')

const SUPABASE_API_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  ''

const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''

const TIME_CONTROLS = {
  bullet_1_0: {
    id: 'bullet_1_0',
    label: 'Bullet · 1+0',
    initialSeconds: 60,
    incrementSeconds: 0,
  },
  bullet_2_1: {
    id: 'bullet_2_1',
    label: 'Bullet · 2+1',
    initialSeconds: 120,
    incrementSeconds: 1,
  },
  blitz_3_0: {
    id: 'blitz_3_0',
    label: 'Blitz · 3+0',
    initialSeconds: 180,
    incrementSeconds: 0,
  },
  blitz_3_2: {
    id: 'blitz_3_2',
    label: 'Blitz · 3+2',
    initialSeconds: 180,
    incrementSeconds: 2,
  },
  blitz_5_0: {
    id: 'blitz_5_0',
    label: 'Blitz · 5+0',
    initialSeconds: 300,
    incrementSeconds: 0,
  },
  blitz_5_3: {
    id: 'blitz_5_3',
    label: 'Blitz · 5+3',
    initialSeconds: 300,
    incrementSeconds: 3,
  },
  rapid_10_0: {
    id: 'rapid_10_0',
    label: 'Rapid · 10+0',
    initialSeconds: 600,
    incrementSeconds: 0,
  },
  rapid_15_10: {
    id: 'rapid_15_10',
    label: 'Rapid · 15+10',
    initialSeconds: 900,
    incrementSeconds: 10,
  },
}

function normalizePlayerName(value, userId) {
  const name = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 32)

  return name || `Игрок-${String(userId).slice(0, 6)}`
}

async function getVerifiedProfile(accessToken) {
  if (!SUPABASE_URL || !SUPABASE_API_KEY) {
    throw new Error('На сервере не настроено подключение к Supabase.')
  }

  const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: SUPABASE_API_KEY,
      Authorization: `Bearer ${accessToken}`,
    },
  })

  if (!userResponse.ok) {
    throw new Error('Сессия Supabase недействительна. Войди в аккаунт заново.')
  }

  const user = await userResponse.json()

  if (!user?.id) {
    throw new Error('Не удалось подтвердить аккаунт Supabase.')
  }

  const query = new URLSearchParams({
    select: 'id,username,rating',
    id: `eq.${user.id}`,
  })

  const profileResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/profiles?${query}`,
    {
      headers: {
        apikey: SUPABASE_API_KEY,
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    },
  )

  if (!profileResponse.ok) {
    throw new Error('Не удалось загрузить профиль игрока из Supabase.')
  }

  const profiles = await profileResponse.json()
  const profile = Array.isArray(profiles) ? profiles[0] : null

  if (!profile) {
    throw new Error('В Supabase не найден профиль этого аккаунта.')
  }

  const rating = Number(profile.rating)

  return {
    id: user.id,
    name: normalizePlayerName(profile.username, user.id),
    rating: Number.isFinite(rating) ? rating : 500,
  }
}

const app = express()
const server = http.createServer(app)

const distPath = path.join(__dirname, '..', 'dist')
const indexPath = path.join(distPath, 'index.html')

if (fs.existsSync(indexPath)) {
  app.use(express.static(distPath))
  app.get(/.*/, (_req, res) => res.sendFile(indexPath))
}

const configuredClientUrl =
  process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || ''
const allowedOrigins = configuredClientUrl
  ? configuredClientUrl.split(',').map((origin) => origin.trim())
  : '*'

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST'],
  },
})

const rooms = new Map()
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

io.use(async (socket, next) => {
  const accessToken = socket.handshake.auth?.accessToken

  if (typeof accessToken !== 'string' || !accessToken.trim()) {
    next(new Error('Для онлайн-игры сначала войди в аккаунт.'))
    return
  }

  try {
    const profile = await getVerifiedProfile(accessToken)

    socket.data.userId = profile.id
    socket.data.profile = profile
    socket.data.cosmetics = normalizeCosmeticLoadout()
    next()
  } catch (error) {
    console.error('Не удалось проверить игрока:', error.message)
    next(new Error(error.message || 'Не удалось проверить аккаунт.'))
  }
})

function makeRoomId() {
  let id

  do {
    id = Array.from({ length: 6 }, () => {
      return alphabet[crypto.randomInt(0, alphabet.length)]
    }).join('')
  } while (rooms.has(id))

  return id
}

function getPlayerColorName(color) {
  return color === 'w' ? 'white' : 'black'
}

const COSMETIC_SLOTS = [
  'pawn',
  'knight',
  'bishop',
  'rook',
  'queen',
  'king',
  'board',
]
const COSMETIC_STYLES = new Set([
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
const PIECE_STYLE_KEYS = new Set(['classic', 'volumetric', 'outline'])
const PIECE_COLOR_KEYS = new Set([
  'classic',
  'green',
  'purple',
  'turquoise',
])

function normalizeCosmeticLoadout(value = {}) {
  const loadout = {}

  for (const slot of COSMETIC_SLOTS) {
    const style = value?.[slot]
    loadout[slot] = COSMETIC_STYLES.has(style) ? style : 'classic'
  }

  loadout.pieceStyle = PIECE_STYLE_KEYS.has(value?.pieceStyle)
    ? value.pieceStyle
    : 'classic'
  loadout.pieceColor = PIECE_COLOR_KEYS.has(value?.pieceColor)
    ? value.pieceColor
    : 'classic'

  return loadout
}

function makePlayer(profile, socketId, cosmetics = {}) {
  return {
    userId: profile.id,
    name: profile.name,
    rating: profile.rating,
    cosmetics: normalizeCosmeticLoadout(cosmetics),
    socketId,
  }
}

function makePublicPlayer(player) {
  if (!player) return null

  return {
    name: player.name,
    rating: player.rating,
    connected: Boolean(player.socketId),
    cosmetics: normalizeCosmeticLoadout(player.cosmetics),
  }
}

function areBothPlayersConnected(room) {
  return Boolean(room.players.w?.socketId && room.players.b?.socketId)
}

function getClockSnapshot(room, now = Date.now()) {
  const clocks = {
    white: room.clocksMs.w,
    black: room.clocksMs.b,
  }

  if (room.status === 'playing' && room.turnStartedAt !== null) {
    const activeColor = room.game.turn()
    const activeKey = getPlayerColorName(activeColor)
    const elapsed = Math.max(0, now - room.turnStartedAt)

    clocks[activeKey] = Math.max(0, clocks[activeKey] - elapsed)
  }

  return {
    clocks,
    turn: room.game.turn(),
    turnStartedAt: room.turnStartedAt,
    serverNow: now,
    status: room.status,
  }
}

function buildRoomState(room, playerColor) {
  return {
    roomId: room.id,
    fen: room.game.fen(),
    pgn: room.game.pgn(),
    playerColor,
    status: room.status,
    timeControl: room.timeControl,
    clock: getClockSnapshot(room),
    players: {
      white: makePublicPlayer(room.players.w),
      black: makePublicPlayer(room.players.b),
    },
    offers: {
      drawBy: room.drawOfferBy,
      rematchBy: room.rematchOfferBy,
    },
    result: room.result,
  }
}

function sendRoomState(roomId) {
  const room = rooms.get(roomId)
  if (!room) return

  for (const color of ['w', 'b']) {
    const player = room.players[color]
    if (!player?.socketId) continue

    io.to(player.socketId).emit('roomState', buildRoomState(room, color))
  }
}

function sendRoomError(socket, message) {
  socket.emit('roomError', message)
}

function attachPlayer(socket, room, color, player) {
  player.socketId = socket.id

  socket.join(room.id)
  socket.data.roomId = room.id
  socket.data.color = color
}

function startRoomWhenReady(room) {
  if (room.status !== 'waiting' || !areBothPlayersConnected(room)) return

  room.status = 'playing'
  room.turnStartedAt = Date.now()
}

function getPlayerContext(socket) {
  const roomId = socket.data.roomId
  const color = socket.data.color
  const room = rooms.get(roomId)
  const player = room?.players[color]

  if (
    !room ||
    !player ||
    player.socketId !== socket.id ||
    player.userId !== socket.data.userId
  ) {
    sendRoomError(socket, 'Ты не находишься в этой комнате.')
    return null
  }

  return { room, color, player }
}

function freezeClock(room, now = Date.now()) {
  if (room.status !== 'playing' || room.turnStartedAt === null) return

  const activeColor = room.game.turn()
  const elapsed = Math.max(0, now - room.turnStartedAt)

  room.clocksMs[activeColor] = Math.max(
    0,
    room.clocksMs[activeColor] - elapsed,
  )
  room.turnStartedAt = null
}

function resultForWinner(color) {
  return color === 'w' ? 'white_win' : 'black_win'
}

function resultForLoser(color) {
  return color === 'w' ? 'black_win' : 'white_win'
}

function getAutomaticDrawReason(game) {
  if (game.isStalemate()) return 'stalemate'
  if (game.isInsufficientMaterial()) return 'insufficient_material'
  if (game.isThreefoldRepetition()) return 'threefold_repetition'

  if (
    typeof game.isDrawByFiftyMoves === 'function' &&
    game.isDrawByFiftyMoves()
  ) {
    return 'fifty_move_rule'
  }

  return 'draw'
}

async function saveChessResult(room, matchId) {
  if (!SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      'На сервере не задан SUPABASE_SERVICE_ROLE_KEY. Результат не записан.',
    )
  }

  if (!room.players.w || !room.players.b) {
    throw new Error('Для записи результата нужны два аккаунта.')
  }

  const payload = {
    p_match_id: matchId,
    p_room_id: room.id,
    p_white_player: room.players.w.userId,
    p_black_player: room.players.b.userId,
    p_result: room.result.result,
    p_reason: room.result.reason,
    p_time_control: room.timeControl.label,
    p_pgn: room.game.pgn(),
  }

  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/rpc/record_chess_result`,
    {
      method: 'POST',
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  )

  const responseText = await response.text()
  let data = null

  if (responseText) {
    try {
      data = JSON.parse(responseText)
    } catch {
      data = { message: responseText }
    }
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
        data?.hint ||
        `Supabase RPC вернул ошибку ${response.status}.`,
    )
  }

  return data
}

function finishRoom(room, result, reason) {
  if (room.status === 'finished') return

  freezeClock(room)

  room.status = 'finished'
  room.finishedAt = Date.now()
  room.turnStartedAt = null
  room.drawOfferBy = null
  room.rematchOfferBy = null

  const matchId = crypto.randomUUID()

  room.result = {
    result,
    reason,
    matchId,
    saveStatus: 'saving',
  }

  sendRoomState(room.id)

  saveChessResult(room, matchId)
    .then((saveData) => {
      if (room.result?.matchId !== matchId) return

      room.result = {
        ...room.result,
        saveStatus: 'saved',
        saveData,
      }

      sendRoomState(room.id)
    })
    .catch((error) => {
      console.error('Не удалось записать результат партии:', error.message)

      if (room.result?.matchId !== matchId) return

      room.result = {
        ...room.result,
        saveStatus: 'error',
      }

      sendRoomState(room.id)
    })
}

function offerRematch(socket) {
  const context = getPlayerContext(socket)
  if (!context) return

  const { room, color } = context

  if (room.status !== 'finished') {
    sendRoomError(socket, 'Реванш можно предложить после окончания партии.')
    return
  }

  if (room.rematchOfferBy) {
    sendRoomError(socket, 'Предложение реванша уже отправлено.')
    return
  }

  room.rematchOfferBy = color
  sendRoomState(room.id)
}

io.on('connection', (socket) => {
  console.log('Подключился игрок:', socket.data.profile.name)

  socket.on('updateCosmetics', (loadout) => {
    const cosmetics = normalizeCosmeticLoadout(loadout)
    socket.data.cosmetics = cosmetics

    const room = rooms.get(socket.data.roomId)
    const player = room?.players[socket.data.color]

    if (player?.socketId !== socket.id) return

    player.cosmetics = cosmetics
    sendRoomState(room.id)
  })

  socket.on('createRoom', (options = {}) => {
    if (socket.data.roomId) {
      sendRoomError(socket, 'Сначала выйди из текущей комнаты.')
      return
    }

    const optionsObject =
      options && typeof options === 'object' ? options : {}

    const requestedId =
      typeof options === 'string' ? options : optionsObject.timeControlId

    const timeControlId = requestedId || 'blitz_5_0'
    const selectedTimeControl = TIME_CONTROLS[timeControlId]

    if (!selectedTimeControl) {
      sendRoomError(socket, 'Выбери контроль времени из списка.')
      return
    }

    const requestedColor = optionsObject.playerColor
    const creatorColor =
      requestedColor === 'b'
        ? 'b'
        : requestedColor === 'random'
          ? crypto.randomInt(0, 2) === 0
            ? 'w'
            : 'b'
          : 'w'

    const roomId = makeRoomId()
    const timeControl = { ...selectedTimeControl }
    const initialMs = timeControl.initialSeconds * 1000
    const creator = makePlayer(
      socket.data.profile,
      socket.id,
      socket.data.cosmetics,
    )

    const room = {
      id: roomId,
      game: new Chess(),
      players: {
        w: null,
        b: null,
      },
      timeControl,
      clocksMs: {
        w: initialMs,
        b: initialMs,
      },
      turnStartedAt: null,
      status: 'waiting',
      drawOfferBy: null,
      rematchOfferBy: null,
      result: null,
      createdAt: Date.now(),
      finishedAt: null,
    }

    room.players[creatorColor] = creator

    rooms.set(roomId, room)
    attachPlayer(socket, room, creatorColor, creator)
    sendRoomState(roomId)

    console.log(
      'Создана комната:',
      roomId,
      timeControl.label,
      'цвет создателя:',
      creatorColor,
    )
  })

  socket.on('joinRoom', (rawRoomId) => {
    const roomId = String(
      typeof rawRoomId === 'object'
        ? rawRoomId?.roomId ?? ''
        : rawRoomId ?? '',
    )
      .trim()
      .toUpperCase()

    if (!roomId) {
      sendRoomError(socket, 'Введи код комнаты.')
      return
    }

    if (socket.data.roomId && socket.data.roomId !== roomId) {
      sendRoomError(socket, 'Сначала выйди из текущей комнаты.')
      return
    }

    const room = rooms.get(roomId)

    if (!room) {
      sendRoomError(socket, 'Комната не найдена. Проверь код.')
      return
    }

    const existingColor = ['w', 'b'].find(
      (color) => room.players[color]?.userId === socket.data.userId,
    )

    if (existingColor) {
      const existingPlayer = room.players[existingColor]

      if (
        existingPlayer.socketId &&
        existingPlayer.socketId !== socket.id
      ) {
        sendRoomError(socket, 'Этот аккаунт уже подключён к комнате.')
        return
      }

      existingPlayer.name = socket.data.profile.name
      existingPlayer.rating = socket.data.profile.rating
      existingPlayer.cosmetics = normalizeCosmeticLoadout(
        socket.data.cosmetics,
      )
      attachPlayer(socket, room, existingColor, existingPlayer)
      startRoomWhenReady(room)
      sendRoomState(roomId)
      return
    }

    if (room.status === 'finished') {
      sendRoomError(socket, 'Эта партия уже закончилась.')
      return
    }

    const color = !room.players.w
      ? 'w'
      : !room.players.b
        ? 'b'
        : null

    if (!color) {
      sendRoomError(socket, 'В этой комнате уже два игрока.')
      return
    }

    const player = makePlayer(
      socket.data.profile,
      socket.id,
      socket.data.cosmetics,
    )
    room.players[color] = player

    attachPlayer(socket, room, color, player)
    startRoomWhenReady(room)
    sendRoomState(roomId)

    console.log('Игрок подключился к комнате:', roomId)
  })

  socket.on('makeMove', (payload = {}) => {
    const context = getPlayerContext(socket)
    if (!context) return

    const { room, color } = context

    if (room.status !== 'playing') {
      sendRoomError(socket, 'Партия ещё не началась или уже завершилась.')
      return
    }

    if (room.game.turn() !== color) {
      sendRoomError(socket, 'Сейчас ход соперника.')
      return
    }

    const from = String(payload.from ?? '')
    const to = String(payload.to ?? '')
    const promotion = String(payload.promotion ?? 'q')

    try {
      const testGame = new Chess(room.game.fen())
      testGame.move({ from, to, promotion })
    } catch {
      sendRoomError(socket, 'Так сходить нельзя.')
      return
    }

    const now = Date.now()
    const elapsed = Math.max(0, now - room.turnStartedAt)
    const remaining = room.clocksMs[color] - elapsed

    if (remaining <= 0) {
      room.clocksMs[color] = 0
      room.turnStartedAt = null

      const result = room.game.isInsufficientMaterial()
        ? 'draw'
        : resultForLoser(color)

      finishRoom(room, result, 'timeout')
      return
    }

    room.clocksMs[color] = remaining

    try {
      room.game.move({ from, to, promotion })
    } catch {
      sendRoomError(socket, 'Не удалось применить ход.')
      return
    }

    room.clocksMs[color] += room.timeControl.incrementSeconds * 1000
    room.turnStartedAt = null
    room.drawOfferBy = null

    if (room.game.isCheckmate()) {
      finishRoom(room, resultForWinner(color), 'checkmate')
      return
    }

    if (room.game.isDraw()) {
      finishRoom(room, 'draw', getAutomaticDrawReason(room.game))
      return
    }

    room.turnStartedAt = now
    sendRoomState(room.id)
  })

  socket.on('resign', () => {
    const context = getPlayerContext(socket)
    if (!context) return

    const { room, color } = context

    if (room.status !== 'playing') {
      sendRoomError(socket, 'Сейчас нельзя сдаться: партия не идёт.')
      return
    }

    finishRoom(room, resultForLoser(color), 'resignation')
  })

  socket.on('offerDraw', () => {
    const context = getPlayerContext(socket)
    if (!context) return

    const { room, color } = context

    if (room.status !== 'playing') {
      sendRoomError(socket, 'Предлагать ничью можно во время партии.')
      return
    }

    if (room.drawOfferBy) {
      sendRoomError(socket, 'Предложение ничьей уже ожидает ответа.')
      return
    }

    room.drawOfferBy = color
    sendRoomState(room.id)
  })

  socket.on('acceptDraw', () => {
    const context = getPlayerContext(socket)
    if (!context) return

    const { room, color } = context

    if (
      room.status !== 'playing' ||
      !room.drawOfferBy ||
      room.drawOfferBy === color
    ) {
      sendRoomError(socket, 'Нет предложения ничьей, которое можно принять.')
      return
    }

    finishRoom(room, 'draw', 'draw_agreement')
  })

  socket.on('declineDraw', () => {
    const context = getPlayerContext(socket)
    if (!context) return

    const { room, color } = context

    if (!room.drawOfferBy || room.drawOfferBy === color) {
      sendRoomError(socket, 'Нет предложения соперника.')
      return
    }

    room.drawOfferBy = null
    sendRoomState(room.id)
  })

  socket.on('offerRematch', () => {
    offerRematch(socket)
  })

  // Для совместимости со старой версией клиента.
  socket.on('newGame', () => {
    offerRematch(socket)
  })

  socket.on('acceptRematch', () => {
    const context = getPlayerContext(socket)
    if (!context) return

    const { room, color } = context
    const otherColor = color === 'w' ? 'b' : 'w'

    if (
      room.status !== 'finished' ||
      !room.rematchOfferBy ||
      room.rematchOfferBy !== otherColor
    ) {
      sendRoomError(socket, 'Нет предложения реванша, которое можно принять.')
      return
    }

    // При реванше игроки меняются цветами.
    const oldWhite = room.players.w
    room.players.w = room.players.b
    room.players.b = oldWhite

    for (const nextColor of ['w', 'b']) {
      const player = room.players[nextColor]
      if (!player?.socketId) continue

      const playerSocket = io.sockets.sockets.get(player.socketId)
      if (playerSocket) {
        playerSocket.data.roomId = room.id
        playerSocket.data.color = nextColor
      }
    }

    room.game = new Chess()
    room.result = null
    room.drawOfferBy = null
    room.rematchOfferBy = null
    room.finishedAt = null
    room.createdAt = Date.now()

    const initialMs = room.timeControl.initialSeconds * 1000
    room.clocksMs = { w: initialMs, b: initialMs }

    if (areBothPlayersConnected(room)) {
      room.status = 'playing'
      room.turnStartedAt = Date.now()
    } else {
      room.status = 'waiting'
      room.turnStartedAt = null
    }

    sendRoomState(room.id)
  })

  socket.on('declineRematch', () => {
    const context = getPlayerContext(socket)
    if (!context) return

    const { room, color } = context

    if (!room.rematchOfferBy || room.rematchOfferBy === color) {
      sendRoomError(socket, 'Нет предложения реванша от соперника.')
      return
    }

    room.rematchOfferBy = null
    sendRoomState(room.id)
  })

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data.roomId)
    const color = socket.data.color
    const player = room?.players[color]

    if (!room || !player || player.socketId !== socket.id) return

    player.socketId = null
    sendRoomState(room.id)

    console.log('Игрок отключился от комнаты:', room.id)
  })
})

const clockTimer = setInterval(() => {
  const now = Date.now()

  for (const room of rooms.values()) {
    if (room.status !== 'playing' || room.turnStartedAt === null) continue

    const activeColor = room.game.turn()
    const remaining =
      room.clocksMs[activeColor] - Math.max(0, now - room.turnStartedAt)

    if (remaining <= 0) {
      room.clocksMs[activeColor] = 0
      room.turnStartedAt = null

      const result = room.game.isInsufficientMaterial()
        ? 'draw'
        : resultForLoser(activeColor)

      finishRoom(room, result, 'timeout')
      continue
    }

    io.to(room.id).emit('roomClock', {
      roomId: room.id,
      ...getClockSnapshot(room, now),
    })
  }
}, 250)

clockTimer.unref?.()

const cleanupTimer = setInterval(() => {
  const now = Date.now()

  for (const [roomId, room] of rooms.entries()) {
    if (room.players.w?.socketId || room.players.b?.socketId) continue

    const lastActivity = room.finishedAt || room.createdAt

    if (now - lastActivity > 6 * 60 * 60 * 1000) {
      rooms.delete(roomId)
    }
  }
}, 60 * 1000)

cleanupTimer.unref?.()

const port = Number(process.env.PORT) || 3001

server.listen(port, '0.0.0.0', () => {
  console.log(`Шахматный сервер запущен на порту ${port}`)
})