import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import './GameAnalysis.css'

const DEFAULT_FEN = new Chess().fen()

const PIECE_VALUES = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
}

// Теория отмечается, только если сыгранные ходы точно совпали
// с одной из этих встроенных дебютных линий.
const OPENING_BOOK_LINES = [
  ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'],
  ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4'],
  ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1c3', 'g8f6'],
  ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'b1c3', 'd5e4'],
  ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5'],
  ['d2d4', 'd7d5', 'c2c4', 'c7c6', 'g1f3', 'g8f6', 'b1c3', 'd5c4'],
  ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'f8g7', 'e2e4', 'd7d6'],
]

function safeFen(fen) {
  if (typeof fen === 'string' && fen.trim()) {
    try {
      return new Chess(fen).fen()
    } catch {
      // Если FEN неправильный, ниже используем начальную позицию.
    }
  }

  return DEFAULT_FEN
}

function fallbackReview(fen, message) {
  const normalizedFen = safeFen(fen)

  return {
    moves: [],
    positions: [normalizedFen],
    historyAvailable: false,
    historyError:
      message ||
      (normalizedFen === DEFAULT_FEN
        ? 'Партия завершена без ходов. Оценивается стартовая позиция.'
        : 'Запись ходов недоступна. Оценивается только конечная позиция.'),
  }
}

function makeReview(pgn, finalFen) {
  let sourceGame = null
  let historyError = ''

  if (typeof pgn === 'string' && pgn.trim()) {
    try {
      sourceGame = new Chess()
      sourceGame.loadPgn(pgn)
    } catch {
      historyError = 'Не удалось прочитать запись ходов партии.'
    }
  } else if (pgn && typeof pgn.history === 'function') {
    sourceGame = pgn
  }

  if (!sourceGame) {
    return fallbackReview(finalFen, historyError)
  }

  let sourceMoves = []
  let startingFen = ''

  try {
    sourceMoves = sourceGame.history({ verbose: true })
    const headers =
      typeof sourceGame.header === 'function' ? sourceGame.header() : {}

    startingFen = headers?.FEN || ''
  } catch {
    return fallbackReview(
      finalFen,
      'Не удалось восстановить запись ходов. Оценивается только конечная позиция.',
    )
  }

  if (sourceMoves.length === 0) {
    return fallbackReview(
      finalFen || startingFen || sourceGame.fen(),
      'Партия завершена без ходов. Оценивается стартовая позиция.',
    )
  }

  let replay

  try {
    replay = startingFen ? new Chess(startingFen) : new Chess()
  } catch {
    return fallbackReview(
      finalFen,
      'Не удалось восстановить начальную позицию. Оценивается только конечная позиция.',
    )
  }

  const positions = [replay.fen()]
  const moves = []

  for (const sourceMove of sourceMoves) {
    try {
      const move = replay.move({
        from: sourceMove.from,
        to: sourceMove.to,
        promotion: sourceMove.promotion || 'q',
      })

      if (!move) {
        throw new Error('Ход не удалось восстановить.')
      }

      moves.push(move)
      positions.push(replay.fen())
    } catch {
      return fallbackReview(
        finalFen,
        'Не удалось восстановить все ходы партии. Оценивается только конечная позиция.',
      )
    }
  }

  if (typeof finalFen === 'string' && finalFen.trim()) {
    const normalizedFinalFen = safeFen(finalFen)

    if (replay.fen() !== normalizedFinalFen) {
      return fallbackReview(
        normalizedFinalFen,
        'Запись ходов не совпадает с конечной позицией. Оценивается только она.',
      )
    }
  }

  return {
    moves,
    positions,
    historyAvailable: true,
    historyError: '',
  }
}

function moveToUci(move) {
  return `${move.from}${move.to}${move.promotion || ''}`
}

