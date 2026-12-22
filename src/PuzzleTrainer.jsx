import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess } from 'chess.js';
import {
  LOCAL_PUZZLES,
  PUZZLE_TYPE_FILTERS,
  getPuzzleRule,
  getPuzzleTypeLabel,
} from './puzzles';
import './PuzzleTrainer.css';

const LOCAL_PROGRESS_KEY = 'chess-online-local-puzzle-progress';

const PIECES = {
  w: {
    k: '♔',
    q: '♕',
    r: '♖',
    b: '♗',
    n: '♘',
    p: '♙',
  },
  b: {
    k: '♚',
    q: '♛',
    r: '♜',
    b: '♝',
    n: '♞',
    p: '♟',
  },
};

const PIECE_NAMES = {
  k: 'король',
  q: 'ферзь',
  r: 'ладья',
  b: 'слон',
  n: 'конь',
  p: 'пешка',
};

function toIdSet(value) {
  const items =
    value instanceof Set
      ? [...value]
      : Array.isArray(value)
        ? value
        : [];

  return new Set(
    items
      .map((item) => {
        if (item && typeof item === 'object') {
          return item.puzzle_id ?? item.id;
        }

        return item;
      })
      .filter((id) => id !== undefined && id !== null)
      .map(String),
  );
}

function readLocalProgress() {
  if (typeof window === 'undefined') {
    return new Set();
  }

  try {
    const saved = JSON.parse(
      window.localStorage.getItem(LOCAL_PROGRESS_KEY) || '[]',
    );

    return new Set(
      Array.isArray(saved) ? saved.map(String) : [],
    );
  } catch {
    return new Set();
  }
}

function saveLocalProgress(ids) {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(
      LOCAL_PROGRESS_KEY,
      JSON.stringify([...ids]),
    );
  } catch {
    // Если браузер запрещает localStorage, тренажёр продолжит работать в текущей сессии.
  }
}

function moveToUci(move) {
  return `${move.from}${move.to}${move.promotion ?? ''}`.toLowerCase();
}

function parseUci(uci) {
  const match = String(uci).toLowerCase().match(
    /^([a-h][1-8])([a-h][1-8])([qrbn])?$/,
  );

  if (!match) return null;

  return {
    from: match[1],
    to: match[2],
    ...(match[3] ? { promotion: match[3] } : {}),
  };
}

function resultWasRejected(result) {
  if (result === false || result?.ok === false || result?.error) {
    return true;
  }

  const payload = result?.data ?? result;

  if (payload === false) return true;
  if (payload === true) return false;

  return !(
    payload?.ok === true ||
    payload?.success === true ||
    payload?.correct === true ||
    payload?.is_correct === true
  );
}

function filterPuzzles(puzzles, filters, solvedIds) {
  return puzzles.filter((puzzle) => {
    const rule = getPuzzleRule(puzzle);
    const id = String(puzzle.id);

    if (filters.type !== 'all' && rule.category !== filters.type) {
      return false;
    }

    if (
      filters.difficulty !== 'all' &&
      String(puzzle.difficulty ?? '') !== filters.difficulty
    ) {
      return false;
    }

    if (filters.progress === 'solved' && !solvedIds.has(id)) {
      return false;
    }

    if (filters.progress === 'unsolved' && solvedIds.has(id)) {
      return false;
    }

    return true;
  });
}

function buildBoardSquares(board, whiteAtBottom) {
  if (!board) return [];

  const files = 'abcdefgh';
  const squares = [];

  for (let visualRow = 0; visualRow < 8; visualRow += 1) {
    const boardRow = whiteAtBottom ? visualRow : 7 - visualRow;

    for (let visualColumn = 0; visualColumn < 8; visualColumn += 1) {
      const boardColumn = whiteAtBottom
        ? visualColumn
        : 7 - visualColumn;

      const rank = 8 - boardRow;
      const file = files[boardColumn];
      const square = `${file}${rank}`;
      const piece = board[boardRow][boardColumn];

      squares.push({
        square,
        piece,
        isDark: (boardColumn + rank) % 2 === 1,
        showRank: visualColumn === 0,
        showFile: visualRow === 7,
        rankLabel: rank,
        fileLabel: file,
      });
    }
  }

  return squares;
}

