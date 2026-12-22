import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import './FriendsPage.css'

const EMPTY_SOCIAL_STATE = {
  friends: [],
  incoming_requests: [],
  outgoing_requests: [],
  incoming_invites: [],
  outgoing_invites: [],
}

function messageOf(error) {
  return error?.message || String(error || 'Неизвестная ошибка')
}

export default function FriendsPage({
  onInviteFriend,
  onJoinRoom,
  showHeading = true,
}) {
  const [social, setSocial] = useState(EMPTY_SOCIAL_STATE)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const refreshInFlight = useRef(false)
  const isMounted = useRef(false)

  const refreshSocialState = useCallback(async () => {
    if (refreshInFlight.current) return
    refreshInFlight.current = true

    try {
      const { data, error: loadError } = await supabase.rpc(
        'get_chess_social_state',
      )

      if (loadError) throw loadError
      if (!isMounted.current) return
      setSocial({ ...EMPTY_SOCIAL_STATE, ...(data || {}) })
      setError('')
    } catch (loadError) {
      if (isMounted.current) setError(messageOf(loadError))
    } finally {
      refreshInFlight.current = false
      if (isMounted.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    isMounted.current = true
    const initialTimer = window.setTimeout(refreshSocialState, 0)
    const timer = window.setInterval(refreshSocialState, 7000)
    return () => {
      isMounted.current = false
      window.clearTimeout(initialTimer)
      window.clearInterval(timer)
    }
  }, [refreshSocialState])

  async function searchPlayers(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSearching(true)

    try {
      const { data, error: searchError } = await supabase.rpc(
        'search_chess_players',
        { p_query: search.trim() },
      )

      if (searchError) throw searchError
      setSearchResults(data || [])
      if (!data?.length) setNotice('Игроки с таким именем не найдены.')
    } catch (searchError) {
      setError(messageOf(searchError))
    } finally {
      setSearching(false)
    }
  }

  async function sendRequest(player) {
    setBusyId(player.user_id)
    setError('')
    setNotice('')

    try {
      const { error: requestError } = await supabase.rpc(
        'send_chess_friend_request',
        { p_target_user_id: player.user_id },
      )

      if (requestError) throw requestError
      setNotice(`Запрос отправлен игроку ${player.username}.`)
      setSearchResults((current) =>
        current.filter((result) => result.user_id !== player.user_id),
      )
      await refreshSocialState()
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusyId('')
    }
  }

  async function respondToRequest(request, accept) {
    setBusyId(request.request_id)
    setError('')
    setNotice('')

    try {
      const { error: responseError } = await supabase.rpc(
        'respond_chess_friend_request',
        {
          p_request_id: request.request_id,
          p_accept: accept,
        },
      )

      if (responseError) throw responseError
      setNotice(
        accept
          ? `${request.username} теперь в друзьях.`
          : 'Запрос отклонён.',
      )
      await refreshSocialState()
    } catch (responseError) {
      setError(messageOf(responseError))
    } finally {
      setBusyId('')
    }
  }

  async function removeFriend(friend) {
    if (!window.confirm(`Удалить ${friend.username} из друзей?`)) return

    setBusyId(friend.user_id)
    setError('')
    setNotice('')

    try {
      const { error: removeError } = await supabase.rpc(
        'remove_chess_friend',
        { p_friend_user_id: friend.user_id },
      )

      if (removeError) throw removeError
      setNotice(`${friend.username} удалён из друзей.`)
      await refreshSocialState()
    } catch (removeError) {
      setError(messageOf(removeError))
    } finally {
      setBusyId('')
    }
  }

  async function respondToInvite(invite, accept) {
    setBusyId(invite.invite_id)
    setError('')
    setNotice('')

    try {
      const { data, error: responseError } = await supabase.rpc(
        'respond_chess_game_invite',
        {
          p_invite_id: invite.invite_id,
          p_accept: accept,
        },
      )

      if (responseError) throw responseError

      if (accept) {
        if (!data?.room_code) {
          throw new Error('В ответе сервера отсутствует код комнаты.')
        }

        onJoinRoom(data.room_code)
        setNotice(`Подключаемся к партии с ${invite.username}…`)
      } else {
        setNotice('Приглашение отклонено.')
      }

      await refreshSocialState()
    } catch (responseError) {
      setError(messageOf(responseError))
    } finally {
      setBusyId('')
    }
  }

  const sentRequestIds = new Set(
    social.outgoing_requests.map((request) => request.user_id),
  )

  return (
    <div className="hub-friends-page">
      {showHeading && (
        <div className="hub-section-heading">
          <div>
            <span className="hub-eyebrow">ИГРАЙ ВМЕСТЕ</span>
            <h2>Друзья</h2>
          </div>
          <span className="hub-match-badge">
            {social.friends.length} друзей
          </span>
        </div>
      )}

      <section className="hub-friends-search-card">
        <div>
          <span className="hub-eyebrow">НАЙТИ СОПЕРНИКА</span>
          <h3>Добавь друга по имени</h3>
          <p>Поиск показывает только имя и рейтинг игрока.</p>
        </div>
        <form className="hub-friends-search" onSubmit={searchPlayers}>
          <input
            className="hub-text-input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            minLength={2}
            maxLength={32}
            placeholder="Имя игрока"
            aria-label="Имя игрока для поиска"
            required
          />
          <button
            className="hub-secondary-button"
            type="submit"
            disabled={searching || search.trim().length < 2}
          >
            {searching ? 'Ищем…' : 'Найти'}
          </button>
        </form>

        {searchResults.length > 0 && (
          <div className="hub-friend-results">
            {searchResults.map((player) => (
              <article className="hub-friend-row" key={player.user_id}>
                <span className="hub-friend-avatar" aria-hidden="true">
                  ♞
                </span>
                <span className="hub-friend-name">
                  <strong>{player.username}</strong>
                  <small>Рейтинг {player.rating}</small>
                </span>
                <button
                  className="hub-secondary-button"
                  type="button"
                  disabled={
                    busyId === player.user_id ||
                    sentRequestIds.has(player.user_id)
                  }
                  onClick={() => sendRequest(player)}
                >
                  {sentRequestIds.has(player.user_id)
                    ? 'Запрос отправлен'
                    : busyId === player.user_id
                      ? 'Отправляем…'
                      : 'Добавить'}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {error && (
        <p className="hub-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="hub-inline-message" role="status">
          {notice}
        </p>
      )}
      {loading && <p className="hub-note">Загружаем друзей…</p>}

      {social.incoming_invites.length > 0 && (
        <section className="hub-friends-section">
          <div className="hub-friends-section-heading">
            <div>
              <span className="hub-eyebrow">ТЕБЯ ЗОВУТ</span>
              <h3>Приглашения в игру</h3>
            </div>
          </div>
          {social.incoming_invites.map((invite) => (
            <article className="hub-friend-row" key={invite.invite_id}>
              <span className="hub-friend-avatar" aria-hidden="true">
                ⚔
              </span>
              <span className="hub-friend-name">
                <strong>{invite.username}</strong>
                <small>Код комнаты {invite.room_code}</small>
              </span>
              <div className="hub-friend-actions">
                <button
                  className="hub-battle-button"
                  type="button"
                  disabled={busyId === invite.invite_id}
                  onClick={() => respondToInvite(invite, true)}
                >
                  Принять
                </button>
                <button
                  className="hub-secondary-button"
                  type="button"
                  disabled={busyId === invite.invite_id}
                  onClick={() => respondToInvite(invite, false)}
                >
                  Отклонить
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {social.incoming_requests.length > 0 && (
        <section className="hub-friends-section">
          <div className="hub-friends-section-heading">
            <div>
              <span className="hub-eyebrow">НОВЫЕ ЗНАКОМСТВА</span>
              <h3>Запросы в друзья</h3>
            </div>
          </div>
          {social.incoming_requests.map((request) => (
            <article className="hub-friend-row" key={request.request_id}>
              <span className="hub-friend-avatar" aria-hidden="true">
                ♟
              </span>
              <span className="hub-friend-name">
                <strong>{request.username}</strong>
                <small>Рейтинг {request.rating}</small>
              </span>
              <div className="hub-friend-actions">
                <button
                  className="hub-battle-button"
                  type="button"
                  disabled={busyId === request.request_id}
                  onClick={() => respondToRequest(request, true)}
                >
                  Принять
                </button>
                <button
                  className="hub-secondary-button"
                  type="button"
                  disabled={busyId === request.request_id}
                  onClick={() => respondToRequest(request, false)}
                >
                  Отклонить
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      <section className="hub-friends-section">
        <div className="hub-friends-section-heading">
          <div>
            <span className="hub-eyebrow">ТВОЯ КОМАНДА</span>
            <h3>Список друзей</h3>
          </div>
        </div>

        {social.friends.length === 0 && !loading ? (
          <p className="hub-empty-state">
            Здесь появятся друзья. Найди игрока по имени, а затем пригласи его
            на дружескую партию.
          </p>
        ) : (
          social.friends.map((friend) => (
            <article className="hub-friend-row" key={friend.user_id}>
              <span className="hub-friend-avatar" aria-hidden="true">
                ♞
              </span>
              <span className="hub-friend-name">
                <strong>{friend.username}</strong>
                <small>Рейтинг {friend.rating}</small>
              </span>
              <div className="hub-friend-actions">
                <button
                  className="hub-battle-button"
                  type="button"
                  disabled={busyId === friend.user_id}
                  onClick={() => onInviteFriend(friend.user_id)}
                >
                  Играть
                </button>
                <button
                  className="hub-secondary-button"
                  type="button"
                  disabled={busyId === friend.user_id}
                  onClick={() => removeFriend(friend)}
                >
                  Удалить
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      {social.outgoing_invites.length > 0 && (
        <section className="hub-friends-section">
          <div className="hub-friends-section-heading">
            <div>
              <span className="hub-eyebrow">ОЖИДАЮТ ОТВЕТА</span>
              <h3>Отправленные приглашения</h3>
            </div>
          </div>
          {social.outgoing_invites.map((invite) => (
            <article className="hub-friend-row" key={invite.invite_id}>
              <span className="hub-friend-name">
                <strong>{invite.username}</strong>
                <small>Комната {invite.room_code}</small>
              </span>
              <span className="hub-friend-pending">Ожидает ответа</span>
            </article>
          ))}
        </section>
      )}

      {social.outgoing_requests.length > 0 && (
        <p className="hub-note">
          Ожидают ответа: {social.outgoing_requests
            .map((request) => request.username)
            .join(', ')}
        </p>
      )}

      <p className="hub-note">
        Приглашения создают комнату с кодом. В будущем здесь появится и
        приглашение друзей в клан.
      </p>
    </div>
  )
}
