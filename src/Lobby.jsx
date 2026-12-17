import { useState } from 'react'
import './Lobby.css'

const levels = [
  ['beginner', 'Новичок'],
  ['easy', 'Лёгкий'],
  ['medium', 'Средний'],
  ['hard', 'Сложный'],
  ['expert', 'Эксперт'],
]

const tabs = [
  { id: 'shop', label: 'Магазин', icon: '▣' },
  { id: 'collection', label: 'Коллекция', icon: '♞' },
  { id: 'play', label: 'Играть', icon: '⚔' },
  { id: 'clan', label: 'Клан', icon: '♟' },
  { id: 'tournaments', label: 'Турниры', icon: '🏆' },
]

const futurePages = {
  shop: {
    kicker: 'ВИТРИНА',
    heading: 'Магазин',
    icon: '✦',
    title: 'Магазин готовится к открытию',
    text: 'Здесь появятся оформления фигур, досок и профиля.',
    note: 'Покупки и игровая валюта пока не подключены.',
    tiles: [
      { icon: '♞', title: 'Скины фигур' },
      { icon: '▦', title: 'Доски' },
      { icon: '✦', title: 'Эмблемы' },
    ],
  },
  collection: {
    kicker: 'ТВОИ ПРЕДМЕТЫ',
    heading: 'Коллекция',
    icon: '♞',
    title: 'Скины фигур появятся здесь',
    text: 'В будущем можно будет выбирать внешний вид шахматных фигур.',
    note: 'Пока коллекция — только макет, предметы ещё не сохраняются.',
    tiles: [
      { icon: '♔', title: 'Фигуры' },
      { icon: '▦', title: 'Оформление доски' },
      { icon: '♕', title: 'Наборы' },
    ],
  },
  clan: {
    kicker: 'ИГРАЙ ВМЕСТЕ',
    heading: 'Кланы',
    icon: '♟',
    title: 'Кланы и чат — в планах',
    text: 'Позже можно будет создать клан, приглашать друзей и общаться.',
    note: 'Кланов и чата пока нет — вкладка пока ничего не отправляет.',
    tiles: [
      { icon: '♟', title: 'Создать клан' },
      { icon: '⌕', title: 'Найти игроков' },
      { icon: '☰', title: 'Общий чат' },
    ],
  },
  tournaments: {
    kicker: 'СОБЫТИЯ',
    heading: 'Турниры',
    icon: '🏆',
    title: 'Турнирная арена скоро откроется',
    text: 'Здесь подготовим расписание и регистрацию на турниры.',
    note: 'Турниры пока не проводятся.',
    tiles: [
      { icon: '◷', title: 'Расписание' },
      { icon: '♜', title: 'Сетка игр' },
      { icon: '🏆', title: 'Награды' },
    ],
  },
}

function FuturePage({ page }) {
  const content = futurePages[page]

  return (
    <div className="royale-future-page">
      <div className="royale-section-heading">
        <div>
          <span className="royale-kicker">{content.kicker}</span>
          <h2>{content.heading}</h2>
        </div>
        <span className="royale-coming-pill">СКОРО</span>
      </div>

      <div className="royale-future-hero">
        <div className="royale-future-emblem" aria-hidden="true">
          {content.icon}
        </div>

        <div>
          <h3>{content.title}</h3>
          <p>{content.text}</p>
        </div>
      </div>

      <div className="royale-preview-grid">
        {content.tiles.map((tile) => (
          <div className="royale-preview-tile" key={tile.title}>
            <span aria-hidden="true">{tile.icon}</span>
            <strong>{tile.title}</strong>
            <small>СКОРО</small>
          </div>
        ))}
      </div>

      <p className="royale-future-note">{content.note}</p>
    </div>
  )
}