const TRAINER_LOCAL_PUZZLES = LOCAL_PUZZLES.map((puzzle) => ({
  ...puzzle,
  source: 'local',
  localOnly: true,
}));

export default function PuzzleTrainer({
  puzzles: serverPuzzles = [],
  solvedPuzzleIds = [],
  selectedPuzzleId = null,
  loading = false,
  busy = false,
  error = '',
  notice = '',
  onSelectPuzzle,
  onSubmitSolution,
  onMoveAudio,
  onPuzzleSolved,
  onBack,
}) {
  const [filters, setFilters] = useState({
    type: 'all',
    difficulty: 'all',
    progress: 'all',
  });
  const [expandedSections, setExpandedSections] = useState({
    type: true,
    difficulty: false,
    progress: false,
    tasks: false,
  });

  const [activeId, setActiveId] = useState(() => {
    const selectedId =
      selectedPuzzleId === null || selectedPuzzleId === undefined
        ? null
        : String(selectedPuzzleId);
    const selectedExists =
      selectedId !== null &&
      [...LOCAL_PUZZLES, ...serverPuzzles].some(
        (puzzle) => String(puzzle?.id) === selectedId,
      );

    return selectedExists
      ? selectedId
      : String(LOCAL_PUZZLES[0]?.id ?? serverPuzzles[0]?.id ?? '');
  });
  const [puzzleResetKey, setPuzzleResetKey] = useState(0);
  const [readyPuzzleId, setReadyPuzzleId] = useState(null);

  const [localSolvedIds, setLocalSolvedIds] = useState(readLocalProgress);
  const [sessionSolvedIds, setSessionSolvedIds] = useState(new Set());

  const [solverColor, setSolverColor] = useState('w');
  const [board, setBoard] = useState(null);
  const [lineIndex, setLineIndex] = useState(0);
  const [playedMoves, setPlayedMoves] = useState([]);
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [legalMoves, setLegalMoves] = useState([]);
  const [lastMove, setLastMove] = useState(null);
  const [hintStep, setHintStep] = useState(0);
  const [message, setMessage] = useState('');
  const [completed, setCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [autoReplyPending, setAutoReplyPending] = useState(false);
  const [verificationFailed, setVerificationFailed] = useState(false);

  const gameRef = useRef(null);
  const autoReplyTimerRef = useRef(null);
  const advanceTimerRef = useRef(null);

  function toggleSection(section) {
    setExpandedSections((previous) => ({
      ...previous,
      [section]: !previous[section],
    }));
  }

  const allPuzzles = useMemo(() => {
    const byId = new Map();

    for (const puzzle of TRAINER_LOCAL_PUZZLES) {
      if (puzzle?.id !== undefined && puzzle?.id !== null) {
        byId.set(String(puzzle.id), puzzle);
      }
    }

    for (const puzzle of serverPuzzles) {
      if (puzzle?.id !== undefined && puzzle?.id !== null) {
        byId.set(String(puzzle.id), puzzle);
      }
    }

    return [...byId.values()];
  }, [serverPuzzles]);

  const serverSolvedSet = useMemo(
    () => toIdSet(solvedPuzzleIds),
    [solvedPuzzleIds],
  );

  const solvedIds = useMemo(
    () =>
      new Set([
        ...serverSolvedSet,
        ...localSolvedIds,
        ...sessionSolvedIds,
      ]),
    [serverSolvedSet, localSolvedIds, sessionSolvedIds],
  );

  const visiblePuzzles = useMemo(
    () => filterPuzzles(allPuzzles, filters, solvedIds),
    [allPuzzles, filters, solvedIds],
  );

  const activePuzzle = useMemo(() => {
    const visibleSelected = visiblePuzzles.find(
      (puzzle) => String(puzzle.id) === String(activeId),
    );

    if (visibleSelected) return visibleSelected;

    if (completed && activeId !== null) {
      return (
        allPuzzles.find(
          (puzzle) => String(puzzle.id) === String(activeId),
        ) ?? null
      );
    }

    return visiblePuzzles[0] ?? null;
  }, [visiblePuzzles, allPuzzles, activeId, completed]);

  const activeRule = activePuzzle ? getPuzzleRule(activePuzzle) : null;
  const solutionLine = activeRule?.solutionUci ?? [];

  const difficultyOptions = useMemo(() => {
    return [
      ...new Set(
        allPuzzles
          .filter(
            (puzzle) =>
              puzzle.difficulty !== undefined &&
              puzzle.difficulty !== null &&
              puzzle.difficulty !== '',
          )
          .map((puzzle) => String(puzzle.difficulty)),
      ),
    ].sort((a, b) => Number(a) - Number(b));
  }, [allPuzzles]);

  const boardSquares = useMemo(
    () => buildBoardSquares(board, solverColor === 'w'),
    [board, solverColor],
  );

  const isActiveSolved =
    activePuzzle && solvedIds.has(String(activePuzzle.id));

  const canMove =
    Boolean(activePuzzle) &&
    readyPuzzleId === String(activePuzzle?.id) &&
    Boolean(gameRef.current) &&
    solutionLine.length > 0 &&
    lineIndex < solutionLine.length &&
    !completed &&
    !submitting &&
    !busy &&
    !autoReplyPending;

  function pickPuzzle(puzzle) {
    if (!puzzle || submitting || busy) return;

    clearTimeout(autoReplyTimerRef.current);
    clearTimeout(advanceTimerRef.current);

    setAutoReplyPending(false);
    setCompleted(false);
    setActiveId(String(puzzle.id));
    setReadyPuzzleId(null);
    setPuzzleResetKey((previous) => previous + 1);
    onSelectPuzzle?.(puzzle.id);
  }

  function changeFilter(key, value) {
    if (submitting || busy) return;

    const nextFilters = {
      ...filters,
      [key]: value,
    };

    setFilters(nextFilters);
    setCompleted(false);

    const nextPuzzles = filterPuzzles(
      allPuzzles,
      nextFilters,
      solvedIds,
    );

    if (nextPuzzles.length > 0) {
      pickPuzzle(nextPuzzles[0]);
    } else {
      clearTimeout(autoReplyTimerRef.current);
      clearTimeout(advanceTimerRef.current);

      setActiveId(null);
      onSelectPuzzle?.(null);
    }
  }

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    if (selectedPuzzleId === null || selectedPuzzleId === undefined) {
      return;
    }

    const selectedId = String(selectedPuzzleId);
    if (allPuzzles.some((puzzle) => String(puzzle.id) === selectedId)) {
      setActiveId(selectedId);
    }
  }, [selectedPuzzleId, allPuzzles]);

  useEffect(() => {
    clearTimeout(autoReplyTimerRef.current);
    clearTimeout(advanceTimerRef.current);

    setSelectedSquare(null);
    setLegalMoves([]);
    setLastMove(null);
    setPlayedMoves([]);
    setLineIndex(0);
    setHintStep(0);
    setCompleted(false);
    setAutoReplyPending(false);
    setVerificationFailed(false);
    setMessage('');
    setReadyPuzzleId(null);

    if (!activePuzzle) {
      gameRef.current = null;
      setBoard(null);
      return;
    }

    try {
      if (!activePuzzle.fen) {
        throw new Error('Для задачи не указана шахматная позиция.');
      }

      const game = new Chess(activePuzzle.fen);
      gameRef.current = game;
      setBoard(game.board());
      setSolverColor(game.turn());
      setReadyPuzzleId(String(activePuzzle.id));

      if (solutionLine.length === 0) {
        setMessage(
          'Для этой задачи ещё не добавлена комбинация решения.',
        );
      }
    } catch (loadError) {
      gameRef.current = null;
      setBoard(null);
      setReadyPuzzleId(null);
      setMessage(loadError.message || 'Не удалось открыть позицию.');
    }
  }, [activePuzzle, solutionLine.length, puzzleResetKey]);

  useEffect(() => {
    return () => {
      clearTimeout(autoReplyTimerRef.current);
      clearTimeout(advanceTimerRef.current);
    };
  }, []);

  async function completePuzzle(puzzle, rule, moves) {
    if (submitting || !puzzle || !rule) return;

    setSubmitting(true);
    setVerificationFailed(false);

    try {
      let result = { ok: true };

      if (!rule.localOnly) {
        if (typeof onSubmitSolution !== 'function') {
          throw new Error(
            'Не подключена отправка решения на сервер.',
          );
        }

        result = await onSubmitSolution(puzzle.id, moves);

        if (resultWasRejected(result)) {
          throw new Error(
            result?.message ||
              result?.data?.message ||
              'Сервер не подтвердил решение задачи.',
          );
        }
      } else {
        setLocalSolvedIds((previous) => {
          const next = new Set(previous);
          next.add(String(puzzle.id));
          saveLocalProgress(next);
          return next;
        });
      }

      setSessionSolvedIds((previous) => {
        const next = new Set(previous);
        next.add(String(puzzle.id));
        return next;
      });

      setCompleted(true);
      setMessage('Верно! Готовлю следующую задачу.');
      await onPuzzleSolved?.(puzzle, result);

      const completedIds = new Set([
        ...solvedIds,
        String(puzzle.id),
      ]);

      const currentIndex = visiblePuzzles.findIndex(
        (item) => String(item.id) === String(puzzle.id),
      );

      const nextPuzzle = visiblePuzzles
        .slice(Math.max(0, currentIndex + 1))
        .find((item) => !completedIds.has(String(item.id)));

      if (nextPuzzle) {
        advanceTimerRef.current = setTimeout(() => {
          pickPuzzle(nextPuzzle);
        }, 900);
      } else {
        setMessage(
          'Верно! В этой подборке больше нет нерешённых задач.',
        );
      }
    } catch (submitError) {
      setVerificationFailed(true);
      setCompleted(false);
      setMessage(
        submitError?.message || 'Не удалось проверить решение.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  function playOpponentReply(puzzle, rule, uci, movesBeforeReply, ply) {
    setAutoReplyPending(true);
    setMessage('Соперник автоматически отвечает…');

    autoReplyTimerRef.current = setTimeout(async () => {
      const game = gameRef.current;
      const move = parseUci(uci);

      if (!game || !move) {
        setAutoReplyPending(false);
        setMessage('Не удалось воспроизвести ответ соперника.');
        return;
      }

      let played;

      try {
        played = game.move(move);
      } catch {
        played = null;
      }

      if (!played) {
        setAutoReplyPending(false);
        setMessage('Ответный ход задачи некорректен.');
        return;
      }

      const movesAfterReply = [...movesBeforeReply, uci];

      setPlayedMoves(movesAfterReply);
      setLineIndex(ply + 1);
      setLastMove({ from: played.from, to: played.to });
      setSelectedSquare(null);
      setLegalMoves([]);
      setBoard(game.board());
      setAutoReplyPending(false);
      onMoveAudio?.(played, {
        inCheck: game.isCheck(),
        isCheckmate: game.isCheckmate(),
        isDraw: game.isDraw(),
      });

      if (ply + 1 >= rule.solutionUci.length) {
        await completePuzzle(puzzle, rule, movesAfterReply);
      } else {
        setMessage(`Соперник ответил ${played.san}. Твой ход.`);
      }
    }, 450);
  }

  async function playPlayerMove(candidate) {
    const game = gameRef.current;
    if (!game || !activePuzzle || !activeRule) return;

    const uci = moveToUci(candidate);
    const expected = String(solutionLine[lineIndex] ?? '').toLowerCase();

    if (!expected || uci !== expected) {
      setMessage(
        'Этот ход не подходит. Выбери одно из подсвеченных полей.',
      );
      return;
    }

    setSelectedSquare(null);
    setLegalMoves([]);

    let played;

    try {
      played = game.move({
        from: candidate.from,
        to: candidate.to,
        ...(candidate.promotion
          ? { promotion: candidate.promotion }
          : {}),
      });
    } catch {
      played = null;
    }

    if (!played) {
      setMessage('Не удалось выполнить ход на доске.');
      return;
    }

    const movesAfterPlayer = [...playedMoves, uci];
    const nextPly = lineIndex + 1;

    setPlayedMoves(movesAfterPlayer);
    setLineIndex(nextPly);
    setLastMove({ from: played.from, to: played.to });
    setBoard(game.board());
    onMoveAudio?.(played, {
      inCheck: game.isCheck(),
      isCheckmate: game.isCheckmate(),
      isDraw: game.isDraw(),
    });

    if (nextPly >= solutionLine.length) {
      await completePuzzle(activePuzzle, activeRule, movesAfterPlayer);
      return;
    }

    if (game.turn() !== solverColor) {
      playOpponentReply(
        activePuzzle,
        activeRule,
        solutionLine[nextPly],
        movesAfterPlayer,
        nextPly,
      );
    } else {
      setMessage('Хорошо. Продолжай комбинацию.');
    }
  }

  function handleSquareClick(square) {
    if (!canMove || !gameRef.current) return;

    const game = gameRef.current;

    if (game.turn() !== solverColor) return;

    const piece = game.get(square);

    if (selectedSquare) {
      if (selectedSquare === square) {
        setSelectedSquare(null);
        setLegalMoves([]);
        setMessage('Выбор отменён. Выбери фигуру для хода.');
        return;
      }

      const movesToSquare = legalMoves.filter(
        (move) => move.to === square,
      );

      if (movesToSquare.length > 0) {
        const expected = String(
          solutionLine[lineIndex] ?? '',
        ).toLowerCase();

        const candidate =
          movesToSquare.find((move) => moveToUci(move) === expected) ??
          movesToSquare[0];

        void playPlayerMove(candidate);
        return;
      }
    }

    if (piece && piece.color === solverColor) {
      setSelectedSquare(square);
      setLegalMoves(
        game.moves({
          square,
          verbose: true,
        }),
      );
      setMessage('Выбери поле для хода.');
      return;
    }

    if (selectedSquare) {
      setMessage(
        'Это поле недоступно для выбранной фигуры. Выбери подсвеченное поле.',
      );
      return;
    }

    setMessage('Выбери свою фигуру.');
  }

  const typeCounts = Object.fromEntries(
    PUZZLE_TYPE_FILTERS.map(({ id }) => [
      id,
      allPuzzles.filter(
        (puzzle) => getPuzzleRule(puzzle).category === id,
      ).length,
    ]),
  );

  const solvedCount = allPuzzles.filter((puzzle) =>
    solvedIds.has(String(puzzle.id)),
  ).length;

  const currentIndex = activePuzzle
    ? visiblePuzzles.findIndex(
        (puzzle) => String(puzzle.id) === String(activePuzzle.id),
      )
    : -1;

  const statusText =
    message ||
    notice ||
    (activePuzzle && readyPuzzleId !== String(activePuzzle.id)
      ? 'Загружаю позицию…'
      : 'Твоя очередь найти лучший ход.')

  return createPortal(
    <section className="puzzle-trainer puzzle-trainer--fullscreen">
      <div className="puzzle-trainer__content">
        <header className="puzzle-trainer__header">
        <div>
          <div className="puzzle-trainer__eyebrow">
            ШАХМАТНЫЙ ТРЕНАЖЁР
          </div>
          <h1>Решай задачи</h1>
          <p>
            Найди комбинацию на доске и продолжай сразу со следующей
            задачей.
          </p>
        </div>

          <div className="puzzle-trainer__header-actions">
            <button
            type="button"
            className="puzzle-trainer__back"
            onClick={onBack}
            >
              ← Назад
            </button>
            <div className="puzzle-trainer__total">
              <strong>{allPuzzles.length}</strong>
              <span>задач загружено</span>
            </div>
          </div>
        </header>

      {error && (
        <div
          className="puzzle-trainer__banner puzzle-trainer__banner--error"
          role="alert"
        >
          {error}
        </div>
      )}

      <div className="puzzle-trainer__layout">
        <aside className="puzzle-panel puzzle-trainer__sidebar">
          <section className="puzzle-filter-section">
            <button
              type="button"
              className="puzzle-filter-section__toggle"
              aria-expanded={expandedSections.type}
              aria-controls="puzzle-filter-type"
              onClick={() => toggleSection('type')}
            >
              <span>Подборки</span>
              <span className="puzzle-filter-section__chevron" aria-hidden="true">
                ⌄
              </span>
            </button>

            <div
              id="puzzle-filter-type"
              className="puzzle-filter-section__content"
              hidden={!expandedSections.type}
            >
              <button
                type="button"
                disabled={submitting || busy}
                className={`puzzle-filter-row ${
                  filters.type === 'all' ? 'is-active' : ''
                }`}
                onClick={() => changeFilter('type', 'all')}
              >
                <span>Все задачи</span>
                <strong>{allPuzzles.length}</strong>
              </button>

              {PUZZLE_TYPE_FILTERS.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`puzzle-filter-row ${
                    filters.type === item.id ? 'is-active' : ''
                  }`}
                  disabled={
                    submitting ||
                    busy ||
                    (typeCounts[item.id] === 0 &&
                      filters.type !== item.id)
                  }
                  onClick={() => changeFilter('type', item.id)}
                >
                  <span>{item.label}</span>
                  <strong>{typeCounts[item.id] ?? 0}</strong>
                </button>
              ))}
            </div>
          </section>

          <section className="puzzle-filter-section">
            <button
              type="button"
              className="puzzle-filter-section__toggle"
              aria-expanded={expandedSections.difficulty}
              aria-controls="puzzle-filter-difficulty"
              onClick={() => toggleSection('difficulty')}
            >
              <span>Сложность</span>
              <span className="puzzle-filter-section__chevron" aria-hidden="true">
                ⌄
              </span>
            </button>

            <div
              id="puzzle-filter-difficulty"
              className="puzzle-filter-section__content"
              hidden={!expandedSections.difficulty}
            >
              <button
                type="button"
                disabled={submitting || busy}
                className={`puzzle-filter-row ${
                  filters.difficulty === 'all' ? 'is-active' : ''
                }`}
                onClick={() => changeFilter('difficulty', 'all')}
              >
                <span>Любая сложность</span>
                <strong>{allPuzzles.length}</strong>
              </button>

              {difficultyOptions.map((level) => {
                const count = allPuzzles.filter(
                  (puzzle) => String(puzzle.difficulty) === level,
                ).length;

                return (
                  <button
                    type="button"
                    key={level}
                    disabled={submitting || busy}
                    className={`puzzle-filter-row ${
                      filters.difficulty === level ? 'is-active' : ''
                    }`}
                    onClick={() => changeFilter('difficulty', level)}
                  >
                    <span>Уровень {level}</span>
                    <strong>{count}</strong>
                  </button>
                );
              })}

              {difficultyOptions.length === 0 && (
                <div className="puzzle-trainer__muted">
                  Нет задач с указанной сложностью.
                </div>
              )}
            </div>
          </section>

          <section className="puzzle-filter-section">
            <button
              type="button"
              className="puzzle-filter-section__toggle"
              aria-expanded={expandedSections.progress}
              aria-controls="puzzle-filter-progress"
              onClick={() => toggleSection('progress')}
            >
              <span>Прогресс</span>
              <span className="puzzle-filter-section__chevron" aria-hidden="true">
                ⌄
              </span>
            </button>

            <div
              id="puzzle-filter-progress"
              className="puzzle-filter-section__content"
              hidden={!expandedSections.progress}
            >
              <button
                type="button"
                disabled={submitting || busy}
                className={`puzzle-filter-row ${
                  filters.progress === 'all' ? 'is-active' : ''
                }`}
                onClick={() => changeFilter('progress', 'all')}
              >
                <span>Все</span>
                <strong>{allPuzzles.length}</strong>
              </button>

              <button
                type="button"
                disabled={submitting || busy}
                className={`puzzle-filter-row ${
                  filters.progress === 'unsolved' ? 'is-active' : ''
                }`}
                onClick={() => changeFilter('progress', 'unsolved')}
              >
                <span>Не решены</span>
                <strong>{allPuzzles.length - solvedCount}</strong>
              </button>

              <button
                type="button"
                disabled={submitting || busy}
                className={`puzzle-filter-row ${
                  filters.progress === 'solved' ? 'is-active' : ''
                }`}
                onClick={() => changeFilter('progress', 'solved')}
              >
                <span>Решены</span>
                <strong>{solvedCount}</strong>
              </button>
            </div>
          </section>

          <section className="puzzle-filter-section puzzle-task-list">
            <button
              type="button"
              className="puzzle-filter-section__toggle"
              aria-expanded={expandedSections.tasks}
              aria-controls="puzzle-filter-tasks"
              onClick={() => toggleSection('tasks')}
            >
              <span>Задачи в подборке</span>
              <span className="puzzle-filter-section__chevron" aria-hidden="true">
                ⌄
              </span>
            </button>

            <div
              id="puzzle-filter-tasks"
              className="puzzle-filter-section__content"
              hidden={!expandedSections.tasks}
            >
              {visiblePuzzles.length === 0 ? (
                <div className="puzzle-trainer__empty-small">
                  В этой подборке пока нет загруженных задач.
                </div>
              ) : (
                visiblePuzzles.map((puzzle) => {
                  const id = String(puzzle.id);
                  const isSolved = solvedIds.has(id);
                  const isSelected =
                    activePuzzle &&
                    String(activePuzzle.id) === id;

                  return (
                    <button
                      type="button"
                      key={id}
                      disabled={submitting || busy}
                      className={`puzzle-task-row ${
                        isSelected ? 'is-active' : ''
                      }`}
                      onClick={() => pickPuzzle(puzzle)}
                    >
                      <span className="puzzle-task-row__title">
                        {puzzle.title || 'Шахматная задача'}
                      </span>
                      <span className="puzzle-task-row__meta">
                        <span className="puzzle-task-row__meta-label">
                          {getPuzzleTypeLabel(
                            getPuzzleRule(puzzle).category,
                          )}
                          {puzzle.rating ? ` · ${puzzle.rating}` : ''}
                        </span>
                        {isSolved && (
                          <span className="puzzle-task-row__solved">
                            Решена
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </aside>

        <main className="puzzle-panel puzzle-trainer__board-panel">
          {loading && allPuzzles.length === 0 ? (
            <div className="puzzle-trainer__empty">
              <span className="puzzle-trainer__spinner" />
              <strong>Загружаю задачи…</strong>
            </div>
          ) : !activePuzzle ? (
            <div className="puzzle-trainer__empty">
              <strong>В этой подборке пока нет задач</strong>
              <span>
                Когда задачи будут добавлены, они появятся здесь.
              </span>
            </div>
          ) : (
            <>
              <div className="puzzle-board-heading">
                <div>
                  <div className="puzzle-trainer__eyebrow">
                    {getPuzzleTypeLabel(activeRule?.category)}
                  </div>
                  <h2>{activePuzzle.title || 'Шахматная задача'}</h2>
                </div>

                <span className="puzzle-board-counter">
                  {currentIndex >= 0
                    ? `${currentIndex + 1} / ${visiblePuzzles.length}`
                    : 'Задача'}
                </span>
              </div>

              <div className="puzzle-board-frame">
                <div className="puzzle-board-grid" role="grid">
                  {boardSquares.map((item) => {
                    const isLegalTarget = legalMoves.some(
                      (move) => move.to === item.square,
                    );

                    const isLastMove =
                      lastMove &&
                      (lastMove.from === item.square ||
                        lastMove.to === item.square);

                    const squareClasses = [
                      'puzzle-square',
                      item.isDark
                        ? 'puzzle-square--dark'
                        : 'puzzle-square--light',
                      selectedSquare === item.square
                        ? 'puzzle-square--selected'
                        : '',
                      isLastMove ? 'puzzle-square--last-move' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');

                    return (
                      <button
                        type="button"
                        role="gridcell"
                        key={item.square}
                        aria-label={`${item.square}${
                          item.piece
                            ? `, ${
                                PIECE_NAMES[item.piece.type] ??
                                'фигура'
                              }`
                            : ''
                        }`}
                        className={squareClasses}
                        disabled={!canMove}
                        onClick={() => handleSquareClick(item.square)}
                      >
                        {item.showRank && (
                          <span className="puzzle-square__coordinate puzzle-square__rank">
                            {item.rankLabel}
                          </span>
                        )}

                        {item.showFile && (
                          <span className="puzzle-square__coordinate puzzle-square__file">
                            {item.fileLabel}
                          </span>
                        )}

                        {item.piece && (
                          <span
                            className={`puzzle-piece puzzle-piece--${item.piece.color}`}
                          >
                            {PIECES[item.piece.color]?.[item.piece.type]}
                          </span>
                        )}

                        {isLegalTarget && (
                          <span
                            className={`puzzle-square__move-marker ${
                              item.piece
                                ? 'puzzle-square__move-marker--capture'
                                : ''
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className={`puzzle-board-status ${
                  completed ? 'puzzle-board-status--success' : ''
                }`}
                role="status"
              >
                {statusText}
              </div>

              {verificationFailed && (
                <button
                  type="button"
                  className="puzzle-secondary-button puzzle-retry-button"
                  onClick={() =>
                    void completePuzzle(
                      activePuzzle,
                      activeRule,
                      playedMoves,
                    )
                  }
                  disabled={submitting || busy}
                >
                  Повторить проверку
                </button>
              )}
            </>
          )}
        </main>

        <aside className="puzzle-panel puzzle-trainer__details">
          {activePuzzle ? (
            <>
              <section className="puzzle-info-card">
                <div className="puzzle-trainer__eyebrow">УСЛОВИЕ</div>
                <p>
                  {activePuzzle.explanation ||
                    'Найди лучший ход и доведи комбинацию до конца.'}
                </p>
              </section>

              <section className="puzzle-info-card">
                <div className="puzzle-trainer__eyebrow">
                  ИНФОРМАЦИЯ
                </div>

                <div className="puzzle-detail-row">
                  <span>Тип</span>
                  <strong>
                    {getPuzzleTypeLabel(activeRule?.category)}
                  </strong>
                </div>

                <div className="puzzle-detail-row">
                  <span>Сложность</span>
                  <strong>
                    {activePuzzle.difficulty === undefined ||
                    activePuzzle.difficulty === null
                      ? 'Не указана'
                      : `Уровень ${activePuzzle.difficulty}`}
                  </strong>
                </div>

                <div className="puzzle-detail-row">
                  <span>Статус</span>
                  <strong>
                    {completed || isActiveSolved
                      ? 'Решена'
                      : 'Не решена'}
                  </strong>
                </div>

                {Number(activePuzzle.reward_coins) > 0 && (
                  <div className="puzzle-detail-row">
                    <span>Награда</span>
                    <strong>
                      +{activePuzzle.reward_coins} монет
                    </strong>
                  </div>
                )}
              </section>

              <section className="puzzle-hint-card">
                <div className="puzzle-trainer__eyebrow">
                  ПОДСКАЗКА
                </div>

                {activeRule?.hints?.length ? (
                  <>
                    {hintStep > 0 && (
                      <p className="puzzle-hint-text">
                        {activeRule.hints[hintStep - 1]}
                      </p>
                    )}

                    <button
                      type="button"
                      className="puzzle-primary-button"
                      disabled={hintStep >= activeRule.hints.length}
                      onClick={() =>
                        setHintStep((step) =>
                          Math.min(
                            step + 1,
                            activeRule.hints.length,
                          ),
                        )
                      }
                    >
                      {hintStep >= activeRule.hints.length
                        ? 'Подсказки закончились'
                        : hintStep === 0
                          ? 'Показать подсказку'
                          : `Следующая подсказка (${hintStep}/${activeRule.hints.length})`}
                    </button>
                  </>
                ) : (
                  <p className="puzzle-trainer__muted">
                    Для этой задачи подсказки ещё не добавлены.
                  </p>
                )}
              </section>
            </>
          ) : (
            <div className="puzzle-trainer__empty-details">
              Выбери подборку с задачами.
            </div>
          )}
        </aside>
      </div>
        <p className="puzzle-trainer__source">
        Локальная подборка:{' '}
        <a
          href="https://database.lichess.org/"
          target="_blank"
          rel="noreferrer"
        >
          Lichess Puzzle Database (CC0)
        </a>
        . Решение локальных задач не начисляет монеты.
        </p>
      </div>
    </section>,
    document.body,
  );
}