function isOpeningBookMove(moves, moveIndex) {
  const playedMoves = moves
    .slice(0, moveIndex + 1)
    .map((move) => moveToUci(move))

  return OPENING_BOOK_LINES.some((line) => {
    return (
      playedMoves.length <= line.length &&
      playedMoves.every((move, index) => move === line[index])
    )
  })
}

function terminalEvaluation(game) {
  if (game.isCheckmate()) {
    const cp = game.turn() === 'w' ? -10000 : 10000
    return { cp, mate: cp > 0 ? 1 : -1 }
  }

  if (game.isDraw()) {
    return { cp: 0, mate: null }
  }

  return null
}

function parseEvaluation(line, sideToMove) {
  const match = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/)
  if (!match) return null

  const value = Number(match[2])

  if (match[1] === 'cp') {
    return {
      cp: sideToMove === 'w' ? value : -value,
      mate: null,
    }
  }

  const whiteMate = sideToMove === 'w' ? value : -value
  const sign = Math.sign(whiteMate)

  return {
    cp:
      sign === 0
        ? 0
        : sign *
          (10000 - Math.min(999, Math.abs(whiteMate)) * 10),
    mate: whiteMate,
  }
}

function classifyMoves(moves, evaluations) {
  return moves.map((move, index) => {
    if (isOpeningBookMove(moves, index)) {
      return {
        label: 'Ход по теории',
        kind: 'book',
        loss: null,
      }
    }

    const before = evaluations[index]?.cp
    const after = evaluations[index + 1]?.cp

    if (!Number.isFinite(before) || !Number.isFinite(after)) {
      return { label: 'Нет оценки', kind: 'unknown', loss: null }
    }

    const loss = Math.max(
      0,
      move.color === 'w' ? before - after : after - before,
    )

    const nextMove = moves[index + 1]
    const likelySacrifice =
      nextMove &&
      nextMove.color !== move.color &&
      nextMove.to === move.to &&
      nextMove.captured === move.piece &&
      PIECE_VALUES[move.piece] >= 3 &&
      loss <= 35

    if (likelySacrifice) {
      return { label: 'Бриллиантовый*', kind: 'brilliant', loss }
    }

    if (loss <= 15) {
      return { label: 'Лучший ход', kind: 'best', loss }
    }

    if (loss <= 50) {
      return { label: 'Хороший ход', kind: 'good', loss }
    }

    if (loss <= 100) {
      return { label: 'Неточность', kind: 'inaccuracy', loss }
    }

    if (loss <= 250) {
      return { label: 'Ошибка', kind: 'mistake', loss }
    }

    return { label: 'Грубая ошибка', kind: 'blunder', loss }
  })
}

function formatEvaluation(evaluation) {
  if (!evaluation || !Number.isFinite(evaluation.cp)) return '—'

  if (evaluation.mate !== null && evaluation.mate !== 0) {
    return `${evaluation.mate > 0 ? '+' : '−'}M${Math.abs(evaluation.mate)}`
  }

  const pawns = (evaluation.cp / 100).toFixed(1)
  return evaluation.cp > 0 ? `+${pawns}` : pawns
}

function getAdvantageLabel(evaluation) {
  if (!evaluation) return 'Оценка появится после анализа'

  if (evaluation.mate !== null && evaluation.mate !== 0) {
    return evaluation.mate > 0
      ? 'Матовая атака у белых'
      : 'Матовая атака у чёрных'
  }

  if (Math.abs(evaluation.cp) < 25) {
    return 'Позиция примерно равная'
  }

  return `Преимущество ${evaluation.cp > 0 ? 'белых' : 'чёрных'}`
}

function AnalysisMarkIcon({ kind }) {
  const symbols = {
    brilliant: '◆',
    best: '!',
    good: '!',
    inaccuracy: '?',
    mistake: '?',
    blunder: '??',
    unknown: '·',
  }

  if (kind === 'book') {
    return (
      <svg
        className="analysis-book-icon"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path d="M4 5.5h4.4A3.6 3.6 0 0 1 12 9.1V19a3.4 3.4 0 0 0-3.4-3.4H4z" />
        <path d="M20 5.5h-4.4A3.6 3.6 0 0 0 12 9.1V19a3.4 3.4 0 0 1 3.4-3.4H20z" />
        <path d="M7 8h2M7 11h2M15 8h2M15 11h2" />
      </svg>
    )
  }

  return <span aria-hidden="true">{symbols[kind] || '·'}</span>
}