export default function Lobby({
  onCreateRoom,
  onJoinRoom,
  onStartBot,
  onStartLocal,
  botLevel,
  setBotLevel,
  engineReady,
  botThinking,
  roomInput,
  setRoomInput,
  roomError,
}) {
  const [activeTab, setActiveTab] = useState('play')

  return (
    <>
      <main className="royale-lobby">
        <div className="royale-dashboard-row">
          <div className="royale-profile">
            <div className="royale-profile-mark" aria-hidden="true">
              ♞
            </div>
            <div className="royale-profile-copy">
              <span>ПРОФИЛЬ</span>
              <strong>Гость</strong>
            </div>
          </div>

          <span className="royale-beta-pill">
            <span />
            БЕТА
          </span>
        </div>

        <section className="royale-arena-card">
          <div className="royale-arena-copy">
            <span className="royale-arena-tag">АРЕНА 01</span>
            <h2>Шахматная арена</h2>
            <p>Выбери соперника и начинай партию.</p>
          </div>

          <div className="royale-arena-pieces" aria-hidden="true">
            <span>♜</span>
            <span>♞</span>
            <span>♛</span>
          </div>

          <div className="royale-arena-footer">
            <span>♟ &nbsp; ПАРТИЯ 1 × 1</span>
            <span>ТВОЙ СЛЕДУЮЩИЙ ХОД</span>
          </div>
        </section>

        <section className="royale-main-card">
          {activeTab === 'play' ? (
            <>
              <div className="royale-section-heading">
                <div>
                  <span className="royale-kicker">ВЫБЕРИ РЕЖИМ</span>
                  <h2>Начать бой</h2>
                </div>
                <span className="royale-mode-pill">1 × 1</span>
              </div>

              <div className="royale-bot-card">
                <div className="royale-bot-mark" aria-hidden="true">
                  ♞
                </div>

                <div className="royale-bot-copy">
                  <span className="royale-kicker">КОМПЬЮТЕРНЫЙ СОПЕРНИК</span>
                  <h3>Stockfish</h3>
                  <p>
                    {engineReady
                      ? 'Шахматный движок готов к партии.'
                      : 'Загружаем шахматный движок…'}
                  </p>
                </div>

                <div className="royale-bot-controls">
                  <div className="royale-level-field">
                    <label htmlFor="lobby-bot-level">УРОВЕНЬ СЛОЖНОСТИ</label>
                    <select
                      id="lobby-bot-level"
                      className="royale-select"
                      value={botLevel}
                      onChange={(event) => setBotLevel(event.target.value)}
                    >
                      {levels.map(([value, label]) => (
                        <option value={value} key={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    className="royale-primary-button"
                    type="button"
                    onClick={onStartBot}
                    disabled={!engineReady || botThinking}
                  >
                    {botThinking
                      ? 'Stockfish думает…'
                      : engineReady
                        ? 'Начать бой'
                        : 'Загрузка движка…'}
                  </button>
                </div>
              </div>

              <div className="royale-mode-grid">
                <button
                  className="royale-mode-card"
                  type="button"
                  onClick={onCreateRoom}
                >
                  <span className="royale-mode-icon" aria-hidden="true">
                    ♜
                  </span>
                  <span className="royale-mode-copy">
                    <strong>С другом онлайн</strong>
                    <small>Создай комнату и отправь код</small>
                  </span>
                  <span className="royale-mode-arrow" aria-hidden="true">
                    →
                  </span>
                </button>

                <button
                  className="royale-mode-card"
                  type="button"
                  onClick={onStartLocal}
                >
                  <span className="royale-mode-icon" aria-hidden="true">
                    ♟
                  </span>
                  <span className="royale-mode-copy">
                    <strong>За одним компьютером</strong>
                    <small>Два игрока за одной доской</small>
                  </span>
                  <span className="royale-mode-arrow" aria-hidden="true">
                    →
                  </span>
                </button>
              </div>

              <div className="royale-join-panel">
                <div className="royale-join-copy">
                  <span className="royale-kicker">ЕСТЬ КОД КОМНАТЫ?</span>
                  <strong>Войди в игру с другом</strong>
                </div>

                <div className="royale-join-controls">
                  <label className="royale-sr-only" htmlFor="lobby-room-code">
                    Код комнаты
                  </label>
                  <input
                    id="lobby-room-code"
                    className="royale-room-input"
                    value={roomInput}
                    onChange={(event) =>
                      setRoomInput(event.target.value.toUpperCase())
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') onJoinRoom()
                    }}
                    placeholder="Например, 7K4P2A"
                    maxLength={6}
                  />
                  <button
                    className="royale-secondary-button"
                    type="button"
                    onClick={onJoinRoom}
                    disabled={!roomInput.trim()}
                  >
                    Войти
                  </button>
                </div>
              </div>

              {roomError && (
                <p className="royale-error" role="alert">
                  {roomError}
                </p>
              )}

              <p className="royale-footnote">
                Онлайн-партия начнётся после создания комнаты или ввода кода
                друга.
              </p>
            </>
          ) : (
            <FuturePage page={activeTab} />
          )}
        </section>
      </main>

      <nav className="royale-bottom-nav" aria-label="Главное меню">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={[
              'royale-nav-button',
              activeTab === tab.id ? 'is-active' : '',
              tab.id === 'play' ? 'royale-nav-play' : '',
            ].join(' ')}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            aria-pressed={activeTab === tab.id}
          >
            <span className="royale-nav-icon" aria-hidden="true">
              {tab.icon}
            </span>
            <span className="royale-nav-label">{tab.label}</span>
          </button>
        ))}
      </nav>
    </>
  )
}