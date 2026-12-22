import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import App from './App'
import Snowfall from './Snowfall'
import './Auth.css'

function AuthScreen({ startupError }) {
  const [mode, setMode] = useState('signup')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState(startupError || '')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)

    try {
      if (mode === 'signup') {
        const cleanUsername = username.trim()

        if (cleanUsername.length < 2) {
          throw new Error('Имя должно содержать хотя бы 2 символа.')
        }

        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { username: cleanUsername },
            emailRedirectTo: window.location.origin,
          },
        })

        if (signUpError) throw signUpError

        if (data.session) {
          setMessage('Аккаунт создан. Загружаем профиль…')
        } else {
          setMessage('Проверь почту, подтверди адрес и затем войди в аккаунт.')
        }
      } else {
        const { error: signInError } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          })

        if (signInError) throw signInError
      }
    } catch (submitError) {
      setError(submitError.message || 'Не удалось выполнить запрос.')
    } finally {
      setBusy(false)
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode)
    setError('')
    setMessage('')
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="auth-brand">
          <div className="auth-logo" aria-hidden="true">
            ♞
          </div>
          <div>
            <span>ШАХМАТНАЯ АРЕНА</span>
            <strong>ХОД ЗА ТОБОЙ</strong>
          </div>
        </div>

        <div className="auth-winter-mark" aria-hidden="true">
          ❄
        </div>

        <p className="auth-eyebrow">ТВОЙ ИГРОК · ТВОЯ АРЕНА</p>
        <h1>{mode === 'signup' ? 'Создать аккаунт' : 'С возвращением'}</h1>
        <p className="auth-description">
          Войди, чтобы сохранять профиль, рейтинг и монеты.
        </p>

        <div className="auth-tabs">
          <button
            className={mode === 'login' ? 'is-active' : ''}
            type="button"
            onClick={() => changeMode('login')}
          >
            Вход
          </button>
          <button
            className={mode === 'signup' ? 'is-active' : ''}
            type="button"
            onClick={() => changeMode('signup')}
          >
            Регистрация
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <label>
              Имя игрока
              <input
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Например, Король"
                minLength={2}
                maxLength={20}
                autoComplete="nickname"
                required
              />
            </label>
          )}

          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </label>

          <label>
            Пароль
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Не менее 8 символов"
              minLength={8}
              autoComplete={
                mode === 'signup' ? 'new-password' : 'current-password'
              }
              required
            />
          </label>

          {error && (
            <p className="auth-message auth-error" role="alert">
              {error}
            </p>
          )}

          {message && (
            <p className="auth-message auth-success" role="status">
              {message}
            </p>
          )}

          <button className="auth-submit" type="submit" disabled={busy}>
            {busy
              ? 'Подожди…'
              : mode === 'signup'
                ? 'Создать аккаунт'
                : 'Войти в игру'}
          </button>
        </form>

        <p className="auth-footnote">
          Пароль хранится у Supabase и не записывается в игровой профиль.
        </p>
      </section>
    </main>
  )
}

export default function AuthRoot() {
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [profile, setProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState('')

  const userId = session?.user?.id

  const updateProfile = useCallback((patch) => {
    setProfile((current) =>
      current ? { ...current, ...patch } : current,
    )
  }, [])

  useEffect(() => {
    let alive = true

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!alive) return

      setSession(nextSession)
      setAuthLoading(false)
      setAuthError('')
    })

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!alive) return

        if (error) setAuthError(error.message)
        setSession(data?.session ?? null)
        setAuthLoading(false)
      })
      .catch((loadError) => {
        if (!alive) return

        setAuthError(loadError.message || 'Не удалось проверить аккаунт.')
        setAuthLoading(false)
      })

    return () => {
      alive = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    let alive = true

    if (!userId) {
      setProfile(null)
      setProfileLoading(false)
      setProfileError('')
      return undefined
    }

    setProfileLoading(true)
    setProfileError('')

    supabase
      .from('profiles')
      .select('username, rating, coins, created_at')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return

        if (error) {
          setProfile(null)
          setProfileError(error.message)
        } else if (!data) {
          setProfile(null)
          setProfileError(
            'Профиль не найден. Проверь, что SQL-триггер создан в Supabase.',
          )
        } else {
          setProfile(data)
          setProfileError('')
        }

        setProfileLoading(false)
      })
      .catch((loadError) => {
        if (!alive) return

        setProfile(null)
        setProfileError(loadError.message || 'Не удалось загрузить профиль.')
        setProfileLoading(false)
      })

    return () => {
      alive = false
    }
  }, [userId])

  async function handleLogout() {
    const { error } = await supabase.auth.signOut()

    if (error) {
      setProfileError(`Не удалось выйти: ${error.message}`)
    }
  }

  if (authLoading) {
    return (
      <>
        <Snowfall />
        <main className="auth-shell">
          <div className="auth-loading">Проверяем аккаунт…</div>
        </main>
      </>
    )
  }

  if (!session) {
    return (
      <>
        <Snowfall />
        <AuthScreen startupError={authError} />
      </>
    )
  }

  return (
    <>
      <Snowfall />
      <App
        profile={profile}
        profileLoading={profileLoading}
        profileError={profileError}
        onLogout={handleLogout}
        onProfileUpdate={updateProfile}
      />
    </>
  )
}