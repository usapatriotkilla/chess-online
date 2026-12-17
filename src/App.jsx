import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { io } from 'socket.io-client'
import './App.css'

const files = 'abcdefgh'

const BOT_LEVELS = {
  beginner: { label: 'Новичок', skill: 0, movetime: 150 },
  easy: { label: 'Лёгкий', skill: 4, movetime: 300 },
  medium: { label: 'Средний', skill: 9, movetime: 600 },
  hard: { label: 'Сложный', skill: 15, movetime: 1000 },
  expert: { label: 'Эксперт', skill: 20, movetime: 1600 },
}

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
  const stockfishRef = useRef(null)
  const gameRef = useRef(null)
  const botActiveRef = useRef(false)
  const botPendingFenRef = useRef(null)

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

  const [botLevel, setBotLevel] = useState('beginner')
  const [engineReady, setEngineReady] = useState(false)
  const [botThinking, setBotThinking] = useState(false)
  const [botError, setBotError] = useState('')

  // Храним актуальную партию в ref, чтобы обработчик Stockfish видел свежую позицию.
  gameRef.current = game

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
      if (botPendingFenRef.current) {
        stockfishRef.current?.postMessage('stop')
      }

      botActiveRef.current = false
      botPendingFenRef.current = null

      const nextGame = new Chess(state.fen)
      gameRef.current = nextGame

      setRoomState(state)
      setGame(nextGame)
      setScreen('online')
      setSelectedSquare(null)
      setLegalMoves([])
      setLastMove(null)
      setRoomError('')
    }

    const handleRoomError = (message) => setRoomError(message)

    const handleConnectError = () => {
      setRoomError(
        'Не удалось подключиться. Проверь, что шахматный сервер запущен.',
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

  // Загружаем Stockfish в отдельном Web Worker.
  useEffect(() => {
    let worker

    try {
      worker = new Worker('/stockfish/stockfish-19-lite-single.js')
    } catch {
      setBotError('Не удалось запустить Stockfish.')
      return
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
        botPendingFenRef.current = null
        setBotThinking(false)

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

        const nextGame = new Chess(fen)

        try {
          const move = nextGame.move({
            from: uciMove.slice(0, 2),
            to: uciMove.slice(2, 4),
            promotion: uciMove[4] ?? 'q',
          })

          gameRef.current = nextGame
          setGame(nextGame)
          setLastMove([move.from, move.to])
          setSelectedSquare(null)
          setLegalMoves([])
        } catch {
          setBotError('Не удалось применить ход Stockfish. Начни новую партию.')
        }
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
      worker.terminate()

      if (stockfishRef.current === worker) {
        stockfishRef.current = null
      }
    }
  }, [])

  // Когда белые сходили, просим Stockfish найти ответный ход за чёрных.
  useEffect(() => {
    if (
      screen !== 'bot' ||
      !botActiveRef.current ||
      !engineReady ||
      botThinking ||
      game.turn() !== 'b' ||
      game.isGameOver()
    ) {
      return
    }

    const worker = stockfishRef.current
    if (!worker) return

    const level = BOT_LEVELS[botLevel]
    const fen = game.fen()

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
  }, [screen, game, botLevel, engineReady, botThinking])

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

  function startBotGame() {
    if (!engineReady || botThinking) return

    pendingActionRef.current = null
    socket.disconnect()
    setConnected(false)
    setRoomState(null)

    botActiveRef.current = true
    botPendingFenRef.current = null

    const nextGame = new Chess()
    gameRef.current = nextGame

    setGame(nextGame)
    setScreen('bot')
    setSelectedSquare(null)
    setLegalMoves([])
    setLastMove(null)
    setBotError('')
    setRoomError('')
  }

  function startLocalGame() {
    if (botPendingFenRef.current) {
      stockfishRef.current?.postMessage('stop')
    }

    pendingActionRef.current = null
    botPendingFenRef.current = null
    botActiveRef.current = false

    socket.disconnect()
    setConnected(false)
    setRoomState(null)

    const nextGame = new Chess()
    gameRef.current = nextGame

    setGame(nextGame)
    setScreen('local')
    setSelectedSquare(null)
    setLegalMoves([])
    setLastMove(null)
    setRoomError('')
  }

  function goToMenu() {
    if (botPendingFenRef.current) {
      stockfishRef.current?.postMessage('stop')
    }

    pendingActionRef.current = null
    botPendingFenRef.current = null
    botActiveRef.current = false

    socket.disconnect()
    setConnected(false)
    setRoomState(null)

    const nextGame = new Chess()
    gameRef.current = nextGame

    setGame(nextGame)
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
    setBotError('')

    if (screen === 'online') {
      sendOnlineEvent('newGame')
      return
    }

    botPendingFenRef.current = null
    botActiveRef.current = screen === 'bot'

    const nextGame = new Chess()
    gameRef.current = nextGame
    setGame(nextGame)
  }

  function handleSquareClick(square) {
    if (game.isGameOver()) return

    const isOnline = screen === 'online'
    const isBot = screen === 'bot'

    if (
      isOnline &&
      (!roomState || !connected || roomState.playerColor !== game.turn())
    ) {
      return
    }

    if (isBot && (!engineReady || botThinking || game.turn() !== 'w')) {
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
          gameRef.current = nextGame
          setGame(nextGame)
          setLastMove([move.from, move.to])
        }

        setSelectedSquare(null)
        setLegalMoves([])
        return
      } catch {
        // Если ход невозможен, попробуем выбрать другую свою фигуру.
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
  const isBot = screen === 'bot'
  const botInfo = BOT_LEVELS[botLevel]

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
    : isBot
      ? `Stockfish · ${botInfo.label}`
      : 'Игрок 2'

  const bottomCaption = isOnline
    ? connected
      ? 'Ты в комнате'
      : 'Нет связи'
    : isBot
      ? 'Ты играешь белыми'
      : 'Игрок 1'

  const gameStatus = isOnline
    ? !connected
      ? 'Нет связи с сервером'
      : !bothPlayers
        ? 'Ждём друга'
        : getStatus(game)
    : isBot && !engineReady
      ? 'Загрузка Stockfish…'
      : isBot && botThinking
        ? 'Stockfish думает…'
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

            <section className="bot-panel">
              <div className="card-label">
                <span className="turn-chip black-turn" />
                ИГРА ПРОТИВ БОТА
              </div>

              <label
                className="join-label bot-level-label"
                htmlFor="bot-level"
              >
                УРОВЕНЬ СЛОЖНОСТИ
              </label>

              <select
                id="bot-level"
                className="join-input bot-level-select"
                value={botLevel}
                onChange={(event) => setBotLevel(event.target.value)}
              >
                <option value="beginner">Новичок</option>
                <option value="easy">Лёгкий</option>
                <option value="medium">Средний</option>
                <option value="hard">Сложный</option>
                <option value="expert">Эксперт</option>
              </select>

              <button
                className="new-game-button bot-start-button"
                type="button"
                onClick={startBotGame}
                disabled={!engineReady || botThinking}
              >
                {botThinking
                  ? 'Stockfish завершает ход…'
                  : engineReady
                    ? 'Играть против Stockfish'
                    : 'Загружаем Stockfish…'}
              </button>

              <p className="engine-status">
                {engineReady ? 'Движок готов.' : 'Загружаем шахматный движок…'}
              </p>

              {botError && (
                <p className="error-message" role="alert">
                  {botError}
                </p>
              )}
            </section>

            <div className="lobby-divider" />

            <button
              className="secondary-button local-button"
              type="button"
              onClick={startLocalGame}
            >
              Играть вдвоём за одним компьютером
            </button>

            <p className="lobby-note">
              В опубликованной версии отправь другу ссылку и код комнаты.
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
                    : isBot
                      ? 'Stockfish'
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
                    : isBot
                      ? 'Ты · Белые'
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
                {isOnline
                  ? 'ОНЛАЙН-ПАРТИЯ'
                  : isBot
                    ? 'ИГРА ПРОТИВ STOCKFISH'
                    : 'ЛОКАЛЬНАЯ ПАРТИЯ'}
              </div>

              <h2>{gameStatus}</h2>

              <p className="description">
                {isOnline
                  ? bothPlayers
                    ? 'Ходи, когда очередь твоего цвета. Ходы автоматически появятся у соперника.'
                    : 'Отправь код комнаты другу и дождись, пока он подключится.'
                  : isBot
                    ? botThinking
                      ? 'Stockfish рассчитывает ответный ход.'
                      : `Ты играешь белыми. Уровень бота: ${botInfo.label}.`
                    : 'Выбери свою фигуру, затем нажми на подсвеченную клетку.'}
              </p>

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

              {roomError && (
                <p className="error-message" role="alert">
                  {roomError}
                </p>
              )}

              <button
                className="new-game-button"
                type="button"
                onClick={startNewGame}
                disabled={
                  (isOnline && (!connected || !bothPlayers)) ||
                  (isBot && botThinking)
                }
              >
                <span>↻</span>
                Новая партия
              </button>

              <button
                className="secondary-button leave-button"
                type="button"
                onClick={goToMenu}
              >
                Выйти в меню
              </button>

              <div className="how-to">
                <span className="how-to-icon">♟</span>
                <div>
                  <strong>
                    {isOnline
                      ? 'Игра с другом'
                      : isBot
                        ? `Stockfish · ${botInfo.label}`
                        : 'Игра за одним компьютером'}
                  </strong>
                  <p>
                    {isOnline
                      ? 'Код комнаты можно скопировать и отправить сопернику.'
                      : isBot
                        ? 'Ты ходишь белыми; после твоего хода компьютер ответит сам.'
                        : 'Белые ходят первыми. Подсвеченные клетки — возможные ходы.'}
                  </p>
                </div>
              </div>
            </section>

            <section className="next-card">
              <p className="next-label">ШАХМАТНАЯ ПАРТИЯ</p>
              <h3>{isBot ? 'Пять уровней сложности' : 'Ходы по правилам'}</h3>
              <p>
                {isBot
                  ? 'Выбери сложность в меню и сыграй партию против Stockfish.'
                  : 'Игра распознаёт шах, мат и ничью.'}
              </p>
            </section>
          </aside>
        </main>
      )}
    </div>
  )
}

export default App