export default function GameAnalysis({
  pgn,
  fen,
  onPositionChange,
  onClose,
}) {
  const review = useMemo(() => makeReview(pgn, fen), [pgn, fen])

  const [currentPly, setCurrentPly] = useState(review.moves.length)
  const [analysisRun, setAnalysisRun] = useState(0)
  const [analysis, setAnalysis] = useState({
    status: 'loading',
    completedPositions: 0,
    totalPositions: 0,
    evaluations: [],
    annotations: [],
    error: '',
  })

  useEffect(() => {
    setCurrentPly(review.moves.length)
  }, [review])

  useEffect(() => {
    if (!review.historyAvailable) return

    const ply = Math.max(0, Math.min(currentPly, review.moves.length))
    const selectedFen = review.positions[ply]
    if (!selectedFen) return

    onPositionChange?.({
      fen: selectedFen,
      ply,
      move: ply > 0 ? review.moves[ply - 1] : null,
      annotation: ply > 0 ? analysis.annotations?.[ply - 1] || null : null,
    })
  }, [analysis.annotations, currentPly, onPositionChange, review])

  useEffect(() => {
    let cancelled = false
    let worker
    let positionIndex = 0
    let waitingForBestMove = false
    let latestScore = null
    let latestDepth = -1
    let started = false

    const evaluations = Array(review.positions.length).fill(null)

    function publish(status = 'running', error = '') {
      if (cancelled) return

      setAnalysis({
        status,
        completedPositions: evaluations.filter((item) => item !== null).length,
        totalPositions: evaluations.length,
        evaluations: evaluations.slice(),
        annotations:
          status === 'done'
            ? classifyMoves(review.moves, evaluations)
            : [],
        error,
      })
    }

    setAnalysis({
      status: 'loading',
      completedPositions: 0,
      totalPositions: review.positions.length,
      evaluations: [],
      annotations: [],
      error: '',
    })

    function analyzeNextPosition() {
      if (cancelled) return

      while (positionIndex < review.positions.length) {
        const position = new Chess(review.positions[positionIndex])
        const terminal = terminalEvaluation(position)

        if (terminal) {
          evaluations[positionIndex] = terminal
          positionIndex += 1
          publish('running')
          continue
        }

        latestScore = null
        latestDepth = -1
        waitingForBestMove = true

        try {
          worker.postMessage(`position fen ${review.positions[positionIndex]}`)
          worker.postMessage('go depth 10')
        } catch {
          waitingForBestMove = false
          publish('error', 'Не удалось передать позицию Stockfish.')
        }

        return
      }

      publish('done')
    }

    try {
      worker = new Worker('/stockfish/stockfish-19-lite-single.js')
    } catch {
      publish('error', 'Не удалось запустить Stockfish.')
      return undefined
    }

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
          if (!started) {
            started = true
            analyzeNextPosition()
          }

          continue
        }

        if (line.startsWith('info ') && waitingForBestMove) {
          if (/\b(lowerbound|upperbound)\b/.test(line)) continue

          const depthMatch = line.match(/\bdepth\s+(\d+)/)
          const depth = Number(depthMatch?.[1] || 0)
          const position = new Chess(review.positions[positionIndex])
          const score = parseEvaluation(line, position.turn())

          if (score && depth >= latestDepth) {
            latestScore = score
            latestDepth = depth
          }

          continue
        }

        if (line.startsWith('bestmove ') && waitingForBestMove) {
          waitingForBestMove = false
          evaluations[positionIndex] = latestScore || { cp: 0, mate: null }
          positionIndex += 1
          publish('running')
          analyzeNextPosition()
        }
      }
    }

    worker.onerror = () => {
      waitingForBestMove = false
      publish(
        'error',
        'Stockfish не загрузился. Проверь файлы в public/stockfish.',
      )
    }

    worker.postMessage('uci')

    return () => {
      cancelled = true
      worker?.terminate()
    }
  }, [review, analysisRun])

  const selectedPly = Math.max(
    0,
    Math.min(currentPly, review.moves.length),
  )

  const currentEvaluation = analysis.evaluations[selectedPly]
  const score = Number.isFinite(currentEvaluation?.cp)
    ? currentEvaluation.cp
    : 0

  const clampedScore = Math.max(-800, Math.min(800, score))
  const whitePercent = Math.max(
    5,
    Math.min(95, 50 + (clampedScore / 800) * 45),
  )

  const selectedMove =
    selectedPly > 0 ? review.moves[selectedPly - 1] : null

  const selectedPositionLabel = !review.historyAvailable
    ? 'Текущая позиция'
    : selectedMove
      ? `${Math.ceil(selectedPly / 2)}${
          selectedMove.color === 'b' ? '...' : '.'
        } ${selectedMove.san}`
      : 'Начальная позиция'

  const progress = analysis.totalPositions
    ? Math.round(
        (analysis.completedPositions / analysis.totalPositions) * 100,
      )
    : 0

  const moveRows = []

  for (let index = 0; index < review.moves.length; index += 2) {
    moveRows.push(index)
  }

  let analysisStatus = 'Запускаем Stockfish…'

  if (analysis.status === 'running') {
    analysisStatus = `Stockfish анализирует позиции: ${analysis.completedPositions}/${analysis.totalPositions} · ${progress}%`
  } else if (analysis.status === 'done') {
    analysisStatus = 'Анализ завершён.'
  } else if (analysis.status === 'error') {
    analysisStatus = analysis.error
  }

  const historySummary = review.historyAvailable
    ? `${review.moves.length} полуходов · Stockfish, глубина 10`
    : review.historyError.includes('без ходов')
      ? 'Партия завершена без ходов'
      : 'История ходов недоступна'

  function renderMoveCell(moveIndex) {
    const move = review.moves[moveIndex]
    if (!move) return <span className="analysis-move-empty" />

    const annotation = analysis.annotations?.[moveIndex]
    const annotationTitle =
      annotation?.kind === 'brilliant'
        ? 'Эвристическая метка; это не официальная классификация Chess.com.'
        : annotation?.label

    return (
      <button
        type="button"
        className={[
          'analysis-move-cell',
          selectedPly === moveIndex + 1 ? 'is-current' : '',
        ].join(' ')}
        onClick={() => setCurrentPly(moveIndex + 1)}
        aria-pressed={selectedPly === moveIndex + 1}
      >
        <strong>{move.san}</strong>

        {annotation && (
          <small
            className={`analysis-mark is-${annotation.kind}`}
            title={annotationTitle}
          >
            <span className="analysis-mark-icon">
              <AnalysisMarkIcon kind={annotation.kind} />
            </span>
            <span>{annotation.label}</span>
          </small>
        )}
      </button>
    )
  }

  return (
    <section
      className="game-analysis-panel"
      aria-label="Послепартийный разбор"
    >
      <header className="analysis-panel-header">
        <div className="analysis-panel-heading">
          <span className="analysis-eyebrow">ПОСЛЕПАРТИЙНЫЙ РАЗБОР</span>
          <h3>Анализ партии</h3>
          <p>{historySummary}</p>
        </div>

        <div className="analysis-panel-actions">
          <button
            className="analysis-action-button"
            type="button"
            onClick={() => setAnalysisRun((value) => value + 1)}
          >
            Пересчитать
          </button>

          <button
            className="analysis-action-button is-primary"
            type="button"
            onClick={onClose}
          >
            ← К партии
          </button>
        </div>
      </header>

      <section className="analysis-panel-card analysis-evaluation-card">
        <div className="analysis-score-row">
          <div>
            <span className="analysis-card-label">Оценка Stockfish</span>
            <strong className="analysis-evaluation-value">
              {formatEvaluation(currentEvaluation)}
            </strong>
          </div>

          <span className="analysis-position-label">
            {selectedPositionLabel}
          </span>
        </div>

        <strong className="analysis-advantage-label">
          {getAdvantageLabel(currentEvaluation)}
        </strong>

        <div
          className="analysis-advantage-bar"
          role="img"
          aria-label={`Условная шкала преимущества: белые ${Math.round(
            whitePercent,
          )}%, чёрные ${Math.round(
            100 - whitePercent,
          )}%. Это не вероятность победы.`}
        >
          <span
            className="analysis-advantage-black"
            style={{ width: `${100 - whitePercent}%` }}
          />
          <span
            className="analysis-advantage-white"
            style={{ width: `${whitePercent}%` }}
          />
        </div>

        <div className="analysis-advantage-keys">
          <span>Чёрные</span>
          <span>Белые</span>
        </div>

        <p className="analysis-status-text" role="status">
          {analysisStatus}
        </p>

        {analysis.status === 'running' && (
          <div
            className="analysis-progress-track"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <span style={{ width: `${progress}%` }} />
          </div>
        )}

        {review.historyError && (
          <p className="analysis-history-warning" role="status">
            {review.historyError}
          </p>
        )}

        <p
          className="analysis-brief-note"
          title="Оценки приблизительные и зависят от Stockfish и глубины анализа. Метка «Бриллиантовый» — эвристическая, а не официальная классификация Chess.com."
        >
          ⓘ Оценки примерные · метки ориентировочные
        </p>

        <div className="analysis-navigation">
          <button
            type="button"
            onClick={() => setCurrentPly(0)}
            disabled={!review.historyAvailable || selectedPly === 0}
            aria-label="К началу партии"
          >
            |←
          </button>

          <button
            type="button"
            onClick={() =>
              setCurrentPly((value) => Math.max(0, value - 1))
            }
            disabled={!review.historyAvailable || selectedPly === 0}
            aria-label="Предыдущий ход"
          >
            ←
          </button>

          <span>
            {review.historyAvailable
              ? `${selectedPly} / ${review.moves.length}`
              : '—'}
          </span>

          <button
            type="button"
            onClick={() =>
              setCurrentPly((value) =>
                Math.min(review.moves.length, value + 1),
              )
            }
            disabled={
              !review.historyAvailable ||
              selectedPly >= review.moves.length
            }
            aria-label="Следующий ход"
          >
            →
          </button>

          <button
            type="button"
            onClick={() => setCurrentPly(review.moves.length)}
            disabled={
              !review.historyAvailable ||
              selectedPly >= review.moves.length
            }
            aria-label="К концу партии"
          >
            →|
          </button>
        </div>
      </section>

      <section className="analysis-panel-card analysis-moves-card">
        <h4>Ходы партии</h4>

        {review.historyAvailable ? (
          <div className="analysis-moves-list">
            <button
              className={[
                'analysis-start-position',
                selectedPly === 0 ? 'is-current' : '',
              ].join(' ')}
              type="button"
              onClick={() => setCurrentPly(0)}
              aria-pressed={selectedPly === 0}
            >
              Начальная позиция
            </button>

            {moveRows.map((whiteIndex) => (
              <div className="analysis-move-row" key={whiteIndex}>
                <span className="analysis-move-number">
                  {Math.floor(whiteIndex / 2) + 1}.
                </span>

                {renderMoveCell(whiteIndex)}
                {renderMoveCell(whiteIndex + 1)}
              </div>
            ))}
          </div>
        ) : (
          <p className="analysis-no-moves">
            Список ходов недоступен. Передана только текущая позиция.
          </p>
        )}
      </section>
    </section>
  )
}