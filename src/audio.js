export const DEFAULT_AUDIO_SETTINGS = {
  soundEffectsEnabled: true,
  musicEnabled: false,
  effectsVolume: 0.55,
  musicVolume: 0.18,
}

const STORAGE_KEY = 'chess-online-audio-settings'

function clampVolume(value, fallback) {
  const volume = Number(value)
  return Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : fallback
}

export function readAudioSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')

    return {
      soundEffectsEnabled:
        typeof stored.soundEffectsEnabled === 'boolean'
          ? stored.soundEffectsEnabled
          : DEFAULT_AUDIO_SETTINGS.soundEffectsEnabled,
      musicEnabled:
        typeof stored.musicEnabled === 'boolean'
          ? stored.musicEnabled
          : DEFAULT_AUDIO_SETTINGS.musicEnabled,
      effectsVolume: clampVolume(
        stored.effectsVolume,
        DEFAULT_AUDIO_SETTINGS.effectsVolume,
      ),
      musicVolume: clampVolume(
        stored.musicVolume,
        DEFAULT_AUDIO_SETTINGS.musicVolume,
      ),
    }
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS }
  }
}

export function saveAudioSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    throw new Error('Не удалось сохранить настройки звука в этом браузере.')
  }
}

export function createAudioEngine() {
  let context = null
  let noiseBuffer = null
  let musicTimer = null
  let musicStep = 0

  function getContext() {
    const AudioContextConstructor =
      window.AudioContext || window.webkitAudioContext

    if (!AudioContextConstructor) {
      throw new Error('Этот браузер не поддерживает воспроизведение звука.')
    }

    if (!context) context = new AudioContextConstructor()
    return context
  }

  async function resumeContext() {
    const audioContext = getContext()
    if (audioContext.state === 'suspended') await audioContext.resume()
    return audioContext
  }

  function playTone(frequency, duration, volume, type = 'sine', delay = 0) {
    const audioContext = getContext()
    const oscillator = audioContext.createOscillator()
    const gain = audioContext.createGain()
    const startAt = audioContext.currentTime + delay
    const peak = Math.max(0.0001, volume)

    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, startAt)
    gain.gain.setValueAtTime(0.0001, startAt)
    gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.012)
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      startAt + Math.max(0.04, duration),
    )
    oscillator.connect(gain)
    gain.connect(audioContext.destination)
    oscillator.start(startAt)
    oscillator.stop(startAt + duration + 0.02)
  }

  function playNoise(duration, volume, cutoff, delay = 0) {
    const audioContext = getContext()
    if (!noiseBuffer) {
      noiseBuffer = audioContext.createBuffer(
        1,
        audioContext.sampleRate,
        audioContext.sampleRate,
      )
      const samples = noiseBuffer.getChannelData(0)
      for (let index = 0; index < samples.length; index += 1) {
        samples[index] = Math.random() * 2 - 1
      }
    }

    const source = audioContext.createBufferSource()
    const filter = audioContext.createBiquadFilter()
    const gain = audioContext.createGain()
    const startAt = audioContext.currentTime + delay

    source.buffer = noiseBuffer
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(cutoff, startAt)
    gain.gain.setValueAtTime(Math.max(0.0001, volume), startAt)
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      startAt + Math.max(0.025, duration),
    )
    source.connect(filter)
    filter.connect(gain)
    gain.connect(audioContext.destination)
    source.start(startAt)
    source.stop(startAt + duration + 0.01)
  }

  function playBoardMove(volume) {
    playNoise(0.075, volume * 0.12, 1450)
    playTone(190, 0.07, volume * 0.2, 'triangle', 0.055)
    playNoise(0.035, volume * 0.22, 1900, 0.065)
  }

  function playCapture(volume) {
    playNoise(0.045, volume * 0.34, 1750)
    playTone(145, 0.1, volume * 0.3, 'triangle')
    playNoise(0.035, volume * 0.24, 1250, 0.055)
    playTone(245, 0.055, volume * 0.18, 'triangle', 0.06)
  }

  function playUiClick(volume) {
    playTone(680, 0.045, volume * 0.18, 'triangle')
  }

  function playMove(move, { volume, inCheck, isCheckmate, isDraw }) {
    if (move?.captured) playCapture(volume)

    if (isCheckmate) {
      playTone(620, 0.16, volume * 0.38, 'triangle')
      playTone(392, 0.32, volume * 0.42, 'triangle', 0.16)
      playTone(294, 0.48, volume * 0.44, 'triangle', 0.38)
      return
    }

    if (isDraw) {
      playTone(440, 0.2, volume * 0.3, 'sine')
      playTone(392, 0.32, volume * 0.3, 'sine', 0.2)
      return
    }

    if (inCheck) {
      playTone(880, 0.12, volume * 0.36, 'triangle')
      playTone(660, 0.16, volume * 0.32, 'triangle', 0.13)
      return
    }

    if (!move?.captured) playBoardMove(volume)
  }

  function playGameStart(volume) {
    playTone(392, 0.18, volume * 0.24, 'sine')
    playTone(494, 0.2, volume * 0.26, 'sine', 0.13)
    playTone(587, 0.24, volume * 0.28, 'sine', 0.27)
  }

  function playGameEnd(volume) {
    playTone(587, 0.18, volume * 0.25, 'sine')
    playTone(494, 0.22, volume * 0.25, 'sine', 0.16)
    playTone(392, 0.34, volume * 0.28, 'sine', 0.35)
  }

  function playJerseyKick(volume, delay = 0) {
    const audioContext = getContext()
    const oscillator = audioContext.createOscillator()
    const gain = audioContext.createGain()
    const startAt = audioContext.currentTime + delay

    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(145, startAt)
    oscillator.frequency.exponentialRampToValueAtTime(48, startAt + 0.16)
    gain.gain.setValueAtTime(Math.max(0.0001, volume * 0.38), startAt)
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      startAt + Math.max(0.18, 0.22),
    )
    oscillator.connect(gain)
    gain.connect(audioContext.destination)
    oscillator.start(startAt)
    oscillator.stop(startAt + 0.24)
  }

  function playJerseyBass(frequency, volume, delay = 0) {
    playTone(frequency, 0.16, volume * 0.16, 'sawtooth', delay)
    playTone(frequency / 2, 0.22, volume * 0.09, 'triangle', delay)
  }

  function playJerseyClap(volume, delay = 0) {
    playNoise(0.08, volume * 0.18, 3600, delay)
    playNoise(0.06, volume * 0.12, 2100, delay + 0.035)
  }

  function stopMusic() {
    if (musicTimer !== null) {
      window.clearInterval(musicTimer)
      musicTimer = null
    }
  }

  async function startMusic(volume) {
    const audioContext = await resumeContext()
    stopMusic()

    const bassNotes = [98, 98, 110, 98, 87, 87, 98, 110]
    const stabNotes = [392, 466, 523, 466, 392, 349, 392, 466]
    musicStep = 0

    function playNextNote() {
      const step = musicStep % 16
      const beat = Math.floor(step / 2)

      if ([0, 3, 6, 8, 11, 14].includes(step)) {
        playJerseyKick(volume)
      }

      if ([4, 12].includes(step)) {
        playJerseyClap(volume)
      }

      if (step % 2 === 0) {
        playJerseyBass(bassNotes[beat % bassNotes.length], volume)
      }

      if ([0, 6, 8, 14].includes(step)) {
        playTone(
          stabNotes[beat % stabNotes.length],
          0.12,
          volume * 0.09,
          'triangle',
        )
      }

      musicStep += 1
    }

    if (audioContext.state !== 'running') {
      throw new Error('Не удалось включить звук. Проверь настройки браузера.')
    }

    playNextNote()
    musicTimer = window.setInterval(playNextNote, 214)
  }

  return {
    playGameStart,
    playGameEnd,
    playMove,
    playUiClick,
    resumeContext,
    startMusic,
    stopMusic,
  }
}

export const audioEngine = createAudioEngine()
