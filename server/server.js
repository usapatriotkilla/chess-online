const http = require('node:http')
const path = require('node:path')
const fs = require('node:fs')
const express = require('express')
const { Server } = require('socket.io')
const { Chess } = require('chess.js')

const app = express()
const server = http.createServer(app)

const distPath = path.join(__dirname, '..', 'dist')
const indexPath = path.join(distPath, 'index.html')

if (fs.existsSync(indexPath)) {
  app.use(express.static(distPath))
  app.get(/.*/, (_req, res) => res.sendFile(indexPath))
}

const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || '*',
  },
})

const rooms = new Map()

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function makeRoomId() {
  let id

  do {
    id = Array.from({ length: 6 }, () => {
      return alphabet[Math.floor(Math.random() * alphabet.length)]
    }).join('')
  } while (rooms.has(id))

  return id
}

function sendRoomState(roomId) {
  const room = rooms.get(roomId)
  if (!room) return

  for (const color of ['w', 'b']) {
    const socketId = room.players[color]
    if (!socketId) continue

    io.to(socketId).emit('roomState', {
      roomId,
      fen: room.game.fen(),
      pgn: room.game.pgn(),
      playerColor: color,
      players: {
        white: Boolean(room.players.w),
        black: Boolean(room.players.b),
      },
    })
  }
}

io.on('connection', (socket) => {
  console.log('Подключился игрок:', socket.id)

  socket.on('createRoom', () => {
    const roomId = makeRoomId()

    rooms.set(roomId, {
      game: new Chess(),
      players: {
        w: socket.id,
        b: null,
      },
    })

    socket.join(roomId)
    socket.data.roomId = roomId
    socket.data.color = 'w'

    sendRoomState(roomId)
    console.log('Создана комната:', roomId)
  })

  socket.on('joinRoom', (rawRoomId) => {
    const roomId = String(rawRoomId ?? '').trim().toUpperCase()

    if (!roomId) {
      socket.emit('roomError', 'Введи код комнаты.')
      return
    }

    const room = rooms.get(roomId)

    if (!room) {
      socket.emit('roomError', 'Комната не найдена. Проверь код.')
      return
    }

    const color = room.players.w
      ? room.players.b
        ? null
        : 'b'
      : 'w'

    if (!color) {
      socket.emit('roomError', 'В этой комнате уже два игрока.')
      return
    }

    room.players[color] = socket.id
    socket.join(roomId)
    socket.data.roomId = roomId
    socket.data.color = color

    sendRoomState(roomId)
  })

  socket.on('makeMove', ({ from, to, promotion = 'q' } = {}) => {
    const roomId = socket.data.roomId
    const color = socket.data.color
    const room = rooms.get(roomId)

    if (!room || !color || room.players[color] !== socket.id) {
      socket.emit('roomError', 'Ты не находишься в комнате.')
      return
    }

    if (room.game.turn() !== color) {
      socket.emit('roomError', 'Сейчас ход соперника.')
      return
    }

    try {
      room.game.move({ from, to, promotion })
      sendRoomState(roomId)
    } catch {
      socket.emit('roomError', 'Так сходить нельзя.')
    }
  })

  socket.on('newGame', () => {
    const roomId = socket.data.roomId
    const color = socket.data.color
    const room = rooms.get(roomId)

    if (!room || !color || room.players[color] !== socket.id) {
      socket.emit('roomError', 'Ты не находишься в комнате.')
      return
    }

    room.game = new Chess()
    sendRoomState(roomId)
  })

  socket.on('disconnect', () => {
    const { roomId, color } = socket.data
    const room = rooms.get(roomId)

    if (!room || !color || room.players[color] !== socket.id) return

    room.players[color] = null

    if (!room.players.w && !room.players.b) {
      rooms.delete(roomId)
      console.log('Комната удалена:', roomId)
    } else {
      sendRoomState(roomId)
      console.log('Игрок отключился от комнаты:', roomId)
    }
  })
})

const port = Number(process.env.PORT) || 3001

server.listen(port, '0.0.0.0', () => {
  console.log(`Шахматный сервер запущен на порту ${port}`)
})