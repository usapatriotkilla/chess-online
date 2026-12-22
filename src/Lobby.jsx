import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './supabase'
import './Lobby.css'
import BotCatalog from './BotCatalog'
import PuzzleTrainer from './PuzzleTrainer'
import {
  DEFAULT_COSMETIC_LOADOUT,
  COSMETIC_SLOTS,
  safePieceColor,
  safePieceStyle,
} from './cosmetics'
import {
  CosmeticsCollectionPage,
  CosmeticsShopPage,
} from './CosmeticsPages'
import FriendsPage from './FriendsPage'
import SettingsDialog from './SettingsDialog'
import AdminPanel from './AdminPanel'

const tabs = [
  { id: 'shop', label: 'Магазин', icon: '◈' },
  { id: 'collection', label: 'Коллекция', icon: '♞' },
  { id: 'play', label: 'Играть', icon: '⚔' },
  { id: 'clan', label: 'Клан', icon: '⚑' },
  { id: 'events', label: 'События', icon: '✦' },
]

const botPresets = [
  { name: 'Кот Ориентал', rating: 250, level: 'beginner' },
  { name: 'ВВС', rating: 500, level: 'beginner' },
  { name: 'Вендин', rating: 750, level: 'easy' },
  { name: 'Семен', rating: 1000, level: 'easy' },
  { name: 'Хлопов', rating: 1100, level: 'medium' },
  { name: 'Сафонов', rating: 1400, level: 'medium' },
  { name: 'Пастор', rating: 1700, level: 'medium' },
  { name: 'Смекта', rating: 2000, level: 'medium' },
  { name: 'Момот', rating: 2400, level: 'hard' },
  { name: 'Курбатов', rating: 2800, level: 'expert' },
]

const MAX_RATING = 3000

const ARENAS = [
  { name: 'Ледяной двор', minRating: 0, icon: '❄', theme: 'courtyard' },
  { name: 'Снежный перевал', minRating: 334, icon: '🏔', theme: 'pass' },
  { name: 'Лесная крепость', minRating: 667, icon: '🌲', theme: 'forest' },
  { name: 'Хрустальная бухта', minRating: 1000, icon: '🌊', theme: 'bay' },
  { name: 'Аметистовая долина', minRating: 1334, icon: '💎', theme: 'amethyst' },
  { name: 'Пылающий бастион', minRating: 1667, icon: '🔥', theme: 'ember' },
  { name: 'Обсидиановый замок', minRating: 2000, icon: '🏰', theme: 'obsidian' },
  { name: 'Небесная цитадель', minRating: 2334, icon: '🌌', theme: 'celestial' },
  { name: 'Королевская вершина', minRating: 2667, icon: '👑', theme: 'crown' },
]

const openings = [
  {
    id: 'none',
    label: 'Без выбранного дебюта',
    description: 'После начала партии бот выбирает ходы Stockfish.',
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
    description: 'Ответ чёрных на 1. d4 и 2. c4 — ход c6.',
  },
  {
    id: 'kings_indian',
    label: 'Староиндийская защита',
    description: 'Ответ чёрных на 1. d4 — ход Кf6; один из вариантов — g6.',
  },
]

function messageOf(error) {
  return error?.message || String(error || 'Неизвестная ошибка')
}

