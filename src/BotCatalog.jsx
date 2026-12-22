import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import './PlayColorPicker.css'
import './BotCatalog.css'

const botGroups = [
  {
    id: 'light',
    title: 'Лёгкие',
    description: 'Спокойные соперники для тренировки.',
    bots: [
      {
        id: 'oriental-cat',
        name: 'Кот Ориентал',
        avatar: '/bots/oriental-cat.png',
        rating: 250,
        imagePosition: '50% 32%',
        imageScale: 1.08,
      },
      {
        id: 'vvs',
        name: 'ВВС',
        avatar: '/bots/vvs-1.png',
        rating: 500,
        imagePosition: '50% 25%',
        imageScale: 1.18,
      },
      {
        id: 'vendin',
        name: 'Вендин',
        avatar: '/bots/vendin.png',
        rating: 750,
        imagePosition: '50% 34%',
        imageScale: 1.12,
      },
      {
        id: 'semen',
        name: 'Семен',
        avatar: '/bots/semen.png',
        rating: 1000,
        imagePosition: '50% 24%',
        imageScale: 1.14,
      },
    ],
  },
  {
    id: 'normal',
    title: 'Нормальные',
    description: 'Соперники посильнее — от 1100 до 2000.',
    bots: [
      {
        id: 'khlopov',
        name: 'Хлопов',
        avatar: '/bots/khlopov.png',
        rating: 1100,
        imagePosition: '50% 22%',
        imageScale: 1.12,
      },
      {
        id: 'safonov',
        name: 'Сафонов',
        avatar: '/bots/safonov.png',
        rating: 1400,
        imagePosition: '50% 25%',
        imageScale: 1.14,
      },
      {
        id: 'pastor',
        name: 'Пастор',
        avatar: '/bots/pastor.png',
        rating: 1700,
        imagePosition: '50% 24%',
        imageScale: 1.14,
      },
      {
        id: 'smecta',
        name: 'Смекта',
        avatar: '/bots/smecta.png',
        rating: 2000,
        imagePosition: '50% 22%',
        imageScale: 1.12,
      },
    ],
  },
  {
    id: 'hard',
    title: 'Сложные',
    description: 'Сильные соперники для серьёзной партии.',
    bots: [
      {
        id: 'momot',
        name: 'Момот',
        avatar: '/bots/momot.png',
        rating: 2400,
        selectedNote: 'Великий гроссмейстер',
        imagePosition: '50% 22%',
        imageScale: 1.12,
      },
      {
        id: 'kurbatov',
        name: 'Курбатов',
        avatar: '/bots/kurbatov.png',
        rating: 2800,
        imagePosition: '50% 24%',
        imageScale: 1.12,
      },
    ],
  },
  {
    id: 'special',
    title: 'Специальное',
    description: 'Особые соперники, которых можно будет добавить позже.',
    bots: [],
  },
]

const allBots = botGroups.flatMap((group) => group.bots)

const ratingOptions = Array.from(
  { length: 29 },
  (_, index) => 200 + index * 100,
)

const openings = [
  {
    id: 'none',
    label: 'Без выбранного дебюта',
    description: 'После начала партии Stockfish сам выбирает ходы.',
  },
  {
    id: 'italian',
    label: 'Итальянская партия',
    description: 'Начинается ходами 1. e4 e5 2. Кf3 Кc6 3. Сc4.',
  },
  {
    id: 'sicilian',
    label: 'Сицилианская защита',
    description: 'Ответ чёрных на 1. e4 — ход c5.',
  },
  {
    id: 'french',
    label: 'Французская защита',
    description: 'Ответ чёрных на 1. e4 — ход e6.',
  },
  {
    id: 'caro_kann',
    label: 'Защита Каро-Канн',
    description: 'Ответ чёрных на 1. e4 — ход c6.',
  },
  {
    id: 'scandinavian',
    label: 'Скандинавская защита',
    description: 'Ответ чёрных на 1. e4 — ход d5.',
  },
  {
    id: 'slav',
    label: 'Славянская защита',
    description: 'Ответ на 1. d4 и 2. c4 — ход c6.',
  },
  {
    id: 'kings_indian',
    label: 'Староиндийская защита',
    description: 'Ответ на 1. d4 — ход Кf6; один из вариантов — g6.',
  },
]

const playColorChoices = [
  { id: 'w', label: 'Белыми' },
  { id: 'b', label: 'Чёрными' },
  { id: 'random', label: 'Случайно' },
]

function messageOf(error) {
  return error?.message || String(error || 'Неизвестная ошибка')
}

