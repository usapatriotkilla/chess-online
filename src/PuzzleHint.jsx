import { useState } from 'react'

function getFirstHint(puzzle) {
  const text = `${puzzle?.title || ''} ${puzzle?.theme || ''}`
    .toLocaleLowerCase('ru-RU')

  if (/(мат|mate|checkmate)/i.test(text)) {
    return 'Начни с шахов: проверь, есть ли ход с форсированным матом или сильной угрозой королю.'
  }

  if (/(вилк|fork)/i.test(text)) {
    return 'Посмотри, может ли одна фигура одновременно атаковать две важные цели.'
  }

  if (/(связк|skewer|pin)/i.test(text)) {
    return 'Проверь, не связана ли фигура соперника с королём или более ценной фигурой.'
  }

  if (/(защит|defen)/i.test(text)) {
    return 'Ищи не только защитный ход: иногда помогает шах, размен или контрудар.'
  }

  return 'Сначала проверь все шахи и взятия. Ищи ход, который заставит соперника отвечать.'
}

export default function PuzzleHint({ puzzle, solved = false }) {
  const [hintLevel, setHintLevel] = useState(0)

  const difficulty = Number(puzzle?.difficulty) || 1
  const isHard = difficulty >= 4
  const explanation = String(puzzle?.explanation || '').trim()

  if (!isHard && !(solved && explanation)) {
    return null
  }

  if (!isHard && solved && explanation) {
    return (
      <details className="puzzle-solution-details">
        <summary>Посмотреть разбор решения</summary>
        <p>{explanation}</p>
      </details>
    )
  }

  const secondHint =
    explanation ||
    'После найденного хода проверь лучший ответ соперника и посмотри, остаётся ли у тебя шах, взятие или угроза.'

  return (
    <section className="puzzle-hint">
      <div className="puzzle-hint-heading">
        <div>
          <span className="puzzle-hint-label">ПОДСКАЗКА</span>
          <strong>Задача повышенной сложности</strong>
        </div>

        <button
          className="puzzle-hint-button"
          type="button"
          disabled={hintLevel >= 2}
          onClick={() =>
            setHintLevel((current) => Math.min(current + 1, 2))
          }
        >
          {hintLevel === 0
            ? 'Подсказка'
            : hintLevel === 1
              ? 'Ещё подсказка'
              : 'Подсказки открыты'}
        </button>
      </div>

      {hintLevel >= 1 && (
        <p className="puzzle-hint-text">
          <strong>Намёк:</strong> {getFirstHint(puzzle)}
        </p>
      )}

      {hintLevel >= 2 && (
        <div className="puzzle-hint-text is-detailed">
          <strong>Идея решения:</strong>
          <p>{secondHint}</p>
        </div>
      )}

      {solved && explanation && hintLevel < 2 && (
        <details className="puzzle-solution-details">
          <summary>Посмотреть разбор после решения</summary>
          <p>{explanation}</p>
        </details>
      )}
    </section>
  )
}