import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { io } from 'socket.io-client'
import './App.css'

const files = 'abcdefgh'

const pieceSymbols = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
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

function App() {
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

  const [screen, setScreen] = useState('home')
  const [game, setGame] = useState(() => new Chess())
  const [roomState, setRoomState] = useState(null)
  const [roomInput, setRoomInput] = useState('')
  const [roomError, setRoomError] = useState('')
  const [connected, setConnected] = useState(false)
  const [copied, setCopied] = useState(false)
  const [selectedSquare, setSelectedSquare] = useState(null)
  const [legalMoves, setLegalMoves] = useState([])
  const [lastMove, setLastMove] = useState(null)

  useEffect(() => {
    const handleConnect = () => {
      setConnected(true)
      setRoomError('')

      const action = pendingActionRef.current
      pendingActionRef.current = null
      if (action) action()
    }

    const handleDisconnect = () => setConnected(false)

    const handleRoomState = (state) => {
      setRoomState(state)
      setGame(new Chess(state.fen))
      setScreen('online')
      setSelectedSquare(null)
      setLegalMoves([])
      setLastMove(null)
      setRoomError('')
    }

    const handleRoomError = (message) => setRoomError(message)

    const handleConnectError = () => {
      setRoomError(
        'Не удалось подключиться. Проверь, что сервер запущен в терминале.',
      )
    }

    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)
    socket.on('roomState', handleRoomState)
    socket.on('roomError', handleRoomError)
    socket.on('connect_error', handleConnectError)

    return () => {
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
      socket.off('roomState', handleRoomState)
      socket.off('roomError', handleRoomError)
      socket.off('connect_error', handleConnectError)
      socket.disconnect()
    }
  }, [socket])

  function sendOnlineEvent(eventName, data) {
    setRoomError('')

    const send = () => socket.emit(eventName, data)

    if (socket.connected) {
      send()
    } else {
      pendingActionRef.current = send
      socket.connect()
    }
  }

  function joinRoom() {
    const code = roomInput.trim().toUpperCase()

    if (!code) {
      setRoomError('Сначала введи код комнаты.')
      return
    }

    sendOnlineEvent('joinRoom', code)
  }

  function startLocalGame() {
    pendingActionRef.current = null
    socket.disconnect()
    setConnected(false)
    setRoomState(null)
    setGame(new Chess())
    setScreen('local')
    setSelectedSquare(null)
    setLegalMoves([])
    setLastMove(null)
    setRoomError('')
  }

  function goToMenu() {
    pendingActionRef.current = null
    socket.disconnect()
    setConnected(false)
    setRoomState(null)
    setGame(new Chess())
    setScreen('home')
    setSelectedSquare(null)
    setLegalMoves([])
    setLastMove(null)
    setRoomError('')
  }

  function startNewGame() {
    setSelectedSquare(null)
    setLegalMoves([])
    setLastMove(null)

    if (screen === 'online') {
      sendOnlineEvent('newGame')
    } else {
      setGame(new Chess())
    }
  }

  function handleSquareClick(square) {
    if (game.isGameOver()) return

    const isOnline = screen === 'online'

    if (
      isOnline &&
      (!roomState || !connected || roomState.playerColor !== game.turn())
    ) {
      return
    }

    const clickedPiece = game.get(square)

    if (selectedSquare) {
      const nextGame = new Chess(game.fen())

      try {
        const move = nextGame.move({
          from: selectedSquare,
          to: square,
          promotion: 'q',
        })

        if (isOnline) {
          sendOnlineEvent('makeMove', {
            from: move.from,
            to: move.to,
            promotion: move.promotion ?? 'q',
          })
        } else {
          setGame(nextGame)
          setLastMove([move.from, move.to])
        }

        setSelectedSquare(null)
        setLegalMoves([])
        return
      } catch {
        // Если ход не подходит, проверим, выбрана ли другая своя фигура.
      }
    }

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

  const isOnline = screen === 'online'
  const bothPlayers = Boolean(
    roomState?.players.white && roomState?.players.black,
  )
  const ownColor = isOnline ? roomState?.playerColor ?? 'w' : 'w'
  const opponentColor = ownColor === 'w' ? 'b' : 'w'
  const topColor = isOnline ? opponentColor : 'b'
  const bottomColor = isOnline ? ownColor : 'w'
  const blackPerspective = isOnline && roomState?.playerColor === 'b'

  const isColorPresent = (color) => {
    if (!isOnline) return true
    const key = color === 'w' ? 'white' : 'black'
    return Boolean(roomState?.players[key])
  }

  const topCaption = isOnline
    ? isColorPresent(topColor)
      ? 'Подключён'
      : 'Ждём подключения'
    : 'Игрок 2'

  const bottomCaption = isOnline
    ? connected
      ? 'Ты в комнате'
      : 'Нет связи'
    : 'Игрок 1'

  const gameStatus = isOnline
    ? !connected
      ? 'Нет связи с сервером'
      : !bothPlayers
        ? 'Ждём друга'
        : getStatus(game)
    : getStatus(game)

  const boardRows = game.board()
  const displayedBoard = blackPerspective
    ? boardRows.slice().reverse().map((row) => row.slice().reverse())
    : boardRows

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-icon">♞</div>

        <div className="brand-copy">
          <p>ШАХМАТЫ В БРАУЗЕРЕ</p>
          <h1>ХОД ЗА ТОБОЙ</h1>
        </div>

        {screen === 'home' ? (
          <span className="mode-pill">
            <span className="mode-dot" />
            ГОТОВ К ИГРЕ
          </span>
        ) : (
          <button className="back-button" type="button" onClick={goToMenu}>
            ← В меню
          </button>
        )}
      </header>

      {screen === 'home' ? (
        <main className="lobby-layout">
          <section className="lobby-card">
            <div className="card-label">
              <span className="turn-chip white-turn" />
              ОНЛАЙН-КОМНАТА
            </div>

            <h2 className="lobby-title">Сыграем партию?</h2>
            <p className="lobby-copy">
              Создай комнату и отправь её код другу.
            </p>

            <button
              className="new-game-button"
              type="button"
              onClick={() => sendOnlineEvent('createRoom')}
            >
              Создать комнату
            </button>

            <div className="join-section">
              <label className="join-label" htmlFor="room-code">
                ИЛИ ВВЕДИ КОД КОМНАТЫ
              </label>

              <div className="join-form">
                <input
                  id="room-code"
                  className="join-input"
                  value={roomInput}
                  onChange={(event) =>
                    setRoomInput(event.target.value.toUpperCase())
                  }
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') joinRoom()
                  }}
                  placeholder="Например, 7K4P2A"
                  maxLength={6}
                />

                <button
                  className="secondary-button join-button"
                  type="button"
                  onClick={joinRoom}
                >
                  Войти
                </button>
              </div>
            </div>

            {roomError && (
              <p className="error-message" role="alert">
                {roomError}
              </p>
            )}

            <div className="lobby-divider" />

            <button
              className="secondary-button local-button"
              type="button"
              onClick={startLocalGame}
            >
              Играть вдвоём за одним компьютером
            </button>

            <p className="lobby-note">
              Сейчас сервер работает только на твоём компьютере. Для проверки
              открой игру во второй вкладке; чтобы подключить друга через
              интернет, позже разместим сервер онлайн.
            </p>
          </section>
        </main>
      ) : (
        <main className="game-layout">
          <section className="board-area" aria-label="Шахматная доска">
            <div className={`player-row ${game.turn() === topColor ? 'is-active' : ''}`}>
              <div
                className={`player-avatar ${
                  topColor === 'w' ? 'light-avatar' : 'dark-avatar'
                }`}
              >
                {pieceSymbols[topColor].k}
              </div>

              <div className="player-details">
                <span className="player-name">
                  {isOnline
                    ? 'Соперник'
                    : topColor === 'w'
                      ? 'Белые'
                      : 'Чёрные'}
                </span>
                <span className="player-caption">{topCaption}</span>
              </div>

              <span className="turn-tag">ХОД</span>
            </div>

            <div className="board-frame">
              <div className="chessboard">
                {displayedBoard.map((row, rowIndex) =>
                  row.map((piece, columnIndex) => {
                    const square = blackPerspective
                      ? `${files[7 - columnIndex]}${rowIndex + 1}`
                      : `${files[columnIndex]}${8 - rowIndex}`

                    const isLight = (rowIndex + columnIndex) % 2 === 0
                    const isLegalTarget = legalMoves.includes(square)
                    const isLastMove = lastMove?.includes(square) ?? false

                    const squareClassName = [
                      'square',
                      isLight ? 'light' : 'dark',
                      selectedSquare === square ? 'selected' : '',
                      isLastMove ? 'last-move' : '',
                    ].join(' ')

                    return (
                      <button
                        key={square}
                        type="button"
                        className={squareClassName}
                        onClick={() => handleSquareClick(square)}
                        aria-label={square}
                      >
                        {piece && (
                          <span
                            className={`piece ${
                              piece.color === 'w' ? 'white-piece' : 'black-piece'
                            }`}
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
                            {files[blackPerspective ? 7 - columnIndex : columnIndex]}
                          </span>
                        )}
                      </button>
                    )
                  }),
                )}
              </div>
            </div>

            <div
              className={`player-row ${
                game.turn() === bottomColor ? 'is-active' : ''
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
                <span className="player-name">
                  {isOnline
                    ? `Ты · ${bottomColor === 'w' ? 'Белые' : 'Чёрные'}`
                    : bottomColor === 'w'
                      ? 'Белые'
                      : 'Чёрные'}
                </span>
                <span className="player-caption">{bottomCaption}</span>
              </div>

              <span className="turn-tag">ХОД</span>
            </div>
          </section>

          <aside className="sidebar">
            <section className="info-card">
              <div className="card-label">
                <span
                  className={`turn-chip ${
                    game.turn() === 'w' ? 'white-turn' : 'black-turn'
                  }`}
                />
                {isOnline ? 'ОНЛАЙН-ПАРТИЯ' : 'ЛОКАЛЬНАЯ ПАРТИЯ'}
              </div>

              <h2>{gameStatus}</h2>

              <p className="description">
                {isOnline
                  ? bothPlayers
                    ? 'Ходи, когда очередь твоего цвета. Ходы автоматически появятся у соперника.'
                    : 'Отправь код комнаты другу и дождись, пока он подключится.'
                  : 'Выбери свою фигуру, затем нажми на подсвеченную клетку.'}
              </p>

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

              {roomError && (
                <p className="error-message" role="alert">
                  {roomError}
                </p>
              )}

              <button
                className="new-game-button"
                type="button"
                onClick={startNewGame}
                disabled={isOnline && (!connected || !bothPlayers)}
              >
                <span>↻</span>
                Новая партия
              </button>

              <button
                className="secondary-button leave-button"
                type="button"
                onClick={goToMenu}
              >
                {isOnline ? 'Выйти из комнаты' : 'В меню'}
              </button>

              <div className="how-to">
                <span className="how-to-icon">♟</span>
                <div>
                  <strong>
                    {isOnline ? 'Игра с другом' : 'Игра за одним компьютером'}
                  </strong>
                  <p>
                    {isOnline
                      ? 'Код комнаты можно скопировать и отправить сопернику.'
                      : 'Белые ходят первыми. Подсвеченные клетки — возможные ходы.'}
                  </p>
                </div>
              </div>
            </section>

            <section className="next-card">
              <p className="next-label">СЛЕДУЮЩИЙ ШАГ</p>
              <h3>Шахматный бот</h3>
              <p>Когда проверим онлайн-комнаты, добавим игру против компьютера.</p>
            </section>
          </aside>
        </main>
      )}
    </div>
  )
}

export default App