function normalizeRating(value, fallback = 2000) {
  if (value === null || value === undefined || value === '') return fallback

  const numericValue = Number(value)
  if (!Number.isFinite(numericValue)) return fallback

  const roundedRating =
    200 + Math.round((numericValue - 200) / 100) * 100

  return Math.min(3000, Math.max(200, roundedRating))
}

function normalizeOpening(value) {
  return openings.some((opening) => opening.id === value) ? value : 'none'
}

function getBotLevelKey(rating) {
  const numericRating = Number(rating)
  const safeRating = Number.isFinite(numericRating) ? numericRating : 500

  if (safeRating <= 500) return 'beginner'
  if (safeRating <= 1000) return 'easy'
  if (safeRating <= 2000) return 'medium'
  if (safeRating <= 2600) return 'hard'
  return 'expert'
}

function getBotIdFromProfile(profile) {
  if (profile?.name === 'Система') return 'system'

  const matchingBot = allBots.find(
    (bot) =>
      bot.name === profile?.name &&
      bot.rating === Number(profile?.rating),
  )

  return matchingBot?.id || 'oriental-cat'
}

function BotAvatar({ bot }) {
  const avatars = bot.avatars || [bot.avatar]

  return (
    <span
      className={[
        'bot-catalog-avatar',
        avatars.length > 1 ? 'is-stack' : '',
      ].join(' ')}
      aria-hidden="true"
    >
      {avatars.map((avatar, index) => (
        <img
          key={avatar}
          className="bot-catalog-avatar-image"
          src={avatar}
          alt=""
          style={{
            zIndex: avatars.length - index,
            objectPosition: bot.imagePosition,
            transform: `scale(${bot.imageScale ?? 1})`,
          }}
        />
      ))}
    </span>
  )
}

function ColorPicker({ value, onChange }) {
  return (
    <div className="hub-color-picker">
      <span className="hub-color-picker-title">Твой цвет</span>

      <div
        className="hub-color-picker-options"
        role="group"
        aria-label="Твой цвет"
      >
        {playColorChoices.map((choice) => (
          <button
            key={choice.id}
            className={[
              'hub-color-picker-option',
              value === choice.id ? 'is-selected' : '',
            ].join(' ')}
            type="button"
            aria-pressed={value === choice.id}
            onClick={() => onChange(choice.id)}
          >
            {choice.label}
          </button>
        ))}
      </div>

      <small className="hub-color-picker-note">
        Цвет можно выбрать или назначить случайно.
      </small>
    </div>
  )
}

