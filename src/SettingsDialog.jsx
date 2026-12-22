import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import './SettingsDialog.css'

export default function SettingsDialog({
  settings,
  onUpdate,
  onClose,
  audioError,
}) {
  const [error, setError] = useState('')

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function updateSetting(patch) {
    setError('')

    try {
      await onUpdate(patch)
    } catch (updateError) {
      setError(updateError?.message || 'Не удалось сохранить настройку.')
    }
  }

  return createPortal(
    <div
      className="settings-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <button
          className="settings-close"
          type="button"
          onClick={onClose}
          aria-label="Закрыть настройки"
        >
          ×
        </button>

        <span className="settings-eyebrow">ПЕРСОНАЛЬНЫЕ НАСТРОЙКИ</span>
        <h2 id="settings-title">Звук</h2>
        <p className="settings-description">
          Настрой звуковые эффекты и спокойную мелодию главного меню.
        </p>

        <label className="settings-toggle-row">
          <span>
            <strong>Звуки интерфейса и шахмат</strong>
            <small>Нажатия, ходы, взятия, шах и завершение партии</small>
          </span>
          <input
            type="checkbox"
            checked={settings.soundEffectsEnabled}
            onChange={(event) =>
              updateSetting({ soundEffectsEnabled: event.target.checked })
            }
          />
        </label>

        <label className="settings-volume-row">
          <span>Громкость эффектов</span>
          <strong>{Math.round(settings.effectsVolume * 100)}%</strong>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={settings.effectsVolume}
            disabled={!settings.soundEffectsEnabled}
            onChange={(event) =>
              updateSetting({ effectsVolume: Number(event.target.value) })
            }
          />
        </label>

        <label className="settings-toggle-row">
          <span>
            <strong>Музыка главного меню</strong>
            <small>Музыка выключена, пока ты сам её не включишь</small>
          </span>
          <input
            type="checkbox"
            checked={settings.musicEnabled}
            onChange={(event) =>
              updateSetting({ musicEnabled: event.target.checked })
            }
          />
        </label>

        <label className="settings-volume-row">
          <span>Громкость музыки</span>
          <strong>{Math.round(settings.musicVolume * 100)}%</strong>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={settings.musicVolume}
            disabled={!settings.musicEnabled}
            onChange={(event) =>
              updateSetting({ musicVolume: Number(event.target.value) })
            }
          />
        </label>

        {(error || audioError) && (
          <p className="settings-error" role="alert">
            {error || audioError}
          </p>
        )}
      </section>
    </div>,
    document.body,
  )
}