function formatDate(value) {
  if (!value) return 'Дата не указана'

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

export default function Lobby({
  onCreateRoom,
  onJoinRoom,
  onInviteFriend,
  onStartBot,
  onStartLocal,
  botLevel,
  setBotLevel,
  engineReady,
  botThinking,
  roomInput,
  setRoomInput,
  roomError,
  profile,
  profileLoading,
  profileError,
  onLogout,
  onProfileUpdate,
  botProfile,
  onBotProfileChange,
  onCosmeticLoadoutChange,
  audioSettings,
  audioError,
  onAudioSettingsChange,
  onPuzzleMoveAudio,
}) {
  const [activeTab, setActiveTab] = useState('play')
  const [playMode, setPlayMode] = useState('menu')
  const [profileOpen, setProfileOpen] = useState(false)
  const [arenaPathOpen, setArenaPathOpen] = useState(false)
  const [friendsOpen, setFriendsOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [profileMatches, setProfileMatches] = useState([])
  const [profileMatchesLoading, setProfileMatchesLoading] = useState(false)
  const [profileMatchesError, setProfileMatchesError] = useState('')
  const [botColorChoice, setBotColorChoice] = useState('w')
  const [userId, setUserId] = useState(null)
  const [incomingFriendRequests, setIncomingFriendRequests] = useState([])
  const [incomingGameInvites, setIncomingGameInvites] = useState([])
  const [socialNotificationOpen, setSocialNotificationOpen] =
    useState(false)
  const [socialBusyId, setSocialBusyId] = useState('')
  const [socialNotice, setSocialNotice] = useState('')
  const [socialError, setSocialError] = useState('')
  const socialRefreshInFlightRef = useRef(false)
  const seenSocialNotificationIdsRef = useRef(new Set())
  const [adminStatus, setAdminStatus] = useState({
    userId: null,
    isAdmin: false,
    error: '',
  })
  const [adminPanelOpen, setAdminPanelOpen] = useState(false)

  const [botDraft, setBotDraft] = useState({
    name: 'Кот Ориентал',
    rating: 250,
    opening: 'none',
  })
  const [botSettingsLoading, setBotSettingsLoading] = useState(true)
  const [botSaving, setBotSaving] = useState(false)
  const [botNotice, setBotNotice] = useState('')

  async function refreshSocialNotifications() {
    if (socialRefreshInFlightRef.current) return
    socialRefreshInFlightRef.current = true

    try {
      const { data, error } = await supabase.rpc(
        'get_chess_social_state',
      )

      if (error) throw error
      setIncomingFriendRequests(data?.incoming_requests || [])
      setIncomingGameInvites(data?.incoming_invites || [])
      setSocialError('')
    } catch (loadError) {
      setSocialError(messageOf(loadError))
    } finally {
      socialRefreshInFlightRef.current = false
    }
  }

  async function respondToFriendRequest(request, accept) {
    setSocialBusyId(request.request_id)
    setSocialNotice('')
    setSocialError('')

    try {
      const { error } = await supabase.rpc(
        'respond_chess_friend_request',
        {
          p_request_id: request.request_id,
          p_accept: accept,
        },
      )

      if (error) throw error
      setSocialNotice(
        accept
          ? `${request.username} теперь в друзьях.`
          : 'Запрос в друзья отклонён.',
      )
      await refreshSocialNotifications()
    } catch (responseError) {
      setSocialError(messageOf(responseError))
    } finally {
      setSocialBusyId('')
    }
  }

  async function respondToGameInvite(invite, accept) {
    setSocialBusyId(invite.invite_id)
    setSocialNotice('')
    setSocialError('')

    try {
      const { data, error } = await supabase.rpc(
        'respond_chess_game_invite',
        {
          p_invite_id: invite.invite_id,
          p_accept: accept,
        },
      )

      if (error) throw error

      if (accept) {
        if (!data?.room_code) {
          throw new Error('В ответе сервера отсутствует код комнаты.')
        }
        onJoinRoom(data.room_code)
      } else {
        setSocialNotice('Приглашение в игру отклонено.')
        await refreshSocialNotifications()
      }
    } catch (responseError) {
      setSocialError(messageOf(responseError))
    } finally {
      setSocialBusyId('')
    }
  }

  const [cosmetics, setCosmetics] = useState([])
  const [inventory, setInventory] = useState([])
  const [equippedItems, setEquippedItems] = useState([])
  const [pieceStyle, setPieceStyle] = useState('classic')
  const [pieceColor, setPieceColor] = useState('classic')
  const [shopLoading, setShopLoading] = useState(false)
  const [shopError, setShopError] = useState('')
  const [shopNotice, setShopNotice] = useState('')
  const [shopReward, setShopReward] = useState(null)
  const [busyChestId, setBusyChestId] = useState('')
  const [busyCosmeticId, setBusyCosmeticId] = useState('')

  const [clan, setClan] = useState(null)
  const [clanMembers, setClanMembers] = useState([])
  const [clanMessages, setClanMessages] = useState([])
  const [clanLoading, setClanLoading] = useState(false)
  const [clanBusy, setClanBusy] = useState(false)
  const [clanError, setClanError] = useState('')
  const [clanNotice, setClanNotice] = useState('')
  const [clanName, setClanName] = useState('')
  const [clanTag, setClanTag] = useState('')
  const [clanSearchInput, setClanSearchInput] = useState('')
  const [clanSearchQuery, setClanSearchQuery] = useState('')
  const [clanDirectory, setClanDirectory] = useState([])
  const [clanDirectoryLoading, setClanDirectoryLoading] = useState(false)
  const [clanDirectoryError, setClanDirectoryError] = useState('')
  const [messageDraft, setMessageDraft] = useState('')
  const [clanReload, setClanReload] = useState(0)

  const [tournaments, setTournaments] = useState([])
  const [tournamentsLoading, setTournamentsLoading] = useState(false)
  const [tournamentsError, setTournamentsError] = useState('')
  const [tournamentsNotice, setTournamentsNotice] = useState('')
  const [joiningTournament, setJoiningTournament] = useState('')
  const [arenaRewards, setArenaRewards] = useState([])
  const [claimedArenaRewardIds, setClaimedArenaRewardIds] = useState(
    () => new Set(),
  )
  const [ratingMilestones, setRatingMilestones] = useState([])
  const [claimedRatingMilestones, setClaimedRatingMilestones] = useState(
    () => new Set(),
  )
  const [seasonEvents, setSeasonEvents] = useState([])
  const [claimedEventIds, setClaimedEventIds] = useState(() => new Set())
  const [progressLoading, setProgressLoading] = useState(false)
  const [progressError, setProgressError] = useState('')
  const [progressNotice, setProgressNotice] = useState('')
  const [busyProgressId, setBusyProgressId] = useState('')

  const [puzzles, setPuzzles] = useState([])
  const [solvedPuzzleIds, setSolvedPuzzleIds] = useState(() => new Set())
  const [selectedPuzzleId, setSelectedPuzzleId] = useState('')
  const [puzzlesLoading, setPuzzlesLoading] = useState(false)
  const [puzzleBusy, setPuzzleBusy] = useState(false)
  const [puzzleError, setPuzzleError] = useState('')
  const [puzzleNotice, setPuzzleNotice] = useState('')

  const botProfileChangeRef = useRef(onBotProfileChange)

  useEffect(() => {
    botProfileChangeRef.current = onBotProfileChange
  }, [onBotProfileChange])

  const isChessAdmin =
    adminStatus.userId === userId && adminStatus.isAdmin
  const adminAccessError =
    adminStatus.userId === userId ? adminStatus.error : ''

  useEffect(() => {
    if (!userId) return undefined

    let active = true

    async function checkAdminAccess() {
      try {
        const { data, error } = await supabase.rpc('is_chess_admin')
        if (error) throw error
        if (active) {
          setAdminStatus({
            userId,
            isAdmin: data === true,
            error: '',
          })
        }
      } catch (error) {
        if (active) {
          setAdminStatus({
            userId,
            isAdmin: false,
            error: messageOf(error),
          })
        }
      }
    }

    checkAdminAccess()

    return () => {
      active = false
    }
  }, [userId])

  function syncAccountEconomy({ coins, rating }) {
    const updates = {}

    if (coins !== undefined && coins !== null && Number.isFinite(Number(coins))) {
      updates.coins = Number(coins)
    }

    if (rating !== undefined && rating !== null && Number.isFinite(Number(rating))) {
      updates.rating = Number(rating)
    }

    if (Object.keys(updates).length) onProfileUpdate?.(updates)
  }

  useEffect(() => {
    if (!profileOpen || !userId) return undefined

    let active = true

    async function loadProfileMatches() {
      setProfileMatchesLoading(true)
      setProfileMatchesError('')

      try {
        const matches = []
        let offset = 0
        const pageSize = 1000

        while (true) {
          const { data, error } = await supabase
            .from('chess_matches')
            .select(
              'id, white_player, black_player, result, white_rating_before, black_rating_before, white_rating_after, black_rating_after, white_rating_delta, black_rating_delta, time_control, completed_at',
            )
            .or(`white_player.eq.${userId},black_player.eq.${userId}`)
            .order('completed_at', { ascending: false })
            .range(offset, offset + pageSize - 1)

          if (error) throw error

          matches.push(...(data || []))
          if (!data || data.length < pageSize) break
          offset += pageSize
        }

        if (active) setProfileMatches(matches)
      } catch (error) {
        if (active) {
          setProfileMatchesError(messageOf(error))
          setProfileMatches([])
        }
      } finally {
        if (active) setProfileMatchesLoading(false)
      }
    }

    loadProfileMatches()

    return () => {
      active = false
    }
  }, [profileOpen, userId])

  useEffect(() => {
    if (!userId) return undefined

    const initialTimer = window.setTimeout(refreshSocialNotifications, 0)
    const timer = window.setInterval(refreshSocialNotifications, 7000)
    return () => {
      window.clearTimeout(initialTimer)
      window.clearInterval(timer)
    }
  }, [userId])

  useEffect(() => {
    const notificationIds = [
      ...incomingFriendRequests.map((request) => request.request_id),
      ...incomingGameInvites.map((invite) => invite.invite_id),
    ]
    const hasNewNotification = notificationIds.some(
      (id) => !seenSocialNotificationIdsRef.current.has(id),
    )

    if (hasNewNotification) setSocialNotificationOpen(true)
    seenSocialNotificationIdsRef.current = new Set(notificationIds)
  }, [incomingFriendRequests, incomingGameInvites])

  useEffect(() => {
    if (!profileOpen) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape') setProfileOpen(false)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [profileOpen])

  useEffect(() => {
    let active = true

    async function loadAccountAndBotSettings() {
      setBotSettingsLoading(true)
      setBotNotice('')

      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser()

        if (userError) throw userError
        if (!active) return

        if (!user) {
          setUserId(null)
          setBotSettingsLoading(false)
          return
        }

        setUserId(user.id)

        const { data, error } = await supabase
          .from('user_settings')
          .select('bot_name, bot_level, bot_rating, bot_opening')
          .eq('user_id', user.id)
          .maybeSingle()

        if (error) throw error
        if (!active) return

        const savedProfile = data
          ? {
              name: data.bot_name,
              rating: data.bot_rating,
              opening: data.bot_opening,
            }
          : {
              name: 'Кот Ориентал',
              rating: 250,
              opening: 'none',
            }

        setBotDraft(savedProfile)
        setBotLevel(data?.bot_level || 'beginner')
      } catch (error) {
        if (active) {
          setBotNotice(`Не удалось загрузить настройки бота: ${messageOf(error)}`)
        }
      } finally {
        if (active) setBotSettingsLoading(false)
      }
    }

    loadAccountAndBotSettings()

    return () => {
      active = false
    }
  }, [setBotLevel])

  useEffect(() => {
    if (!userId) return undefined

    let active = true

    async function loadCosmetics() {
      setShopLoading(true)
      setShopError('')
      setShopNotice('')

      try {
        const [catalogResult, inventoryResult, equippedResult] =
          await Promise.all([
            supabase
              .from('chess_cosmetics')
              .select('id, name, slot, rarity, description, style_key, is_event')
              .eq('is_active', true)
              .order('slot', { ascending: true })
              .order('rarity', { ascending: true }),
            supabase
              .from('chess_user_inventory')
              .select('cosmetic_id, acquired_at'),
            supabase
              .from('chess_user_loadout')
              .select('slot, cosmetic_id'),
          ])

        if (!active) return

        const firstError =
          catalogResult.error ||
          inventoryResult.error ||
          equippedResult.error

        if (firstError) throw firstError

        setCosmetics(catalogResult.data || [])
        setInventory(inventoryResult.data || [])
        setEquippedItems(equippedResult.data || [])
        const equipped = equippedResult.data || []
        const catalog = catalogResult.data || []
        const styles = Object.fromEntries(
          COSMETIC_SLOTS.map((slot) => {
            const equippedItem = equipped.find((item) => item.slot === slot.id)
            const cosmetic = catalog.find(
              (item) => item.id === equippedItem?.cosmetic_id,
            )
            return [slot.id, cosmetic?.style_key || 'classic']
          }),
        )
        const equippedPieceStyle =
          catalog.find(
            (item) =>
              item.id ===
              equipped.find((item) => item.slot === 'style')?.cosmetic_id,
          )?.style_key || 'classic'
        const equippedPieceColor =
          catalog.find(
            (item) =>
              item.id ===
              equipped.find((item) => item.slot === 'color')?.cosmetic_id,
          )?.style_key || 'classic'

        setPieceStyle(safePieceStyle(equippedPieceStyle))
        setPieceColor(safePieceColor(equippedPieceColor))
        onCosmeticLoadoutChange?.({
          ...styles,
          pieceStyle: equippedPieceStyle,
          pieceColor: equippedPieceColor,
        })
      } catch (error) {
        if (active) {
          const errorMessage = messageOf(error)
          setShopError(
            /chess_cosmetics|chess_user_inventory|chess_user_loadout|chess_chests|open_chess_chest|schema cache/i.test(
              errorMessage,
            )
              ? `Система коллекции ещё не установлена в Supabase. Примени миграции из supabase/migrations, включая 202612220005_chess_style_color_rewards.sql. (${errorMessage})`
              : errorMessage,
          )
        }
      } finally {
        if (active) setShopLoading(false)
      }
    }

    loadCosmetics()

    return () => {
      active = false
    }
  }, [
    userId,
    onCosmeticLoadoutChange,
  ])

  const loadoutBySlot = useMemo(
    () =>
      Object.fromEntries(
        equippedItems.map((item) => [item.slot, item.cosmetic_id]),
      ),
    [equippedItems],
  )

  async function openCosmeticChest(chest) {
    setShopError('')
    setShopNotice('')
    setShopReward(null)
    setBusyChestId(chest.id)

    try {
      const { data, error } = await supabase.rpc('open_chess_chest', {
        p_chest_id: chest.id,
      })

      if (error) throw error

      if (Number.isFinite(Number(data?.coins))) {
        syncAccountEconomy({ coins: Number(data.coins) })
      }

      const item = data?.item
      if (!item?.id) {
        throw new Error('Сервер не вернул предмет из сундука.')
      }

      if (!data.duplicate) {
        setInventory((current) =>
          current.some((entry) => entry.cosmetic_id === item.id)
            ? current
            : [
                ...current,
                {
                  cosmetic_id: item.id,
                  acquired_at: new Date().toISOString(),
                },
              ],
        )
      }

      setShopReward({
        chestId: chest.id,
        item,
        duplicate: Boolean(data.duplicate),
        bonusCoins: Number(data.bonus_coins) || 0,
      })
      setShopNotice(
        data.duplicate
          ? `Дубликат «${item.name}» обменян на ${Number(data.bonus_coins) || 0} монет.`
          : `Новый предмет «${item.name}» добавлен в коллекцию.`,
      )
    } catch (error) {
      setShopError(messageOf(error))
    } finally {
      setBusyChestId('')
    }
  }

  async function equipCosmetic(item) {
    setShopError('')
    setShopNotice('')
    setBusyCosmeticId(item.id)

    try {
      const { error } = await supabase.rpc('equip_chess_cosmetic', {
        p_cosmetic_id: item.id,
      })

      if (error) throw error

      const nextEquippedItems = [
        ...equippedItems.filter((entry) => entry.slot !== item.slot),
        { slot: item.slot, cosmetic_id: item.id },
      ]

      setEquippedItems(nextEquippedItems)
      const nextPieceStyle =
        item.slot === 'style' ? safePieceStyle(item.style_key) : pieceStyle
      const nextPieceColor =
        item.slot === 'color' ? safePieceColor(item.style_key) : pieceColor

      if (item.slot === 'style') setPieceStyle(nextPieceStyle)
      if (item.slot === 'color') setPieceColor(nextPieceColor)

      onCosmeticLoadoutChange?.({
        ...DEFAULT_COSMETIC_LOADOUT,
        ...Object.fromEntries(
          nextEquippedItems.map((entry) => {
            const equippedCosmetic =
              cosmetics.find(
                (cosmetic) => cosmetic.id === entry.cosmetic_id,
              )
            return [entry.slot, equippedCosmetic?.style_key || 'classic']
          }),
        ),
        pieceStyle: nextPieceStyle,
        pieceColor: nextPieceColor,
      })

      setShopNotice(`«${item.name}» теперь выбрано.`)
    } catch (error) {
      setShopError(messageOf(error))
    } finally {
      setBusyCosmeticId('')
    }
  }

  function chooseBotPreset(preset) {
    const nextProfile = {
      name: preset.name,
      rating: preset.rating,
      opening: 'none',
    }

    setBotDraft(nextProfile)
    setBotLevel(preset.level)
    botProfileChangeRef.current?.(nextProfile)
    setBotNotice(
      `Выбран соперник «${preset.name}». Рейтинг — ориентировочный.`,
    )
  }

  async function saveBotSettings() {
    const cleanName = botDraft.name.trim()
    const rating = Number(botDraft.rating)
    const preset = botPresets.find((item) => item.rating === rating)

    setBotNotice('')

    if (cleanName.length < 2 || cleanName.length > 20) {
      setBotNotice('Имя бота должно быть длиной от 2 до 20 символов.')
      return
    }

    if (!preset) {
      setBotNotice('Выбери один из доступных примерных уровней.')
      return
    }

    if (!userId) {
      setBotNotice('Не удалось определить аккаунт. Перезайди в игру.')
      return
    }

    setBotSaving(true)

    const nextProfile = {
      name: cleanName,
      rating,
      opening: botDraft.opening,
    }

    try {
      const { error } = await supabase.from('user_settings').upsert(
        {
          user_id: userId,
          bot_name: nextProfile.name,
          bot_level: preset.level,
          bot_rating: nextProfile.rating,
          bot_opening: nextProfile.opening,
        },
        { onConflict: 'user_id' },
      )

      if (error) throw error

      setBotDraft(nextProfile)
      setBotLevel(preset.level)
      botProfileChangeRef.current?.(nextProfile)
      setBotNotice('Настройки бота сохранены в аккаунте.')
    } catch (error) {
      setBotNotice(`Не удалось сохранить настройки: ${messageOf(error)}`)
    } finally {
      setBotSaving(false)
    }
  }

  useEffect(() => {
    if (activeTab !== 'clan') return undefined

    let active = true

    async function loadClan() {
      setClanLoading(true)
      setClanError('')

      try {
        if (!userId) {
          setClan(null)
          setClanMembers([])
          setClanMessages([])
          return
        }

        const { data: membership, error: membershipError } = await supabase
          .from('clan_members')
          .select('clan_id, role')
          .eq('user_id', userId)
          .maybeSingle()

        if (membershipError) throw membershipError
        if (!active) return

        if (!membership) {
          setClan(null)
          setClanMembers([])
          setClanMessages([])
          return
        }

        const [clanResult, membersResult, messagesResult] = await Promise.all([
          supabase
            .from('clans')
            .select('id, name, tag, owner_id, created_at')
            .eq('id', membership.clan_id)
            .single(),
          supabase
            .from('clan_members')
            .select('user_id, username, role, joined_at')
            .eq('clan_id', membership.clan_id)
            .order('joined_at', { ascending: true }),
          supabase
            .from('clan_messages')
            .select('id, user_id, username, content, created_at')
            .eq('clan_id', membership.clan_id)
            .order('created_at', { ascending: true })
            .limit(80),
        ])

        const dataError =
          clanResult.error || membersResult.error || messagesResult.error

        if (dataError) throw dataError
        if (!active) return

        const { data: clanStats, error: clanStatsError } = await supabase.rpc(
          'list_public_chess_clans',
          {
            p_query: clanResult.data.tag,
            p_limit: 10,
          },
        )

        if (clanStatsError) throw clanStatsError
        if (!active) return

        const publicStats = clanStats?.find(
          (item) => item.id === clanResult.data.id,
        )

        setClan({
          ...clanResult.data,
          member_count: publicStats?.member_count ?? membersResult.data?.length ?? 0,
          total_rating: publicStats?.total_rating ?? 0,
        })
        setClanMembers(membersResult.data || [])
        setClanMessages(messagesResult.data || [])
      } catch (error) {
        if (active) setClanError(messageOf(error))
      } finally {
        if (active) setClanLoading(false)
      }
    }

    loadClan()

    return () => {
      active = false
    }
  }, [activeTab, userId, clanReload])

  useEffect(() => {
    if (activeTab !== 'clan' || clanLoading || clan) return undefined

    let active = true
    setClanDirectoryLoading(true)
    setClanDirectoryError('')

    async function loadClanDirectory() {
      try {
        const { data, error } = await supabase.rpc(
          'list_public_chess_clans',
          {
            p_query: clanSearchQuery,
            p_limit: 30,
          },
        )

        if (error) throw error
        if (active) setClanDirectory(data || [])
      } catch (error) {
        if (active) setClanDirectoryError(messageOf(error))
      } finally {
        if (active) setClanDirectoryLoading(false)
      }
    }

    loadClanDirectory()

    return () => {
      active = false
    }
  }, [activeTab, clan, clanLoading, clanSearchQuery, clanReload])

  useEffect(() => {
    if (activeTab !== 'clan' || !clan?.id) return undefined

    let active = true

    async function refreshMessages() {
      const { data, error } = await supabase
        .from('clan_messages')
        .select('id, user_id, username, content, created_at')
        .eq('clan_id', clan.id)
        .order('created_at', { ascending: true })
        .limit(80)

      if (active && !error) setClanMessages(data || [])
    }

    const timer = window.setInterval(refreshMessages, 4000)

    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [activeTab, clan?.id])

  async function createClan(event) {
    event.preventDefault()
    setClanError('')
    setClanNotice('')
    setClanBusy(true)

    try {
      const { error } = await supabase.rpc('create_clan', {
        p_name: clanName.trim(),
        p_tag: clanTag.trim().toUpperCase(),
      })

      if (error) throw error

      setClanName('')
      setClanTag('')
      setClanNotice('Клан создан.')
      setClanReload((value) => value + 1)
    } catch (error) {
      setClanError(messageOf(error))
    } finally {
      setClanBusy(false)
    }
  }

  async function joinClanByTag(tag) {
    setClanError('')
    setClanNotice('')
    setClanBusy(true)

    try {
      const { error } = await supabase.rpc('join_clan', {
        p_tag: tag.trim().toUpperCase(),
      })

      if (error) throw error

      setClanNotice('Ты вступил в клан.')
      setClanReload((value) => value + 1)
    } catch (error) {
      setClanError(messageOf(error))
    } finally {
      setClanBusy(false)
    }
  }

  function searchClans(event) {
    event.preventDefault()
    setClanSearchQuery(clanSearchInput.trim())
  }

  async function sendClanMessage(event) {
    event.preventDefault()

    const cleanMessage = messageDraft.trim()
    if (!cleanMessage || !clan?.id || clanBusy) return

    setClanError('')
    setClanBusy(true)

    try {
      const { error } = await supabase.from('clan_messages').insert({
        clan_id: clan.id,
        content: cleanMessage,
      })

      if (error) throw error

      setMessageDraft('')
      setClanReload((value) => value + 1)
    } catch (error) {
      setClanError(messageOf(error))
    } finally {
      setClanBusy(false)
    }
  }

  useEffect(() => {
    if (activeTab !== 'play' && activeTab !== 'events') return undefined

    let active = true

    async function loadProgress() {
      setProgressLoading(true)
      setProgressError('')

      try {
        const [rewardsResult, eventsResult, milestonesResult] =
          await Promise.all([
            supabase
              .from('chess_arena_rewards')
              .select(
                'id, arena_name, min_rating, title, description, reward_coins, cosmetic_id',
              )
              .eq('is_active', true)
              .order('min_rating', { ascending: true }),
            supabase
              .from('chess_season_events')
              .select(
                'id, title, description, required_puzzles, reward_coins, cosmetic_id, starts_at, ends_at',
              )
              .eq('is_active', true)
              .order('ends_at', { ascending: true }),
            supabase
              .from('chess_rating_milestones')
              .select('rating_threshold, reward_coins')
              .order('rating_threshold', { ascending: true }),
          ])

        if (rewardsResult.error) throw rewardsResult.error
        if (eventsResult.error) throw eventsResult.error
        if (milestonesResult.error) throw milestonesResult.error
        if (!active) return

        let arenaClaims = []
        let eventClaims = []
        let milestoneClaims = []

        if (userId) {
          const [
            arenaClaimsResult,
            eventClaimsResult,
            milestoneClaimsResult,
          ] = await Promise.all([
            supabase
              .from('chess_user_arena_rewards')
              .select('reward_id')
              .eq('user_id', userId),
            supabase
              .from('chess_user_event_claims')
              .select('event_id')
              .eq('user_id', userId),
            supabase
              .from('chess_user_rating_milestones')
              .select('rating_threshold')
              .eq('user_id', userId),
          ])

          if (arenaClaimsResult.error) throw arenaClaimsResult.error
          if (eventClaimsResult.error) throw eventClaimsResult.error
          if (milestoneClaimsResult.error) throw milestoneClaimsResult.error
          if (!active) return
          arenaClaims = arenaClaimsResult.data || []
          eventClaims = eventClaimsResult.data || []
          milestoneClaims = milestoneClaimsResult.data || []
        }

        setArenaRewards(rewardsResult.data || [])
        setRatingMilestones(milestonesResult.data || [])
        setSeasonEvents(eventsResult.data || [])
        setClaimedArenaRewardIds(
          new Set(arenaClaims.map((claim) => claim.reward_id)),
        )
        setClaimedRatingMilestones(
          new Set(
            milestoneClaims.map((claim) => claim.rating_threshold),
          ),
        )
        setClaimedEventIds(new Set(eventClaims.map((claim) => claim.event_id)))
      } catch (error) {
        if (active) {
          const errorMessage = messageOf(error)
          setProgressError(
            /chess_arena_rewards|chess_season_events|chess_user_arena_rewards|chess_user_event_claims|chess_rating_milestones|chess_user_rating_milestones|schema cache/i.test(
              errorMessage,
            )
              ? `Система экономики и аренных наград ещё не установлена. Примени миграции supabase/migrations/202612210002_social_arena_events.sql и supabase/migrations/202612210004_economy_admin_controls.sql. (${errorMessage})`
              : errorMessage,
          )
        }
      } finally {
        if (active) setProgressLoading(false)
      }
    }

    loadProgress()

    return () => {
      active = false
    }
  }, [activeTab, userId])

  useEffect(() => {
    if (activeTab !== 'events') return undefined

    let active = true

    async function loadTournaments() {
      setTournamentsLoading(true)
      setTournamentsError('')
      setTournamentsNotice('')

      try {
        const { data: events, error: eventsError } = await supabase
          .from('tournaments')
          .select('id, title, description, starts_at, status, max_players')
          .order('starts_at', { ascending: true })

        if (eventsError) throw eventsError
        if (!active) return

        const eventIds = (events || []).map((event) => event.id)

        if (eventIds.length === 0) {
          setTournaments([])
          return
        }

        const { data: entries, error: entriesError } = await supabase
          .from('tournament_entries')
          .select('tournament_id, user_id')
          .in('tournament_id', eventIds)

        if (entriesError) throw entriesError
        if (!active) return

        const allEntries = entries || []

        setTournaments(
          (events || []).map((event) => {
            const eventEntries = allEntries.filter(
              (entry) => entry.tournament_id === event.id,
            )

            return {
              ...event,
              participantCount: eventEntries.length,
              joined: eventEntries.some((entry) => entry.user_id === userId),
            }
          }),
        )
      } catch (error) {
        if (active) setTournamentsError(messageOf(error))
      } finally {
        if (active) setTournamentsLoading(false)
      }
    }

    loadTournaments()

    return () => {
      active = false
    }
  }, [activeTab, userId])

  async function claimArenaReward(reward) {
    setBusyProgressId(reward.id)
    setProgressError('')
    setProgressNotice('')

    try {
      const { data, error } = await supabase.rpc(
        'claim_chess_arena_reward',
        { p_reward_id: reward.id },
      )

      if (error) throw error
      if (!data || !Number.isFinite(Number(data.coins))) {
        throw new Error('Сервер не вернул баланс после получения награды.')
      }

      syncAccountEconomy({ coins: Number(data.coins) })
      setClaimedArenaRewardIds((current) => new Set([...current, reward.id]))

      if (data.cosmetic_id && !data.cosmetic_duplicate) {
        setInventory((current) =>
          current.some((item) => item.cosmetic_id === data.cosmetic_id)
            ? current
            : [
                ...current,
                {
                  cosmetic_id: data.cosmetic_id,
                  acquired_at: new Date().toISOString(),
                },
              ],
        )
      }

      const cosmeticName = cosmetics.find(
        (item) => item.id === data.cosmetic_id,
      )?.name
      const cosmeticNotice = data.cosmetic_id
        ? data.cosmetic_duplicate
          ? ' (предмет уже был в коллекции)'
          : ` и предмет «${cosmeticName || 'новый предмет'}»`
        : ''
      setProgressNotice(
        data.already_claimed
          ? 'Эта награда уже получена.'
          : `Награда «${reward.title}» получена: +${reward.reward_coins} монет${cosmeticNotice}.`,
      )
    } catch (error) {
      setProgressError(messageOf(error))
    } finally {
      setBusyProgressId('')
    }
  }

  async function claimSeasonEvent(eventItem) {
    setBusyProgressId(eventItem.id)
    setProgressError('')
    setProgressNotice('')

    try {
      const { data, error } = await supabase.rpc(
        'claim_chess_season_event',
        { p_event_id: eventItem.id },
      )

      if (error) throw error
      if (!data || !Number.isFinite(Number(data.coins))) {
        throw new Error('Сервер не вернул баланс после получения награды.')
      }

      syncAccountEconomy({ coins: Number(data.coins) })
      setClaimedEventIds((current) => new Set([...current, eventItem.id]))

      if (data.cosmetic_id && !data.cosmetic_duplicate) {
        setInventory((current) =>
          current.some((item) => item.cosmetic_id === data.cosmetic_id)
            ? current
            : [
                ...current,
                {
                  cosmetic_id: data.cosmetic_id,
                  acquired_at: new Date().toISOString(),
                },
              ],
        )
      }

      const cosmeticName = cosmetics.find(
        (item) => item.id === data.cosmetic_id,
      )?.name
      const cosmeticNotice = data.cosmetic_id
        ? data.cosmetic_duplicate
          ? ' (предмет уже был в коллекции)'
          : ` и предмет «${cosmeticName || 'новый предмет'}»`
        : ''
      setProgressNotice(
        data.already_claimed
          ? 'Награда этого события уже получена.'
          : `Награда события получена: +${eventItem.reward_coins} монет${cosmeticNotice}.`,
      )
    } catch (error) {
      setProgressError(messageOf(error))
    } finally {
      setBusyProgressId('')
    }
  }

  async function joinTournament(tournament) {
    setJoiningTournament(tournament.id)
    setTournamentsError('')
    setTournamentsNotice('')

    try {
      const { data, error } = await supabase.rpc('join_tournament', {
        p_tournament_id: tournament.id,
      })

      if (error) throw error

      setTournaments((current) =>
        current.map((item) =>
          item.id === tournament.id
            ? {
                ...item,
                joined: true,
                participantCount:
                  Number(data?.participants) || item.participantCount + 1,
              }
            : item,
        ),
      )

      setTournamentsNotice(
        data?.already_joined
          ? 'Ты уже записан на этот турнир.'
          : 'Регистрация прошла успешно.',
      )
    } catch (error) {
      setTournamentsError(messageOf(error))
    } finally {
      setJoiningTournament('')
    }
  }

  useEffect(() => {
    if (
      activeTab !== 'tasks' &&
      activeTab !== 'events' &&
      !(activeTab === 'play' && playMode === 'tasks')
    ) {
      return undefined
    }

    let active = true

    async function loadPuzzles() {
      setPuzzlesLoading(true)
      setPuzzleError('')
      setPuzzleNotice('')

      try {
        const { data: puzzleRows, error: puzzleLoadError } = await supabase
          .from('puzzles')
          .select('id, title, difficulty, fen, explanation, reward_coins')
          .eq('is_active', true)
          .neq('id', 'winter-mate-1')
          .order('difficulty', { ascending: true })

        if (puzzleLoadError) throw puzzleLoadError
        if (!active) return

        let solvedRows = []

        if (userId) {
          const { data, error } = await supabase
            .from('user_puzzle_solves')
            .select('puzzle_id')

          if (error) throw error
          solvedRows = data || []
        }

        if (!active) return

        const rows = puzzleRows || []

        setPuzzles(rows)
        setSolvedPuzzleIds(new Set(solvedRows.map((row) => row.puzzle_id)))
        setSelectedPuzzleId((current) =>
          rows.some((row) => row.id === current) ? current : (rows[0]?.id ?? ''),
        )
      } catch (error) {
        if (active) setPuzzleError(messageOf(error))
      } finally {
        if (active) setPuzzlesLoading(false)
      }
    }

    loadPuzzles()

    return () => {
      active = false
    }
  }, [activeTab, playMode, userId])

  async function submitPuzzleSolutionForTrainer(puzzleId, moves) {
    if (!Array.isArray(moves) || moves.length === 0) {
      throw new Error('В комбинации нет ходов для проверки.')
    }

    setPuzzleBusy(true)
    setPuzzleError('')

    try {
      const { data, error } = await supabase.rpc(
        'submit_puzzle_solution',
        {
          p_puzzle_id: puzzleId,
          p_moves: moves,
        },
      )

      if (error) throw error

      if (
        data?.correct === true &&
        data.coins !== null &&
        data.coins !== undefined &&
        Number.isFinite(Number(data.coins))
      ) {
        syncAccountEconomy({ coins: Number(data.coins) })
      }

      return data
    } finally {
      setPuzzleBusy(false)
    }
  }

  const username = profileLoading
    ? 'Загрузка…'
    : (profile?.username ?? 'Игрок')

  const rating = profileLoading
    ? '…'
    : (profile?.rating ?? 500)

  const numericRating = Number(rating)
  const currentRating = Number.isFinite(numericRating)
    ? Math.min(MAX_RATING, Math.max(0, numericRating))
    : 500
  const currentArenaIndex = Math.max(
    0,
    ARENAS.findIndex(
      (arena, index) =>
        currentRating >= arena.minRating &&
        (!ARENAS[index + 1] || currentRating < ARENAS[index + 1].minRating),
    ),
  )
  const currentArena = ARENAS[currentArenaIndex]
  const nextArena = ARENAS[currentArenaIndex + 1]
  const readyArenaReward = arenaRewards.find(
    (reward) =>
      currentRating >= reward.min_rating &&
      !claimedArenaRewardIds.has(reward.id),
  )
  const arenaProgress = nextArena
    ? Math.min(
        100,
        Math.max(
          0,
          ((currentRating - currentArena.minRating) /
            (nextArena.minRating - currentArena.minRating)) *
            100,
        ),
      )
    : 100

  const profileStats = useMemo(() => {
    const stats = {
      played: profileMatches.length,
      wins: 0,
      draws: 0,
      losses: 0,
      ratingDelta: 0,
      recent: [],
    }

    profileMatches.forEach((match, index) => {
      const isWhite = match.white_player === userId
      const result =
        match.result === 'draw'
          ? 'draw'
          : (match.result === 'white_win') === isWhite
            ? 'win'
            : 'loss'

      if (result === 'win') stats.wins += 1
      else if (result === 'draw') stats.draws += 1
      else stats.losses += 1

      stats.ratingDelta += Number(
        isWhite ? match.white_rating_delta : match.black_rating_delta,
      ) || 0

      if (index < 5) stats.recent.push({ ...match, result })
    })

    return stats
  }, [profileMatches, userId])

  const coins = profileLoading
    ? '…'
    : Number(profile?.coins ?? 1000).toLocaleString('ru-RU')

  const openingInfo =
    openings.find((opening) => opening.id === botDraft.opening) ||
    openings[0]

  const displayBotName =
    botProfile?.name || botDraft.name || 'Кот Ориентал'

  function renderPlayPage() {
    const currentPreset =
      botPresets.find(
        (preset) => preset.rating === Number(botDraft.rating),
      ) || botPresets[0]

    const draftBotName = botDraft.name?.trim() || displayBotName

    function renderSubpageHeading(eyebrow, title, description) {
      return (
        <div className="hub-play-subpage-heading">
          <button
            className="hub-play-back"
            type="button"
            onClick={() => setPlayMode('menu')}
          >
            ← Все режимы
          </button>

          <div>
            <span className="hub-eyebrow">{eyebrow}</span>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
        </div>
      )
    }

    function startBotFromDraft() {
      const cleanName = botDraft.name.trim()
      const rating = Number(botDraft.rating)
      const preset = botPresets.find((item) => item.rating === rating)

      if (!engineReady || botThinking || botSettingsLoading || botSaving) return

      if (cleanName.length < 2 || cleanName.length > 20) {
        setBotNotice('Имя бота должно быть длиной от 2 до 20 символов.')
        return
      }

      if (!preset) {
        setBotNotice('Выбери один из доступных примерных уровней.')
        return
      }

      const nextProfile = {
        name: cleanName,
        rating,
        opening: botDraft.opening,
      }

      setBotDraft(nextProfile)
      setBotLevel(preset.level)
      botProfileChangeRef.current?.(nextProfile)
      setBotNotice('')
      onStartBot?.(botColorChoice)
    }

    if (playMode === 'friend') {
      return (
        <>
          {renderSubpageHeading(
            'ОНЛАЙН · ДРУЗЬЯ',
            'Играть с другом',
            'Создай комнату или введи код, который прислал друг.',
          )}

          <section className="hub-friend-feature">
            <div className="hub-feature-copy">
              <span className="hub-feature-label">СОЗДАТЬ КОМНАТУ</span>
              <h3>Позови друга на партию</h3>
              <p>
                Перед созданием комнаты выберешь Bullet, Blitz или Rapid и
                контроль времени.
              </p>

              <button
                className="hub-battle-button"
                type="button"
                onClick={() => onCreateRoom?.()}
              >
                Создать комнату <span aria-hidden="true">→</span>
              </button>
            </div>

            <div className="hub-feature-art" aria-hidden="true">
              <span>♜</span>
              <span>⚔</span>
              <span>♞</span>
            </div>
          </section>

          <section className="hub-friend-join-card">
            <div className="hub-mode-heading">
              <span className="hub-mode-icon" aria-hidden="true">
                ♟
              </span>
              <div>
                <span className="hub-eyebrow">ЕСТЬ КОД КОМНАТЫ?</span>
                <h3>Подключиться к другу</h3>
              </div>
            </div>

            <p className="hub-page-description">
              Для онлайн-игры обоим игрокам нужно войти в свои аккаунты.
            </p>

            <div className="hub-friend-join-controls">
              <label className="hub-sr-only" htmlFor="hub-room-code">
                Код комнаты
              </label>

              <input
                id="hub-room-code"
                className="hub-room-input"
                value={roomInput}
                onChange={(event) =>
                  setRoomInput(event.target.value.toUpperCase())
                }
                onKeyDown={(event) => {
                  if (event.key === 'Enter') onJoinRoom()
                }}
                placeholder="Введи код комнаты"
                maxLength={6}
              />

              <button
                className="hub-join-button"
                type="button"
                onClick={onJoinRoom}
                disabled={!roomInput.trim()}
              >
                Войти
              </button>
            </div>
          </section>

          {roomError && (
            <p className="hub-error" role="alert">
              {roomError}
            </p>
          )}
        </>
      )
    }

    if (playMode === 'bot') {
      return (
        <BotCatalog
          botProfile={botProfile}
          onBotProfileChange={onBotProfileChange}
          setBotLevel={setBotLevel}
          engineReady={engineReady}
          botThinking={botThinking}
          botColorChoice={botColorChoice}
          setBotColorChoice={setBotColorChoice}
          onStartBot={onStartBot}
          onBack={() => setPlayMode('menu')}
        />
      )
    }

    if (playMode === 'tasks') {
      return renderTasksPage()
    }

    return (
      <>
        <header className="hub-home-heading">
          <div className="hub-home-heading-copy">
            <span className="hub-eyebrow">ЗИМНЯЯ ЛИГА · СЕЗОН 01</span>
            <div className="hub-home-title-row">
              <h2>Игровой центр</h2>
              <span className="hub-home-season-status">
                <i aria-hidden="true" />
                Сезон активен
              </span>
            </div>
            <p>Выбери следующий маршрут и начни партию.</p>
          </div>
          <button
            className="hub-home-all-arenas"
            type="button"
            onClick={() => setArenaPathOpen(true)}
          >
            Все арены <span aria-hidden="true">→</span>
          </button>
        </header>

        {progressError && (
          <p className="hub-error" role="alert">
            {progressError}
          </p>
        )}

        {readyArenaReward && (
          <section className="hub-arena-reward">
            <span className="hub-arena-reward-icon" aria-hidden="true">
              {readyArenaReward.cosmetic_id ? '✦' : '♜'}
            </span>
            <div className="hub-arena-reward-copy">
              <strong>{readyArenaReward.title}</strong>
              <small>
                {readyArenaReward.reward_coins} монет
                {readyArenaReward.cosmetic_id
                  ? ` · ${
                      cosmetics.find(
                        (item) =>
                          item.id === readyArenaReward.cosmetic_id,
                      )?.name || 'сезонный предмет'
                    }`
                  : ''}
              </small>
            </div>
            <button
              className="hub-secondary-button"
              type="button"
              disabled={
                progressLoading ||
                busyProgressId === readyArenaReward.id
              }
              onClick={() => claimArenaReward(readyArenaReward)}
            >
              {busyProgressId === readyArenaReward.id ? 'Получаем…' : 'Забрать'}
            </button>
          </section>
        )}

        <div className="hub-command-screen">
          <section className="hub-command-arena">
            <button
              className="hub-command-arena-link"
              type="button"
              onClick={() => setArenaPathOpen(true)}
              aria-label={`Открыть путь арен. Текущая арена: ${currentArena.name}`}
            >
              <div
                className={`hub-command-arena-art hub-arena-art--${currentArena.theme}`}
                aria-hidden="true"
              >
                <span className="hub-command-arena-grid" />
                <span className="hub-arena-art-peak hub-arena-art-peak-back" />
                <span className="hub-arena-art-peak hub-arena-art-peak-front" />
                <span className="hub-arena-art-ground" />
                <span className="hub-arena-art-landmark">♞</span>
                <small>
                  {currentArena.icon} АРЕНА {currentArenaIndex + 1}
                </small>
              </div>

              <div className="hub-command-arena-copy">
                <span className="hub-command-kicker">ТЕКУЩИЙ МАРШРУТ</span>
                <h3>{currentArena.name}</h3>
                <p>
                  {nextArena
                    ? `До следующей арены осталось ${Math.max(0, nextArena.minRating - currentRating)} рейтинга`
                    : 'Ты достиг вершины рейтингового пути'}
                </p>
                <div className="hub-command-progress">
                  <span style={{ width: `${arenaProgress}%` }} />
                </div>
                <div className="hub-command-progress-meta">
                  <strong>{currentRating}</strong>
                  <span>
                    {nextArena ? nextArena.minRating : '3000'} рейтинга
                  </span>
                </div>
              </div>
            </button>
          </section>

          <div className="hub-command-actions">
            <button
              className="hub-command-primary"
              type="button"
              onClick={() => setPlayMode('friend')}
            >
              <span className="hub-command-primary-index">01</span>
              <span className="hub-command-primary-icon" aria-hidden="true">
                ⚔
              </span>
              <span>
                <small>ОНЛАЙН-ПАРТИЯ</small>
                <strong>В бой!</strong>
                <em>Создать комнату или подключиться к другу</em>
              </span>
              <i aria-hidden="true">→</i>
            </button>

            <button
              className="hub-command-secondary"
              type="button"
              onClick={() => setPlayMode('bot')}
            >
              <span className="hub-command-secondary-index">02</span>
              <span aria-hidden="true">♞</span>
              <span>
                <strong>Играть с ботом</strong>
                <small>Stockfish · разные уровни</small>
              </span>
              <i aria-hidden="true">→</i>
            </button>

            <button
              className="hub-command-secondary"
              type="button"
              onClick={() => setPlayMode('tasks')}
            >
              <span className="hub-command-secondary-index">03</span>
              <span aria-hidden="true">✦</span>
              <span>
                <strong>Решать задачи</strong>
                <small>Тренировка комбинаций</small>
              </span>
              <i aria-hidden="true">→</i>
            </button>
          </div>
        </div>
      </>
    )
  }

  function renderShopPage() {
    return (
      <CosmeticsShopPage
        cosmetics={cosmetics}
        inventory={inventory}
        coins={coins}
        loading={shopLoading}
        error={shopError}
        notice={shopNotice}
        reward={shopReward}
        busyChestId={busyChestId}
        onOpenChest={openCosmeticChest}
      />
    )
  }

  function renderCollectionPage() {
    return (
      <CosmeticsCollectionPage
        cosmetics={cosmetics}
        inventory={inventory}
        loadout={loadoutBySlot}
        pieceStyle={pieceStyle}
        pieceColor={pieceColor}
        loading={shopLoading}
        error={shopError}
        notice={shopNotice}
        busyCosmeticId={busyCosmeticId}
        onEquip={equipCosmetic}
      />
    )
  }

  function renderTasksPage() {
    return (
      <PuzzleTrainer
        puzzles={puzzles}
        solvedPuzzleIds={solvedPuzzleIds}
        selectedPuzzleId={selectedPuzzleId}
        loading={puzzlesLoading}
        busy={puzzleBusy}
        error={puzzleError}
        notice={puzzleNotice}
        onSelectPuzzle={(id) => {
          setSelectedPuzzleId(id)
          setPuzzleError('')
          setPuzzleNotice('')
        }}
        onSubmitSolution={submitPuzzleSolutionForTrainer}
        onMoveAudio={onPuzzleMoveAudio}
        onPuzzleSolved={(puzzle) => {
          setSolvedPuzzleIds((previous) => {
            const next = new Set(
              previous instanceof Set
                ? previous
                : Array.isArray(previous)
                  ? previous
                  : [],
            )

            next.add(String(puzzle.id))
            return next
          })
        }}
        onBack={() => setPlayMode('menu')}
      />
    )
  }

  function renderClanPage() {
    return (
      <>
        <div className="hub-section-heading">
          <div>
            <span className="hub-eyebrow">СООБЩЕСТВО И СОПЕРНИЧЕСТВО</span>
            <h2>{clan ? 'Твой клан' : 'Кланы'}</h2>
          </div>
          {clan && (
            <span className="hub-match-badge">#{clan.tag}</span>
          )}
        </div>

        {clanError && (
          <p className="hub-error" role="alert">
            {clanError}
          </p>
        )}
        {clanNotice && (
          <p className="hub-inline-message" role="status">
            {clanNotice}
          </p>
        )}

        {clanLoading ? (
          <p className="hub-note">Загружаем клан…</p>
        ) : clan ? (
          <div className="hub-clan-home">
            <section className="hub-clan-banner">
              <span className="hub-clan-crest" aria-hidden="true">
                {clan.tag.slice(0, 1)}
              </span>
              <div className="hub-clan-banner-copy">
                <span className="hub-eyebrow">КЛАН · #{clan.tag}</span>
                <h3>{clan.name}</h3>
                <p>
                  Создан {formatDate(clan.created_at).split(',')[0]}
                </p>
              </div>
              <div className="hub-clan-banner-stats">
                <div>
                  <span className="hub-eyebrow">УЧАСТНИКИ</span>
                  <strong>{clan.member_count ?? clanMembers.length}</strong>
                </div>
                <div>
                  <span className="hub-eyebrow">РЕЙТИНГ КЛАНА</span>
                  <strong>♜ {clan.total_rating ?? 0}</strong>
                </div>
              </div>
            </section>

            <div className="hub-clan-home-grid">
              <section className="hub-clan-roster">
                <div className="hub-clan-section-heading">
                  <div>
                    <span className="hub-eyebrow">КОМАНДА</span>
                    <h3>Участники</h3>
                  </div>
                  <span>{clanMembers.length}</span>
                </div>
                <div className="hub-member-list">
                  {clanMembers.map((member) => (
                    <div className="hub-member-row" key={member.user_id}>
                      <span className="hub-clan-member-mark" aria-hidden="true">
                        {member.role === 'owner' ? '♛' : '♟'}
                      </span>
                      <strong>{member.username}</strong>
                      <small>
                        {member.role === 'owner' ? 'Глава' : 'Участник'}
                      </small>
                    </div>
                  ))}
                </div>
              </section>

              <section className="hub-chat-card">
                <div className="hub-clan-section-heading">
                  <div>
                    <span className="hub-eyebrow">ОБЩЕНИЕ</span>
                    <h3>Клановый чат</h3>
                  </div>
                  <span className="hub-clan-online-dot">На связи</span>
                </div>
                <div className="hub-chat-messages" aria-live="polite">
                  {clanMessages.length === 0 ? (
                    <p className="hub-note">Пока нет сообщений. Начни беседу!</p>
                  ) : (
                    clanMessages.map((message) => (
                      <article className="hub-chat-message" key={message.id}>
                        <div>
                          <strong>{message.username}</strong>
                          <time>{formatDate(message.created_at)}</time>
                        </div>
                        <p>{message.content}</p>
                      </article>
                    ))
                  )}
                </div>

                <form className="hub-chat-form" onSubmit={sendClanMessage}>
                  <textarea
                    className="hub-text-input hub-chat-input"
                    value={messageDraft}
                    onChange={(event) => setMessageDraft(event.target.value)}
                    maxLength={500}
                    placeholder="Напиши сообщение…"
                    rows={2}
                  />
                  <button
                    className="hub-secondary-button"
                    type="submit"
                    disabled={clanBusy || !messageDraft.trim()}
                  >
                    Отправить
                  </button>
                </form>
              </section>
            </div>
          </div>
        ) : (
          <div className="hub-clan-discovery">
            <form className="hub-clan-search" onSubmit={searchClans}>
              <div>
                <span className="hub-eyebrow">НАЙДИ СВОЮ КОМАНДУ</span>
                <h3>Каталог кланов</h3>
              </div>
              <input
                className="hub-text-input"
                value={clanSearchInput}
                onChange={(event) => setClanSearchInput(event.target.value)}
                maxLength={40}
                placeholder="Название или тег клана"
                aria-label="Поиск клана по названию или тегу"
              />
              <button
                className="hub-battle-button"
                type="submit"
                disabled={clanDirectoryLoading}
              >
                Найти
              </button>
            </form>

            {clanDirectoryError && (
              <p className="hub-error" role="alert">
                Не удалось загрузить список кланов: {clanDirectoryError}
              </p>
            )}

            <section className="hub-clan-results">
              <div className="hub-clan-section-heading">
                <div>
                  <span className="hub-eyebrow">ОТКРЫТЫЕ КОМАНДЫ</span>
                  <h3>
                    {clanSearchQuery ? 'Результаты поиска' : 'Популярные кланы'}
                  </h3>
                </div>
                <span>{clanDirectory.length}</span>
              </div>

              {clanDirectoryLoading ? (
                <p className="hub-note">Ищем кланы…</p>
              ) : clanDirectory.length > 0 ? (
                <div className="hub-clan-result-list">
                  {clanDirectory.map((item) => (
                    <article className="hub-clan-result" key={item.id}>
                      <span className="hub-clan-crest" aria-hidden="true">
                        {item.tag.slice(0, 1)}
                      </span>
                      <div className="hub-clan-result-copy">
                        <strong>{item.name}</strong>
                        <span>#{item.tag}</span>
                        <small>
                          Участников: {item.member_count} · Рейтинг: {item.total_rating}
                        </small>
                      </div>
                      <button
                        className="hub-secondary-button"
                        type="button"
                        disabled={clanBusy}
                        onClick={() => joinClanByTag(item.tag)}
                      >
                        Вступить
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="hub-empty-state">
                  {clanSearchQuery
                    ? 'По этому запросу кланов не найдено.'
                    : 'Пока нет открытых кланов. Создай первый!'}
                </p>
              )}
            </section>

            <details className="hub-clan-create">
              <summary>Создать новый клан</summary>
              <form className="hub-form-stack" onSubmit={createClan}>
                <label className="hub-form-label" htmlFor="hub-clan-name">
                  НАЗВАНИЕ КЛАНА
                </label>
                <input
                  id="hub-clan-name"
                  className="hub-text-input"
                  value={clanName}
                  onChange={(event) => setClanName(event.target.value)}
                  minLength={3}
                  maxLength={24}
                  required
                  placeholder="Например, Северные кони"
                />

                <label className="hub-form-label" htmlFor="hub-clan-tag">
                  ТЕГ · 2–6 БУКВ ИЛИ ЦИФР
                </label>
                <input
                  id="hub-clan-tag"
                  className="hub-text-input"
                  value={clanTag}
                  onChange={(event) =>
                    setClanTag(
                      event.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 6),
                    )
                  }
                  minLength={2}
                  maxLength={6}
                  required
                  placeholder="SNOW"
                />

                <button
                  className="hub-secondary-button"
                  type="submit"
                  disabled={clanBusy}
                >
                  {clanBusy ? 'Подожди…' : 'Создать клан'}
                </button>
              </form>
            </details>
          </div>
        )}
      </>
    )
  }

  function renderEventsPage() {
    return (
      <>
        <div className="hub-section-heading">
          <div>
            <span className="hub-eyebrow">ЗАДАНИЯ И НАГРАДЫ</span>
            <h2>Лента событий</h2>
          </div>
          <span className="hub-match-badge">❄ Зимний сезон</span>
        </div>

        {progressError && (
          <p className="hub-error" role="alert">
            {progressError}
          </p>
        )}
        {puzzleError && (
          <p className="hub-error" role="alert">
            Не удалось загрузить прогресс задач: {puzzleError}
          </p>
        )}
        {progressNotice && (
          <p className="hub-inline-message" role="status">
            {progressNotice}
          </p>
        )}

        {progressLoading && (
          <p className="hub-note">Загружаем сезонные задания…</p>
        )}

        <section className="hub-season-event-list" aria-label="Сезонные задания">
          {seasonEvents.map((eventItem) => {
            const solvedCount = Math.min(
              solvedPuzzleIds.size,
              eventItem.required_puzzles,
            )
            const progress = Math.round(
              (solvedCount / eventItem.required_puzzles) * 100,
            )
            const cosmeticName = cosmetics.find(
              (item) => item.id === eventItem.cosmetic_id,
            )?.name
            const isClaimed = claimedEventIds.has(eventItem.id)

            return (
              <article className="hub-season-event-card" key={eventItem.id}>
                <span className="hub-event-icon" aria-hidden="true">
                  ❄
                </span>
                <div className="hub-season-event-copy">
                  <span className="hub-eyebrow">СЕЗОННОЕ ЗАДАНИЕ</span>
                  <h3>{eventItem.title}</h3>
                  <p>{eventItem.description}</p>
                  <div
                    className="hub-season-progress"
                    role="progressbar"
                    aria-label={`Прогресс задания: ${solvedCount} из ${eventItem.required_puzzles} задач`}
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span style={{ width: `${progress}%` }} />
                  </div>
                  <small>
                    Решено задач: {solvedCount}/{eventItem.required_puzzles}
                    {' · '}Награда: {eventItem.reward_coins} монет
                    {cosmeticName ? ` и ${cosmeticName}` : ''}
                  </small>
                </div>
                <div className="hub-season-event-actions">
                  <button
                    className="hub-secondary-button"
                    type="button"
                    onClick={() => {
                      setActiveTab('play')
                      setPlayMode('tasks')
                    }}
                  >
                    К задачам
                  </button>
                  <button
                    className="hub-battle-button"
                    type="button"
                    disabled={
                      !userId ||
                      isClaimed ||
                      solvedCount < eventItem.required_puzzles ||
                      busyProgressId === eventItem.id
                    }
                    onClick={() => claimSeasonEvent(eventItem)}
                  >
                    {isClaimed
                      ? 'Получено'
                      : busyProgressId === eventItem.id
                        ? 'Получаем…'
                        : 'Забрать награду'}
                  </button>
                </div>
              </article>
            )
          })}
          {!progressLoading && seasonEvents.length === 0 && !progressError && (
            <p className="hub-empty-state">
              Сейчас нет активных сезонных заданий.
            </p>
          )}
        </section>

        <section className="hub-arena-rewards-section">
          <div className="hub-friends-section-heading">
            <div>
              <span className="hub-eyebrow">РЕЙТИНГОВЫЙ ПУТЬ</span>
              <h3>Награды арен</h3>
            </div>
            <span>{currentRating} рейтинга</span>
          </div>
          <div className="hub-arena-rewards-list">
            {arenaRewards.map((reward) => {
              const isClaimed = claimedArenaRewardIds.has(reward.id)
              const isUnlocked = currentRating >= reward.min_rating
              const cosmeticName = cosmetics.find(
                (item) => item.id === reward.cosmetic_id,
              )?.name

              return (
                <article
                  className={[
                    'hub-arena-reward-row',
                    isUnlocked ? 'is-unlocked' : '',
                    isClaimed ? 'is-claimed' : '',
                  ].join(' ')}
                  key={reward.id}
                >
                  <span className="hub-arena-reward-row-icon" aria-hidden="true">
                    {isClaimed ? '✓' : isUnlocked ? '✦' : '♜'}
                  </span>
                  <span className="hub-arena-reward-row-copy">
                    <strong>{reward.title}</strong>
                    <small>
                      {reward.arena_name} · {reward.min_rating}+ рейтинга
                      {' · '} {reward.reward_coins} монет
                      {cosmeticName ? ` · ${cosmeticName}` : ''}
                    </small>
                  </span>
                  <button
                    className="hub-secondary-button"
                    type="button"
                    disabled={
                      !userId ||
                      !isUnlocked ||
                      isClaimed ||
                      busyProgressId === reward.id
                    }
                    onClick={() => claimArenaReward(reward)}
                  >
                    {isClaimed
                      ? 'Получено'
                      : busyProgressId === reward.id
                        ? 'Получаем…'
                        : isUnlocked
                          ? 'Забрать'
                          : 'Заблокировано'}
                  </button>
                </article>
              )
            })}
            {!progressLoading && arenaRewards.length === 0 && !progressError && (
              <p className="hub-empty-state">
                Награды арен пока не настроены.
              </p>
            )}
          </div>
        </section>

        <section className="hub-community-tournaments">
          <div className="hub-friends-section-heading">
            <div>
              <span className="hub-eyebrow">СООБЩЕСТВО</span>
              <h3>Турниры</h3>
            </div>
          </div>
          {tournamentsError && (
          <p className="hub-error" role="alert">
            {tournamentsError}
          </p>
        )}
        {tournamentsNotice && (
          <p className="hub-inline-message" role="status">
            {tournamentsNotice}
          </p>
        )}

        {tournamentsLoading ? (
          <p className="hub-note">Загружаем события…</p>
        ) : tournaments.length === 0 ? (
          <p className="hub-empty-state">
            Пока нет запланированных турниров. Следи за сезонными заданиями.
          </p>
        ) : (
          <div className="hub-tournament-list">
            {tournaments.map((tournament) => (
              <article
                className="hub-tournament-card"
                key={tournament.id}
              >
                <div>
                  <span className="hub-eyebrow">
                    {tournament.status === 'registration'
                      ? 'РЕГИСТРАЦИЯ'
                      : tournament.status === 'in_progress'
                        ? 'ИДЁТ'
                        : 'ЗАВЕРШЁН'}
                  </span>
                  <h3>{tournament.title}</h3>
                  <p>{tournament.description}</p>
                  <div className="hub-tournament-meta">
                    <span>{formatDate(tournament.starts_at)}</span>
                    <span>
                      Участники: {tournament.participantCount}/
                      {tournament.max_players}
                    </span>
                  </div>
                </div>

                <button
                  className="hub-secondary-button"
                  type="button"
                  disabled={
                    tournament.joined ||
                    tournament.status !== 'registration' ||
                    joiningTournament === tournament.id
                  }
                  onClick={() => joinTournament(tournament)}
                >
                  {tournament.joined
                    ? 'Ты записан'
                    : joiningTournament === tournament.id
                      ? 'Записываем…'
                      : tournament.status === 'registration'
                        ? 'Участвовать'
                        : 'Регистрация закрыта'}
                </button>
              </article>
            ))}
          </div>
        )}

        <p className="hub-note">
          Регистрация и список участников сохраняются. Турнирная сетка и
          автоматическое проведение партий пока не подключены.
        </p>
        </section>
      </>
    )
  }

  let pageContent

  if (activeTab === 'play') {
    pageContent = renderPlayPage()
  } else if (activeTab === 'shop') {
    pageContent = renderShopPage()
  } else if (activeTab === 'collection') {
    pageContent = renderCollectionPage()
  } else if (activeTab === 'tasks') {
    pageContent = renderTasksPage()
  } else if (activeTab === 'clan') {
    pageContent = renderClanPage()
  } else {
    pageContent = renderEventsPage()
  }

  const isHomeLobby = activeTab === 'play' && playMode === 'menu'
  const socialNotificationCount =
    incomingFriendRequests.length + incomingGameInvites.length

  return (
    <main className={`game-hub${isHomeLobby ? ' is-home-lobby' : ''}`}>
      <section
        className={`hub-player-bar${isHomeLobby ? ' is-lobby-bar' : ''}`}
      >
        <button
          className="hub-player-info"
          type="button"
          onClick={() => setProfileOpen(true)}
          aria-label={`Открыть профиль ${username}`}
        >
          <div className="hub-avatar" aria-hidden="true">
            ♞
          </div>
          <div className="hub-player-details">
            <span className="hub-eyebrow">ПРОФИЛЬ</span>
            <strong>{username}</strong>
          </div>
        </button>

        <div className="hub-arena-rank">
          <span className="hub-rank-icon" aria-hidden="true">
            ♜
          </span>
          <span>
            <small>РЕЙТИНГ</small>
            <strong>{currentRating}</strong>
          </span>
        </div>

        <div className="hub-currency-pill">
          <span className="hub-currency-icon" aria-hidden="true">
            ✦
          </span>
          <span>
            <small>МОНЕТЫ</small>
            <strong>{coins}</strong>
          </span>
        </div>

        <button
          className="hub-logout-button"
          type="button"
          onClick={() => onLogout?.()}
          disabled={!onLogout}
        >
          Выйти
        </button>
        <button
          className="hub-settings-button hub-friends-button"
          type="button"
          onClick={() => setFriendsOpen(true)}
          aria-label="Открыть друзей"
          title="Друзья"
        >
          ♟
          {socialNotificationCount > 0 && (
            <span className="hub-friends-notification-badge">
              {socialNotificationCount}
            </span>
          )}
        </button>
        <button
          className="hub-settings-button"
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Открыть настройки"
          title="Настройки"
        >
          ⚙
        </button>
        {isChessAdmin && (
          <button
            className="hub-settings-button hub-admin-button"
            type="button"
            onClick={() => setAdminPanelOpen(true)}
            aria-label="Открыть админ-панель"
            title="Админ-панель"
          >
            ⚒
          </button>
        )}
      </section>

      {userId &&
        socialNotificationOpen &&
        !friendsOpen &&
        socialNotificationCount > 0 && (
          <aside
            className="hub-social-notifications"
            aria-live="polite"
            aria-label="Уведомления"
          >
            <div className="hub-social-notifications-heading">
              <strong>Новые уведомления</strong>
              <button
                type="button"
                onClick={() => setSocialNotificationOpen(false)}
                aria-label="Закрыть уведомления"
              >
                ×
              </button>
            </div>

            {incomingGameInvites.map((invite) => (
              <article
                className="hub-social-notification"
                key={invite.invite_id}
              >
                <span>Приглашение в игру</span>
                <strong>{invite.username}</strong>
                <small>Комната {invite.room_code}</small>
                <div>
                  <button
                    type="button"
                    disabled={socialBusyId === invite.invite_id}
                    onClick={() => respondToGameInvite(invite, true)}
                  >
                    Принять
                  </button>
                  <button
                    type="button"
                    disabled={socialBusyId === invite.invite_id}
                    onClick={() => respondToGameInvite(invite, false)}
                  >
                    Отклонить
                  </button>
                </div>
              </article>
            ))}

            {incomingFriendRequests.map((request) => (
              <article
                className="hub-social-notification"
                key={request.request_id}
              >
                <span>Запрос в друзья</span>
                <strong>{request.username}</strong>
                <div>
                  <button
                    type="button"
                    disabled={socialBusyId === request.request_id}
                    onClick={() => respondToFriendRequest(request, true)}
                  >
                    Принять
                  </button>
                  <button
                    type="button"
                    disabled={socialBusyId === request.request_id}
                    onClick={() => respondToFriendRequest(request, false)}
                  >
                    Отклонить
                  </button>
                </div>
              </article>
            ))}

            {socialNotice && (
              <p className="hub-social-notification-message">
                {socialNotice}
              </p>
            )}
            {socialError && (
              <p className="hub-social-notification-error" role="alert">
                {socialError}
              </p>
            )}
          </aside>
        )}

      {profileError && (
        <p className="hub-account-error" role="alert">
          Не удалось загрузить профиль: {profileError}
        </p>
      )}
      {adminAccessError && (
        <p className="hub-account-error" role="alert">
          Не удалось проверить доступ к админ-панели: {adminAccessError}
        </p>
      )}

      <section
        className={[
          'hub-main-panel',
          isHomeLobby ? 'hub-main-panel-lobby hub-home-lobby' : '',
        ].join(' ')}
      >
        {pageContent}
      </section>

      <nav className="hub-bottom-nav" aria-label="Главное меню">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={[
              'hub-nav-button',
              activeTab === tab.id ? 'is-selected' : '',
              tab.id === 'play' ? 'hub-nav-play' : '',
            ].join(' ')}
            type="button"
            onClick={() => {
              setActiveTab(tab.id)
              if (tab.id === 'play') setPlayMode('menu')
            }}
            aria-pressed={activeTab === tab.id}
          >
            <span className="hub-nav-icon" aria-hidden="true">
              {tab.icon}
            </span>
            <span className="hub-nav-label">{tab.label}</span>
          </button>
        ))}
      </nav>

      {profileOpen &&
        createPortal(
          <div
            className="hub-profile-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setProfileOpen(false)
            }}
          >
            <section
              className="hub-profile-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="hub-profile-title"
            >
              <button
                className="hub-profile-close"
                type="button"
                aria-label="Закрыть профиль"
                onClick={() => setProfileOpen(false)}
              >
                ×
              </button>
              <header className="hub-profile-header">
                <div className="hub-profile-avatar" aria-hidden="true">♞</div>
                <div>
                  <span className="hub-eyebrow">ПРОФИЛЬ ИГРОКА</span>
                  <h2 id="hub-profile-title">{username}</h2>
                  <p>
                    В клубе с{' '}
                    {profile?.created_at
                      ? new Date(profile.created_at).toLocaleDateString('ru-RU', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })
                      : 'этого сезона'}
                  </p>
                </div>
              </header>

              <div className="hub-profile-summary">
                <div className="hub-profile-rating">
                  <span className="hub-eyebrow">РЕЙТИНГ · {currentArena.name.toUpperCase()}</span>
                  <strong>{currentRating}</strong>
                  <span>{nextArena ? `${nextArena.minRating - currentRating} до следующей арены` : 'Максимальная арена'}</span>
                </div>
                <div className="hub-profile-stat">
                  <span>Монеты</span>
                  <strong>✦ {coins}</strong>
                </div>
                <div className="hub-profile-stat">
                  <span>Онлайн-партии</span>
                  <strong>
                    {profileMatchesLoading
                      ? '…'
                      : profileMatchesError
                        ? '—'
                        : profileStats.played}
                  </strong>
                </div>
                <div className="hub-profile-stat">
                  <span>Скины</span>
                  <strong>
                    {shopLoading
                      ? '…'
                      : shopError
                        ? '—'
                        : `${inventory.length} / ${cosmetics.length}`}
                  </strong>
                </div>
              </div>

              <section className="hub-profile-games">
                <div className="hub-profile-section-heading">
                  <div>
                    <span className="hub-eyebrow">РЕЙТИНГОВЫЙ РЕЖИМ</span>
                    <h3>Статистика партий</h3>
                  </div>
                  {!profileMatchesLoading && !profileMatchesError && (
                    <span>{profileStats.played} сыграно</span>
                  )}
                </div>

                {profileMatchesError && (
                  <p className="hub-profile-error" role="alert">
                    Не удалось загрузить статистику: {profileMatchesError}
                  </p>
                )}
                {profileMatchesLoading ? (
                  <p className="hub-profile-loading">Загружаем историю партий…</p>
                ) : !profileMatchesError ? (
                  <>
                    <div className="hub-profile-record">
                      <div><strong>{profileStats.wins}</strong><span>Победы</span></div>
                      <div><strong>{profileStats.draws}</strong><span>Ничьи</span></div>
                      <div><strong>{profileStats.losses}</strong><span>Поражения</span></div>
                      <div>
                        <strong>
                          {profileStats.played
                            ? `${Math.round((profileStats.wins / profileStats.played) * 100)}%`
                            : '—'}
                        </strong>
                        <span>Побед</span>
                      </div>
                    </div>
                    <div className="hub-profile-rating-change">
                      <span>Изменение рейтинга за все партии</span>
                      <strong className={profileStats.ratingDelta >= 0 ? 'is-positive' : 'is-negative'}>
                        {profileStats.ratingDelta > 0 ? '+' : ''}{profileStats.ratingDelta}
                      </strong>
                    </div>

                    {profileStats.recent.length > 0 ? (
                      <div className="hub-profile-recent">
                        <strong>Последние партии</strong>
                        {profileStats.recent.map((match) => {
                          const delta = Number(
                            match.white_player === userId
                              ? match.white_rating_delta
                              : match.black_rating_delta,
                          ) || 0

                          return (
                            <div className="hub-profile-match" key={match.id}>
                              <span className={`hub-profile-match-result is-${match.result}`}>
                                {match.result === 'win' ? 'Победа' : match.result === 'draw' ? 'Ничья' : 'Поражение'}
                              </span>
                              <span>{match.time_control}</span>
                              <span>{formatDate(match.completed_at)}</span>
                              <strong className={delta >= 0 ? 'is-positive' : 'is-negative'}>
                                {delta > 0 ? '+' : ''}{delta}
                              </strong>
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <p className="hub-profile-loading">
                        Сыграй онлайн-партию, чтобы здесь появилась история.
                      </p>
                    )}
                  </>
                ) : null}
              </section>
            </section>
          </div>,
          document.body,
        )}

      {arenaPathOpen &&
        createPortal(
          <div
            className="hub-profile-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setArenaPathOpen(false)
              }
            }}
          >
            <section
              className="hub-arena-path-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="hub-arena-path-title"
            >
              <header className="hub-arena-path-header">
                <div>
                  <span className="hub-eyebrow">РЕЙТИНГОВЫЙ СЕЗОН</span>
                  <h2 id="hub-arena-path-title">Путь арен</h2>
                  <p>Пройди 9 арен и собери все награды до 3000 рейтинга.</p>
                </div>
                <button
                  className="hub-profile-close"
                  type="button"
                  aria-label="Закрыть путь арен"
                  onClick={() => setArenaPathOpen(false)}
                >
                  ×
                </button>
              </header>

              <div className="hub-arena-path-scroll">
                <div className="hub-arena-path-total">
                  <div>
                    <span className="hub-eyebrow">ТВОЙ РЕЙТИНГ</span>
                    <strong>{currentRating} / {MAX_RATING}</strong>
                  </div>
                  <div
                    className="hub-arena-progress"
                    role="progressbar"
                    aria-label="Общий прогресс рейтингового пути"
                    aria-valuenow={currentRating}
                    aria-valuemin={0}
                    aria-valuemax={MAX_RATING}
                  >
                    <span
                      style={{
                        width: `${(currentRating / MAX_RATING) * 100}%`,
                      }}
                    />
                  </div>
                </div>

                <section className="hub-rating-milestones">
                  <div className="hub-rating-milestones-heading">
                    <div>
                      <span className="hub-eyebrow">НАГРАДЫ ЗА ПРОГРЕСС</span>
                      <strong>Каждые 100 рейтинга — +25 монет</strong>
                    </div>
                    <span>
                      {claimedRatingMilestones.size} / {ratingMilestones.length}
                    </span>
                  </div>
                  <div className="hub-rating-milestones-list">
                    {ratingMilestones.map((milestone) => {
                      const claimed = claimedRatingMilestones.has(
                        milestone.rating_threshold,
                      )

                      return (
                        <span
                          className={`hub-rating-milestone${claimed ? ' is-claimed' : currentRating >= milestone.rating_threshold ? ' is-reached' : ''}`}
                          key={milestone.rating_threshold}
                          title={`${milestone.rating_threshold} рейтинга — ${milestone.reward_coins} монет${claimed ? ', получено' : ''}`}
                        >
                          <strong>{milestone.rating_threshold}</strong>
                          <small>{claimed ? '✓' : `+${milestone.reward_coins}`}</small>
                        </span>
                      )
                    })}
                  </div>
                  <p>Награды автоматически зачисляются за новые рейтинговые рубежи.</p>
                </section>

                <div className="hub-arena-path-list">
                  {ARENAS.map((arena, index) => {
                    const reward = arenaRewards.find(
                      (item) => item.min_rating === arena.minRating,
                    )
                    const isCurrent = index === currentArenaIndex
                    const isUnlocked = currentRating >= arena.minRating
                    const isClaimed =
                      reward && claimedArenaRewardIds.has(reward.id)
                    const ratingRange = ARENAS[index + 1]
                      ? `${arena.minRating}–${ARENAS[index + 1].minRating - 1}`
                      : `${arena.minRating}–${MAX_RATING}`

                    return (
                      <article
                        key={arena.name}
                        className={[
                          'hub-arena-path-card',
                          isCurrent ? 'is-current' : '',
                          isUnlocked ? 'is-unlocked' : 'is-locked',
                        ].join(' ')}
                        aria-current={isCurrent ? 'step' : undefined}
                      >
                        <span
                          className={`hub-arena-path-art hub-arena-art--${arena.theme}`}
                          aria-hidden="true"
                        >
                          {arena.icon}
                        </span>
                        <div className="hub-arena-path-copy">
                          <span className="hub-eyebrow">
                            АРЕНА {index + 1} · {ratingRange} РЕЙТИНГА
                          </span>
                          <strong>{arena.name}</strong>
                          <small>
                            {reward
                              ? `${reward.reward_coins} монет${
                                  reward.cosmetic_id
                                    ? ` · ${
                                        cosmetics.find(
                                          (item) =>
                                            item.id === reward.cosmetic_id,
                                        )?.name || 'косметический предмет'
                                      }`
                                    : ''
                                }`
                              : 'Первая арена · начинай путь'}
                          </small>
                        </div>
                        {reward ? (
                          <button
                            className="hub-secondary-button hub-arena-path-claim"
                            type="button"
                            disabled={
                              !isUnlocked ||
                              isClaimed ||
                              progressLoading ||
                              busyProgressId === reward.id
                            }
                            onClick={() => claimArenaReward(reward)}
                          >
                            {busyProgressId === reward.id
                              ? 'Получаем…'
                              : isClaimed
                                ? 'Получено'
                                : isUnlocked
                                  ? 'Забрать'
                                  : `${arena.minRating}+`}
                          </button>
                        ) : (
                          <span className="hub-arena-path-start">
                            {isUnlocked ? 'Открыта' : `${arena.minRating}+`}
                          </span>
                        )}
                      </article>
                    )
                  })}
                </div>
              </div>
            </section>
          </div>,
          document.body,
        )}

      {friendsOpen &&
        createPortal(
          <div
            className="hub-profile-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setFriendsOpen(false)
            }}
          >
            <section
              className="hub-friends-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="hub-friends-title"
            >
              <header className="hub-friends-modal-heading">
                <div>
                  <span className="hub-eyebrow">ИГРАЙ ВМЕСТЕ</span>
                  <h2 id="hub-friends-title">Друзья</h2>
                </div>
                <button
                  className="hub-profile-close"
                  type="button"
                  aria-label="Закрыть список друзей"
                  onClick={() => setFriendsOpen(false)}
                >
                  ×
                </button>
              </header>
              <div className="hub-friends-modal-content">
                <FriendsPage
                  onInviteFriend={(friendUserId) => {
                    setFriendsOpen(false)
                    onInviteFriend?.(friendUserId)
                  }}
                  onJoinRoom={onJoinRoom}
                  showHeading={false}
                />
              </div>
            </section>
          </div>,
          document.body,
        )}

      {settingsOpen && (
        <SettingsDialog
          settings={audioSettings}
          onUpdate={onAudioSettingsChange}
          onClose={() => setSettingsOpen(false)}
          audioError={audioError}
        />
      )}
      {adminPanelOpen && isChessAdmin && (
        <AdminPanel
          onClose={() => setAdminPanelOpen(false)}
          onProfileAdjusted={(player) => {
            if (player.user_id === userId) {
              syncAccountEconomy({
                coins: player.coins,
                rating: player.rating,
              })
            }
          }}
        />
      )}
    </main>
  )
}