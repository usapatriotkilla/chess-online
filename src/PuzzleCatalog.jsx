import { useMemo, useState } from 'react'
import PuzzleHint from './PuzzleHint'
import './PuzzleCatalog.css'

const boardFiles = 'abcdefgh'

const pieceSymbols = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
}

const emptySolvedSet = new Set()

const difficultyFilters = [
  { id: 'all', label: 'Все уровни' },
  { id: 'easy', label: 'Лёгкие' },
  { id: 'medium', label: 'Средние' },
  { id: 'hard', label: 'Сложные' },
]

const progressFilters = [
  { id: 'all', label: 'Все задачи' },
  { id: 'unsolved', label: 'Не решены' },
  { id: 'solved', label: 'Решены' },
]

function getDifficulty(puzzle) {
  const value = Number(puzzle?.difficulty)

  if (!Number.isFinite(value)) return 1

  return Math.min(5, Math.max(1, Math.round(value)))
}

function getDifficultyBand(puzzle) {
  const difficulty = getDifficulty(puzzle)

  if (difficulty <= 2) return 'easy'
  if (difficulty === 3) return 'medium'
  return 'hard'
}

function getDifficultyLabel(puzzle) {
  const band = getDifficultyBand(puzzle)

  if (band === 'easy') return 'Лёгкая'
  if (band === 'medium') return 'Средняя'
  return 'Сложная'
}

