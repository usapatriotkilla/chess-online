import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './supabase'
import './AdminPanel.css'

function messageOf(error) {
  return error?.message || String(error || 'Неизвестная ошибка')
}

function formatDelta(value) {
  return value > 0 ? `+${value}` : String(value)
}

export default function AdminPanel({ onClose, onProfileAdjusted }) {
  const [players, setPlayers] = useState([])
  const [selectedUserId, setSelectedUserId] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [coinDelta, setCoinDelta] = useState('25')
  const [ratingDelta, setRatingDelta] = useState('0')
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const selectedPlayer =
    players.find((player) => player.user_id === selectedUserId) || null

  function applyPlayers(data) {
    const nextPlayers = data || []
    setPlayers(nextPlayers)
    setSelectedUserId((current) =>
      nextPlayers.some((player) => player.user_id === current)
        ? current
        : (nextPlayers[0]?.user_id ?? ''),
    )
  }

  const loadPlayers = useCallback(async (query) => {
    setLoading(true)
    setError('')

    try {
      const { data, error: requestError } = await supabase.rpc(
        'admin_list_chess_players',
        { p_query: query, p_limit: 50 },
      )

      if (requestError) throw requestError
      applyPlayers(data)
    } catch (loadError) {
      setError(messageOf(loadError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    supabase
      .rpc('admin_list_chess_players', { p_query: '', p_limit: 50 })
      .then(({ data, error: requestError }) => {
        if (!active) return
        if (requestError) {
          setError(messageOf(requestError))
          return
        }
        applyPlayers(data)
      })
      .catch((loadError) => {
        if (active) setError(messageOf(loadError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow

    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  function searchPlayers(event) {
    event.preventDefault()
    const query = searchInput.trim()
    setNotice('')
    loadPlayers(query)
  }

  async function adjustPlayer(event) {
    event.preventDefault()
    setError('')
    setNotice('')

    const coins = Number(coinDelta)
    const rating = Number(ratingDelta)
    const cleanReason = reason.trim()

    if (!selectedPlayer) {
      setError('Сначала выбери игрока.')
      return
    }

    if (
      !Number.isSafeInteger(coins) ||
      !Number.isSafeInteger(rating) ||
      (coins === 0 && rating === 0)
    ) {
      setError('Укажи целое ненулевое изменение монет или рейтинга.')
      return
    }

    if (cleanReason.length < 3 || cleanReason.length > 200) {
      setError('Причина должна содержать от 3 до 200 символов.')
      return
    }

    setBusy(true)

    try {
      const { data, error: requestError } = await supabase.rpc(
        'admin_adjust_chess_player',
        {
          p_target_user: selectedPlayer.user_id,
          p_coin_delta: coins,
          p_rating_delta: rating,
          p_reason: cleanReason,
        },
      )

      if (requestError) throw requestError
      if (!data?.user_id) {
        throw new Error('Сервер не вернул обновлённый профиль.')
      }

      const updatedPlayer = {
        user_id: data.user_id,
        username: data.username,
        coins: Number(data.coins),
        rating: Number(data.rating),
      }

      if (
        !Number.isFinite(updatedPlayer.coins) ||
        !Number.isFinite(updatedPlayer.rating)
      ) {
        throw new Error('Сервер вернул некорректный баланс игрока.')
      }

      onProfileAdjusted?.(updatedPlayer)
      setPlayers((current) =>
        current.map((player) =>
          player.user_id === updatedPlayer.user_id
            ? { ...player, ...updatedPlayer }
            : player,
        ),
      )
      setNotice(
        `Профиль ${updatedPlayer.username} обновлён: ${formatDelta(Number(data.coin_delta))} монет, ${formatDelta(Number(data.rating_delta))} рейтинга.`,
      )
      setReason('')
    } catch (adjustError) {
      setError(messageOf(adjustError))
    } finally {
      setBusy(false)
    }
  }

  async function unlockAllCosmetics() {
    setError('')
    setNotice('')

    if (!selectedPlayer) {
      setError('Сначала выбери игрока.')
      return
    }

    if (
      !window.confirm(
        `Выдать все активные предметы игроку ${selectedPlayer.username}?`,
      )
    ) {
      return
    }

    setBusy(true)

    try {
      const { data, error: requestError } = await supabase.rpc(
        'admin_unlock_all_chess_cosmetics',
        { p_target_user: selectedPlayer.user_id },
      )

      if (requestError) throw requestError

      const grantedCount = Number(data?.granted_count)
      const totalOwned = Number(data?.total_owned)
      if (
        !data?.user_id ||
        !Number.isSafeInteger(grantedCount) ||
        grantedCount < 0 ||
        !Number.isSafeInteger(totalOwned) ||
        totalOwned < grantedCount
      ) {
        throw new Error('Сервер вернул некорректный результат выдачи.')
      }

      setNotice(
        `Игроку ${data.username} разблокировано ${grantedCount} новых предметов. Всего в коллекции: ${totalOwned}.`,
      )
    } catch (unlockError) {
      setError(messageOf(unlockError))
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div
      className="admin-economy-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="admin-economy-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-economy-title"
      >
        <header className="admin-economy-header">
          <div>
            <span className="admin-economy-eyebrow">УПРАВЛЕНИЕ ИГРОЙ</span>
            <h2 id="admin-economy-title">Админ-панель</h2>
            <p>Баланс, рейтинг и история изменений защищены сервером.</p>
          </div>
          <button
            className="admin-economy-close"
            type="button"
            onClick={onClose}
            aria-label="Закрыть админ-панель"
          >
            ×
          </button>
        </header>

        <div className="admin-economy-content">
          <section className="admin-economy-players" aria-label="Игроки">
            <form className="admin-economy-search" onSubmit={searchPlayers}>
              <label htmlFor="admin-player-search">Найти игрока</label>
              <div>
                <input
                  id="admin-player-search"
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  maxLength={40}
                  placeholder="Имя игрока"
                />
                <button type="submit" disabled={loading}>
                  Найти
                </button>
              </div>
            </form>

            <div className="admin-economy-player-list" aria-live="polite">
              {loading ? (
                <p className="admin-economy-empty">Загружаем игроков…</p>
              ) : players.length ? (
                players.map((player) => (
                  <button
                    className={`admin-economy-player${selectedUserId === player.user_id ? ' is-selected' : ''}`}
                    key={player.user_id}
                    type="button"
                    onClick={() => setSelectedUserId(player.user_id)}
                    aria-pressed={selectedUserId === player.user_id}
                  >
                    <strong>{player.username}</strong>
                    <span>
                      {Number(player.rating).toLocaleString('ru-RU')} рейтинга
                      <i aria-hidden="true">·</i>
                      {Number(player.coins).toLocaleString('ru-RU')} монет
                    </span>
                  </button>
                ))
              ) : (
                <p className="admin-economy-empty">Игроки не найдены.</p>
              )}
            </div>
          </section>

          <form className="admin-economy-adjust" onSubmit={adjustPlayer}>
            <span className="admin-economy-eyebrow">ИЗМЕНЕНИЕ ПРОФИЛЯ</span>
            <h3>{selectedPlayer?.username || 'Выбери игрока'}</h3>
            {selectedPlayer && (
              <p className="admin-economy-current">
                Сейчас: {Number(selectedPlayer.coins).toLocaleString('ru-RU')}{' '}
                монет · {Number(selectedPlayer.rating).toLocaleString('ru-RU')}{' '}
                рейтинга
              </p>
            )}

            <label>
              Монеты <span>положительное число — выдать</span>
              <input
                type="number"
                step="1"
                min="-100000"
                max="100000"
                value={coinDelta}
                onChange={(event) => setCoinDelta(event.target.value)}
              />
            </label>

            <label>
              Рейтинг <span>положительное число — выдать</span>
              <input
                type="number"
                step="1"
                min="-3000"
                max="3000"
                value={ratingDelta}
                onChange={(event) => setRatingDelta(event.target.value)}
              />
            </label>

            <label>
              Причина изменения
              <input
                type="text"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                minLength={3}
                maxLength={200}
                placeholder="Например, компенсация игроку"
                required
              />
            </label>

            <section className="admin-economy-unlock">
              <div>
                <strong>Коллекция предметов</strong>
                <p>
                  Выдать все активные предметы каталога выбранному игроку.
                </p>
              </div>
              <button
                type="button"
                disabled={busy || loading || !selectedPlayer}
                onClick={unlockAllCosmetics}
              >
                {busy ? 'Выполняем…' : 'Разблокировать все предметы'}
              </button>
            </section>

            {error && (
              <p className="admin-economy-message is-error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="admin-economy-message" role="status">
                {notice}
              </p>
            )}

            <button
              className="admin-economy-submit"
              type="submit"
              disabled={busy || loading || !selectedPlayer}
            >
              {busy ? 'Сохраняем…' : 'Применить изменение'}
            </button>
          </form>
        </div>
      </section>
    </div>,
    document.body,
  )
}