export default function BotCatalog({
  botProfile,
  onBotProfileChange,
  setBotLevel,
  engineReady,
  botThinking,
  botColorChoice,
  setBotColorChoice,
  onStartBot,
  onBack,
}) {
  const systemProfileAtMountRef = useRef(botProfile?.name === 'Система')

  const [selectedBotId, setSelectedBotId] = useState(() =>
    getBotIdFromProfile(botProfile),
  )

  const [systemSettings, setSystemSettings] = useState(() => ({
    rating: systemProfileAtMountRef.current
      ? normalizeRating(botProfile?.rating)
      : 2000,
    opening: systemProfileAtMountRef.current
      ? normalizeOpening(botProfile?.opening)
      : 'none',
  }))

  const [userId, setUserId] = useState(null)
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    setSelectedBotId(getBotIdFromProfile(botProfile))
  }, [botProfile?.name, botProfile?.rating])

  useEffect(() => {
    let active = true

    async function loadSystemSettings() {
      setSettingsLoading(true)

      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser()

        if (userError) throw userError
        if (!active) return

        if (!user) {
          setUserId(null)

          if (!systemProfileAtMountRef.current) {
            setSystemSettings({ rating: 2000, opening: 'none' })
          }

          return
        }

        setUserId(user.id)

        const { data, error } = await supabase
          .from('user_settings')
          .select('bot_rating, bot_opening')
          .eq('user_id', user.id)
          .maybeSingle()

        if (error) throw error
        if (!active) return

        if (!systemProfileAtMountRef.current) {
          setSystemSettings({
            rating: normalizeRating(data?.bot_rating),
            opening: normalizeOpening(data?.bot_opening),
          })
        }
      } catch (error) {
        if (active) {
          setUserId(null)
          setNotice(
            `Не удалось загрузить настройки «Системы»: ${messageOf(error)}`,
          )
        }
      } finally {
        if (active) setSettingsLoading(false)
      }
    }

    loadSystemSettings()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (selectedBotId !== 'system' || settingsLoading) return

    setBotLevel?.(getBotLevelKey(systemSettings.rating))
  }, [selectedBotId, settingsLoading, systemSettings.rating, setBotLevel])

  function chooseBot(bot) {
    const nextProfile = {
      name: bot.name,
      rating: bot.rating,
      opening: 'none',
    }

    setSelectedBotId(bot.id)
    setNotice('')
    setBotLevel?.(getBotLevelKey(bot.rating))
    onBotProfileChange?.(nextProfile)
  }

  function chooseSystem() {
    const nextProfile = {
      name: 'Система',
      rating: normalizeRating(systemSettings.rating),
      opening: normalizeOpening(systemSettings.opening),
    }

    setSelectedBotId('system')
    setNotice('')
    setBotLevel?.(getBotLevelKey(nextProfile.rating))
    onBotProfileChange?.(nextProfile)
  }

  function changeSystemSetting(key, value) {
    const nextSettings = {
      ...systemSettings,
      [key]: value,
    }

    setSystemSettings(nextSettings)
    setNotice('')

    if (selectedBotId === 'system') {
      const nextProfile = {
        name: 'Система',
        ...nextSettings,
      }

      setBotLevel?.(getBotLevelKey(nextProfile.rating))
      onBotProfileChange?.(nextProfile)
    }
  }

  async function saveSystemSettings() {
    setNotice('')

    if (settingsLoading || saving) return

    if (!userId) {
      setNotice('Войди в аккаунт, чтобы сохранить настройки «Системы».')
      return
    }

    const rating = normalizeRating(systemSettings.rating)
    const opening = normalizeOpening(systemSettings.opening)

    setSaving(true)

    try {
      const { error } = await supabase.from('user_settings').upsert(
        {
          user_id: userId,
          bot_name: 'Система',
          bot_level: getBotLevelKey(rating),
          bot_rating: rating,
          bot_opening: opening,
        },
        { onConflict: 'user_id' },
      )

      if (error) throw error

      const nextSettings = { rating, opening }
      setSystemSettings(nextSettings)

      if (selectedBotId === 'system') {
        const nextProfile = {
          name: 'Система',
          ...nextSettings,
        }

        setBotLevel?.(getBotLevelKey(rating))
        onBotProfileChange?.(nextProfile)
      }

      setNotice('Настройки «Системы» сохранены в аккаунте.')
    } catch (error) {
      setNotice(`Не удалось сохранить настройки: ${messageOf(error)}`)
    } finally {
      setSaving(false)
    }
  }

  const selectedPreset = allBots.find((bot) => bot.id === selectedBotId)

  const selectedBot =
    selectedBotId === 'system'
      ? {
          id: 'system',
          name: 'Система',
          avatar: '⚙️',
          rating: systemSettings.rating,
        }
      : selectedPreset || allBots[0]

  const openingInfo =
    openings.find((opening) => opening.id === systemSettings.opening) ||
    openings[0]

  const startDisabled =
    !engineReady ||
    botThinking ||
    (selectedBotId === 'system' && (settingsLoading || saving))

  function startSelectedBot() {
    if (startDisabled) return

    const nextProfile =
      selectedBotId === 'system'
        ? {
            name: 'Система',
            rating: normalizeRating(systemSettings.rating),
            opening: normalizeOpening(systemSettings.opening),
          }
        : {
            name: selectedBot.name,
            rating: selectedBot.rating,
            opening: 'none',
          }

    setBotLevel?.(getBotLevelKey(nextProfile.rating))
    onBotProfileChange?.(nextProfile)
    setNotice('')
    onStartBot?.(botColorChoice)
  }

  return (
    <div className="bot-catalog-page">
      <div className="hub-play-subpage-heading bot-catalog-heading">
        <button
          className="hub-play-back"
          type="button"
          onClick={onBack}
        >
          ← Все режимы
        </button>

        <div>
          <span className="hub-eyebrow">СОПЕРНИКИ · STOCKFISH</span>
          <h2>Играть с ботом</h2>
          <p>
            Выбери соперника. Обычные боты подбирают ходы автоматически;
            дебют можно настроить только у «Системы».
          </p>
        </div>
      </div>

      <div className="bot-catalog-sections">
        {botGroups.map((group) => (
          <section
            className={`bot-catalog-section bot-catalog-${group.id}`}
            key={group.id}
          >
            <div className="bot-catalog-section-header">
              <div>
                <span className="bot-catalog-section-kicker">
                  СОПЕРНИКИ
                </span>
                <h3>{group.title}</h3>
                <p>{group.description}</p>
              </div>

              <span className="bot-catalog-section-count">
                {group.bots.length
                  ? `${group.bots.length} бота`
                  : 'СКОРО'}
              </span>
            </div>

            {group.bots.length > 0 ? (
              <div className="bot-catalog-grid">
                {group.bots.map((bot) => (
                  <button
                    className={[
                      'bot-catalog-card',
                      selectedBotId === bot.id ? 'is-selected' : '',
                    ].join(' ')}
                    key={bot.id}
                    type="button"
                    aria-pressed={selectedBotId === bot.id}
                    onClick={() => chooseBot(bot)}
                  >
                    <BotAvatar bot={bot} />

                    <span className="bot-catalog-card-info">
                      <strong>{bot.name}</strong>
                      <small>
                        {selectedBotId === bot.id && bot.selectedNote
                          ? bot.selectedNote
                          : 'Примерная сила'}
                      </small>
                    </span>

                    <span className="bot-catalog-rating">
                      ≈{bot.rating}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="bot-catalog-empty">
                <span aria-hidden="true">✦</span>
                <div>
                  <strong>Новые соперники появятся позже</strong>
                  <p>
                    Здесь будут специальные боты, которых ты добавишь.
                  </p>
                </div>
              </div>
            )}
          </section>
        ))}

        <section className="bot-catalog-section bot-catalog-engine-section">
          <div className="bot-catalog-section-header">
            <div>
              <span className="bot-catalog-section-kicker">ДВИЖОК</span>
              <h3>Движок</h3>
              <p>Настраиваемый соперник Stockfish.</p>
            </div>

            <span className="bot-catalog-section-count">1 бот</span>
          </div>

          <button
            className={[
              'bot-catalog-card',
              'bot-catalog-system-card',
              selectedBotId === 'system' ? 'is-selected' : '',
            ].join(' ')}
            type="button"
            aria-pressed={selectedBotId === 'system'}
            onClick={chooseSystem}
          >
            <span className="bot-catalog-avatar" aria-hidden="true">
              ⚙️
            </span>

            <span className="bot-catalog-card-info">
              <strong>Система</strong>
              <small>Силу и дебют можно настроить</small>
            </span>

            <span className="bot-catalog-rating">
              ≈{systemSettings.rating}
            </span>
          </button>

          {selectedBotId === 'system' && (
            <div className="bot-catalog-settings">
              <div className="bot-catalog-settings-grid">
                <label className="bot-catalog-field">
                  <span>ПРИМЕРНАЯ СИЛА</span>
                  <select
                    className="hub-select"
                    value={systemSettings.rating}
                    disabled={settingsLoading}
                    onChange={(event) =>
                      changeSystemSetting(
                        'rating',
                        Number(event.target.value),
                      )
                    }
                  >
                    {ratingOptions.map((rating) => (
                      <option value={rating} key={rating}>
                        {rating}
                      </option>
                    ))}
                  </select>
                  <small>От 200 до 3000, шаг 100</small>
                </label>

                <label className="bot-catalog-field">
                  <span>ДЕБЮТ</span>
                  <select
                    className="hub-select"
                    value={systemSettings.opening}
                    disabled={settingsLoading}
                    onChange={(event) =>
                      changeSystemSetting('opening', event.target.value)
                    }
                  >
                    {openings.map((opening) => (
                      <option value={opening.id} key={opening.id}>
                        {opening.label}
                      </option>
                    ))}
                  </select>
                  <small>{openingInfo.description}</small>
                </label>
              </div>

              <div className="bot-catalog-save-row">
                {settingsLoading && (
                  <small>Загружаем сохранённые настройки…</small>
                )}

                <button
                  className="hub-secondary-button"
                  type="button"
                  disabled={settingsLoading || saving}
                  onClick={saveSystemSettings}
                >
                  {saving
                    ? 'Сохраняем…'
                    : 'Сохранить настройки «Системы»'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      <p className="bot-catalog-disclaimer">
        Все числа показывают примерную сложность и не являются официальным
        рейтингом Chess.com. Обычные боты выбирают ходы автоматически.
      </p>

      <ColorPicker
        value={botColorChoice}
        onChange={setBotColorChoice}
      />

      {notice && (
        <p className="hub-inline-message bot-catalog-notice" role="status">
          {notice}
        </p>
      )}

      <button
        className="hub-battle-button bot-catalog-start"
        type="button"
        onClick={startSelectedBot}
        disabled={startDisabled}
      >
        {botThinking
          ? 'Stockfish думает…'
          : !engineReady
            ? 'Загрузка движка…'
            : selectedBotId === 'system' && settingsLoading
              ? 'Загружаем настройки…'
              : `Играть против ${selectedBot.name}`}
      </button>
    </div>
  )
}