function getPuzzleTheme(puzzle) {
  const tags = Array.isArray(puzzle?.tags)
    ? puzzle.tags.join(' ')
    : puzzle?.tags || ''

  const text = [
    puzzle?.title,
    puzzle?.explanation,
    puzzle?.theme,
    tags,
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('ru-RU')

  if (/(мат|mate|checkmate)/i.test(text)) return 'Матовая атака'
  if (/(вилк|fork)/i.test(text)) return 'Вилка'
  if (/(связк|skewer|pin)/i.test(text)) return 'Связка'
  if (/(двойн.*удар|double attack)/i.test(text)) return 'Двойной удар'
  if (/(отвлеч|завлеч|decoy|deflection)/i.test(text)) return 'Тактический приём'
  if (/(защит|defen|спаст|отраз)/i.test(text)) return 'Защита'
  if (/(выигрыш|материал|ферз|ладь|фигур|exchange)/i.test(text)) {
    return 'Выигрыш материала'
  }

  return 'Тактика'
}

function getThemeIcon(theme) {
  if (theme === 'Матовая атака') return '♚'
  if (theme === 'Вилка') return '⑂'
  if (theme === 'Связка') return '♞'
  if (theme === 'Двойной удар') return '⚔'
  if (theme === 'Защита') return '♜'
  if (theme === 'Выигрыш материала') return '♕'
  return '✦'
}

function PuzzleBoard({
  game,
  orientation,
  selectedSquare,
  legalMoves,
  disabled,
  onSquareClick,
}) {
  if (!game) return null

  const originalBoard = game.board()
  const displayedBoard =
    orientation === 'b'
      ? originalBoard
          .slice()
          .reverse()
          .map((row) => row.slice().reverse())
      : originalBoard

  return (
    <div className="puzzle-board-frame">
      <div className="puzzle-board" aria-label="Шахматная доска задачи">
        {displayedBoard.map((row, rowIndex) =>
          row.map((piece, columnIndex) => {
            const square =
              orientation === 'b'
                ? `${boardFiles[7 - columnIndex]}${rowIndex + 1}`
                : `${boardFiles[columnIndex]}${8 - rowIndex}`

            const isLight = (rowIndex + columnIndex) % 2 === 0
            const isSelected = selectedSquare === square
            const isLegalTarget = legalMoves.includes(square)

            const squareClassName = [
              'puzzle-square',
              isLight ? 'is-light' : 'is-dark',
              isSelected ? 'is-selected' : '',
              isLegalTarget ? 'has-target' : '',
              isLegalTarget && piece ? 'is-capture-target' : '',
            ]
              .filter(Boolean)
              .join(' ')

            return (
              <button
                key={square}
                className={squareClassName}
                type="button"
                disabled={disabled}
                onClick={() => onSquareClick?.(square)}
                aria-label={`Клетка ${square}`}
              >
                {piece && (
                  <span
                    className={[
                      'puzzle-piece',
                      piece.color === 'w' ? 'is-white' : 'is-black',
                    ].join(' ')}
                    aria-hidden="true"
                  >
                    {pieceSymbols[piece.color][piece.type]}
                  </span>
                )}

                {columnIndex === 0 && (
                  <span className="puzzle-coordinate">
                    {orientation === 'b' ? rowIndex + 1 : 8 - rowIndex}
                  </span>
                )}

                {rowIndex === 7 && (
                  <span className="puzzle-coordinate is-file">
                    {
                      boardFiles[
                        orientation === 'b' ? 7 - columnIndex : columnIndex
                      ]
                    }
                  </span>
                )}

                {isLegalTarget && (
                  <span
                    className="puzzle-target-marker"
                    aria-hidden="true"
                  />
                )}
              </button>
            )
          }),
        )}
      </div>
    </div>
  )
}

export default function PuzzleCatalog({
  puzzles = [],
  solvedPuzzleIds = emptySolvedSet,
  selectedPuzzleId = '',
  onSelectPuzzle,
  puzzlesLoading = false,
  puzzleBusy = false,
  puzzleError = '',
  puzzleNotice = '',
  puzzleGame,
  puzzleSelectedSquare,
  puzzleLegalMoves = [],
  onSquareClick,
}) {
  const [search, setSearch] = useState('')
  const [difficultyFilter, setDifficultyFilter] = useState('all')
  const [progressFilter, setProgressFilter] = useState('all')
  const [themeFilter, setThemeFilter] = useState('all')

  const selectedPuzzle = puzzles.find(
    (puzzle) => puzzle.id === selectedPuzzleId,
  )

  const themeOptions = useMemo(() => {
    return [...new Set(puzzles.map(getPuzzleTheme))].sort((a, b) =>
      a.localeCompare(b, 'ru'),
    )
  }, [puzzles])

  const filteredPuzzles = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('ru-RU')

    return puzzles.filter((puzzle) => {
      const theme = getPuzzleTheme(puzzle)
      const isSolved = solvedPuzzleIds.has(puzzle.id)

      if (
        difficultyFilter !== 'all' &&
        getDifficultyBand(puzzle) !== difficultyFilter
      ) {
        return false
      }

      if (themeFilter !== 'all' && theme !== themeFilter) {
        return false
      }

      if (progressFilter === 'solved' && !isSolved) {
        return false
      }

      if (progressFilter === 'unsolved' && isSolved) {
        return false
      }

      if (query) {
        const searchableText = [
          puzzle.title,
          puzzle.explanation,
          theme,
        ]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase('ru-RU')

        if (!searchableText.includes(query)) return false
      }

      return true
    })
  }, [
    puzzles,
    solvedPuzzleIds,
    search,
    difficultyFilter,
    progressFilter,
    themeFilter,
  ])

  const solvedCount = puzzles.filter((puzzle) =>
    solvedPuzzleIds.has(puzzle.id),
  ).length

  const completionPercent =
    puzzles.length > 0
      ? Math.round((solvedCount / puzzles.length) * 100)
      : 0

  function chooseRandomPuzzle() {
    if (filteredPuzzles.length === 0) return

    const unsolvedPuzzles = filteredPuzzles.filter(
      (puzzle) => !solvedPuzzleIds.has(puzzle.id),
    )

    const pool =
      unsolvedPuzzles.length > 0 ? unsolvedPuzzles : filteredPuzzles

    const otherPuzzles = pool.filter(
      (puzzle) => puzzle.id !== selectedPuzzleId,
    )

    const availablePuzzles =
      otherPuzzles.length > 0 ? otherPuzzles : pool

    const randomPuzzle =
      availablePuzzles[
        Math.floor(Math.random() * availablePuzzles.length)
      ]

    onSelectPuzzle?.(randomPuzzle.id)
  }

  function resetFilters() {
    setSearch('')
    setDifficultyFilter('all')
    setProgressFilter('all')
    setThemeFilter('all')
  }

  const playerColor =
    selectedPuzzle?.fen?.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w'

  const playerColorLabel =
    playerColor === 'w' ? 'белыми' : 'чёрными'

  return (
    <div className="puzzle-catalog-page">
      <header className="puzzle-page-heading">
        <div>
          <span className="puzzle-eyebrow">ТРЕНИРОВКА · ШАХМАТЫ</span>
          <h2>Шахматные задачи</h2>
          <p>
            Тренируй тактику, выбирай уровень и решай задачи в своём темпе.
          </p>
        </div>

        <div className="puzzle-progress-card">
          <span className="puzzle-progress-count">
            {solvedCount} <span>/ {puzzles.length}</span>
          </span>
          <span className="puzzle-progress-caption">решено</span>
          <div
            className="puzzle-progress-track"
            role="progressbar"
            aria-label="Прогресс решения задач"
            aria-valuemin={0}
            aria-valuemax={puzzles.length || 1}
            aria-valuenow={solvedCount}
          >
            <span style={{ width: `${completionPercent}%` }} />
          </div>
        </div>
      </header>

      <section className="puzzle-hero">
        <div className="puzzle-hero-icon" aria-hidden="true">
          ♞
        </div>
        <div className="puzzle-hero-copy">
          <span className="puzzle-hero-label">ШАХМАТНЫЙ ТРЕНАЖЁР</span>
          <h3>Найди лучший ход</h3>
          <p>
            После входа в аккаунт решённые задачи и награды сохраняются.
            В сложных задачах можно открыть подсказку.
          </p>
        </div>
        <button
          className="puzzle-random-button"
          type="button"
          onClick={chooseRandomPuzzle}
          disabled={filteredPuzzles.length === 0 || puzzlesLoading}
        >
          ✦ Случайная задача
        </button>
      </section>

      {puzzleError && (
        <p className="puzzle-feedback is-error" role="alert">
          {puzzleError}
        </p>
      )}

      <section className="puzzle-catalog-panel">
        <div className="puzzle-catalog-panel-heading">
          <div>
            <span className="puzzle-eyebrow">КАТАЛОГ</span>
            <h3>Выбери задачу</h3>
          </div>
          <span className="puzzle-result-count">
            {puzzlesLoading
              ? 'Загружаем…'
              : `${filteredPuzzles.length} из ${puzzles.length}`}
          </span>
        </div>

        <div className="puzzle-toolbar">
          <label className="puzzle-search">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Поиск по названию или теме"
              aria-label="Поиск задач"
            />
          </label>

          <div className="puzzle-filter-group" aria-label="Сложность">
            {difficultyFilters.map((filter) => (
              <button
                key={filter.id}
                className={[
                  'puzzle-filter-button',
                  difficultyFilter === filter.id ? 'is-active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                type="button"
                aria-pressed={difficultyFilter === filter.id}
                onClick={() => setDifficultyFilter(filter.id)}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        {themeOptions.length > 0 && (
          <div className="puzzle-theme-filters">
            <span className="puzzle-filter-caption">ТЕМА</span>

            <div className="puzzle-filter-group">
              <button
                className={[
                  'puzzle-filter-button',
                  themeFilter === 'all' ? 'is-active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                type="button"
                aria-pressed={themeFilter === 'all'}
                onClick={() => setThemeFilter('all')}
              >
                Все темы
              </button>

              {themeOptions.map((theme) => (
                <button
                  key={theme}
                  className={[
                    'puzzle-filter-button',
                    themeFilter === theme ? 'is-active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  type="button"
                  aria-pressed={themeFilter === theme}
                  onClick={() => setThemeFilter(theme)}
                >
                  {theme}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="puzzle-progress-filters">
          {progressFilters.map((filter) => (
            <button
              key={filter.id}
              className={[
                'puzzle-progress-filter',
                progressFilter === filter.id ? 'is-active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              type="button"
              aria-pressed={progressFilter === filter.id}
              onClick={() => setProgressFilter(filter.id)}
            >
              {filter.label}
            </button>
          ))}
        </div>

        {puzzlesLoading ? (
          <div className="puzzle-empty-state">
            <span className="puzzle-loading-spinner" aria-hidden="true" />
            <strong>Загружаем задачи</strong>
            <p>Подготавливаем каталог и твой прогресс.</p>
          </div>
        ) : puzzles.length === 0 ? (
          <div className="puzzle-empty-state">
            <span aria-hidden="true">♟</span>
            <strong>Активных задач пока нет</strong>
            <p>Когда задачи будут добавлены, они появятся здесь.</p>
          </div>
        ) : filteredPuzzles.length === 0 ? (
          <div className="puzzle-empty-state">
            <span aria-hidden="true">⌕</span>
            <strong>По этим фильтрам задач не найдено</strong>
            <p>Попробуй изменить запрос или выбрать другие фильтры.</p>
            <button
              className="puzzle-filter-button"
              type="button"
              onClick={resetFilters}
            >
              Сбросить фильтры
            </button>
          </div>
        ) : (
          <div className="puzzle-card-grid">
            {filteredPuzzles.map((puzzle) => {
              const theme = getPuzzleTheme(puzzle)
              const isSolved = solvedPuzzleIds.has(puzzle.id)
              const isSelected = puzzle.id === selectedPuzzleId
              const reward = Number(puzzle.reward_coins)

              return (
                <button
                  key={puzzle.id}
                  className={[
                    'puzzle-card',
                    isSelected ? 'is-selected' : '',
                    isSolved ? 'is-solved' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectPuzzle?.(puzzle.id)}
                >
                  <span className="puzzle-card-icon" aria-hidden="true">
                    {getThemeIcon(theme)}
                  </span>

                  <span className="puzzle-card-content">
                    <span className="puzzle-card-meta">
                      <span className="puzzle-theme-tag">{theme}</span>
                      {isSolved && (
                        <span className="puzzle-solved-tag">Решено</span>
                      )}
                    </span>

                    <strong className="puzzle-card-title">
                      {puzzle.title || 'Шахматная задача'}
                    </strong>

                    <span className="puzzle-card-details">
                      {getDifficultyLabel(puzzle)} · сложность{' '}
                      {getDifficulty(puzzle)}/5
                    </span>
                  </span>

                  <span className="puzzle-card-reward">
                    {Number.isFinite(reward) ? `✦ ${reward}` : '✦'}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {selectedPuzzle && (
        <section className="puzzle-solver-panel">
          <div className="puzzle-solver-heading">
            <div>
              <span className="puzzle-eyebrow">
                {getPuzzleTheme(selectedPuzzle)} · {getDifficultyLabel(selectedPuzzle)}
              </span>
              <h3>{selectedPuzzle.title || 'Шахматная задача'}</h3>
              <p>
                Найди лучший ход за {playerColorLabel}. Сначала нажми на свою
                фигуру, затем — на клетку хода.
              </p>
            </div>

            {solvedPuzzleIds.has(selectedPuzzle.id) && (
              <span className="puzzle-solved-badge">✓ Решено</span>
            )}
          </div>

          <div className="puzzle-solver-layout">
            <div className="puzzle-solver-info">
              <div className="puzzle-solver-stats">
                <span>
                  Сложность <strong>{getDifficulty(selectedPuzzle)}/5</strong>
                </span>
                <span>
                  Награда{' '}
                  <strong>
                    {Number.isFinite(Number(selectedPuzzle.reward_coins))
                      ? `✦ ${Number(selectedPuzzle.reward_coins)}`
                      : '✦'}
                  </strong>
                </span>
              </div>

              <PuzzleHint
                key={selectedPuzzle.id}
                puzzle={selectedPuzzle}
                solved={solvedPuzzleIds.has(selectedPuzzle.id)}
              />

              {puzzleNotice && (
                <p
                  className={[
                    'puzzle-feedback',
                    puzzleNotice.startsWith('Верно!') ? 'is-success' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  role="status"
                >
                  {puzzleNotice}
                </p>
              )}
            </div>

            <div className="puzzle-board-column">
              <PuzzleBoard
                game={puzzleGame}
                orientation={playerColor}
                selectedSquare={puzzleSelectedSquare}
                legalMoves={puzzleLegalMoves}
                disabled={puzzleBusy}
                onSquareClick={onSquareClick}
              />

              <p className="puzzle-board-caption">
                {puzzleBusy
                  ? 'Проверяем твой ход…'
                  : `Твой ход · ${playerColorLabel}`}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}