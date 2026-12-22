import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  CHEST_CATALOG,
  BOARD_STYLE_OPTIONS,
  PIECE_COLOR_OPTIONS,
  PIECE_STYLE_OPTIONS,
  RARITIES,
  cosmeticSlot,
  safeBoardStyle,
  safeCosmeticStyle,
} from './cosmetics'
import './CosmeticsPages.css'

function CosmeticArt({ item, large = false }) {
  const slot = cosmeticSlot(item?.slot)

  if (item?.slot === 'style' || item?.slot === 'color') {
    const styleKey = safeCosmeticStyle(item?.style_key)

    return (
      <div
        className={`piece-style-preview piece-style-preview--${styleKey}`}
        aria-hidden="true"
      >
        {['♙', '♘', '♗', '♖', '♕', '♔'].map((symbol, index) => (
          <span
            key={symbol}
            className={[
              item?.slot === 'style'
                ? `piece-style--${styleKey}`
                : `piece-skin--${styleKey}`,
              index % 2 ? 'black-piece' : 'white-piece',
            ].join(' ')}
          >
            {symbol}
          </span>
        ))}
      </div>
    )
  }

  if (item?.slot === 'board') {
    const style = safeBoardStyle(item?.style_key)

    return (
      <div
        className={`cosmetic-art-board cosmetic-board--${style}`}
        aria-hidden="true"
      >
        {Array.from({ length: 64 }, (_, index) => {
          const row = Math.floor(index / 8)
          const column = index % 8
          const squareColor = (row + column) % 2 ? 'is-dark' : 'is-light'

          return <span className={squareColor} key={index} />
        })}
      </div>
    )
  }

  const style = safeCosmeticStyle(item?.style_key)

  return (
    <span
      className={[
        'cosmetic-art-piece',
        large ? 'is-large' : '',
        `piece-style--${style}`,
      ].join(' ')}
      aria-hidden="true"
    >
      {slot?.symbol || '✦'}
    </span>
  )
}

function CosmeticPieceShowcase({ item }) {
  const slot = cosmeticSlot(item.slot)
  const style = safeCosmeticStyle(item.style_key)
  const blackSymbols = {
    pawn: '♟',
    knight: '♞',
    bishop: '♝',
    rook: '♜',
    queen: '♛',
    king: '♚',
  }

  return (
    <div className="cosmetic-detail-piece-showcase">
      {[
        ['white', slot?.symbol || '♙', 'Белые'],
        ['black', blackSymbols[item.slot] || '♟', 'Чёрные'],
      ].map(([color, symbol, label]) => (
        <div className={`cosmetic-detail-piece-side is-${color}`} key={color}>
          <span
            className={`cosmetic-art-piece ${color}-piece piece-style--${style}`}
          >
            {symbol}
          </span>
          <span>{label}</span>
        </div>
      ))}
    </div>
  )
}

function RarityBadge({ rarity }) {
  const info = RARITIES[rarity] || RARITIES.common

  return (
    <span className={`cosmetic-rarity cosmetic-rarity--${info.className}`}>
      {info.label}
    </span>
  )
}

function getChestRewards(cosmetics, chest) {
  return cosmetics
    .filter(
      (item) =>
        Boolean(item.is_event) === Boolean(chest.featured) &&
        ['board', 'style', 'color'].includes(item.slot) &&
        chest.odds.some(([rarity]) => rarity === item.rarity),
    )
    .sort(
      (first, second) =>
        chest.odds.findIndex(([rarity]) => rarity === second.rarity) -
          chest.odds.findIndex(([rarity]) => rarity === first.rarity) ||
        first.name.localeCompare(second.name, 'ru'),
    )
}

function cosmeticSlotLabel(slotId) {
  if (slotId === 'style') return 'Стиль фигур'
  if (slotId === 'color') return 'Цвет фигур'
  return cosmeticSlot(slotId)?.label || slotId
}

export function CosmeticsShopPage({
  cosmetics,
  inventory,
  coins,
  loading,
  error,
  notice,
  reward,
  busyChestId,
  onOpenChest,
}) {
  const [selectedChestId, setSelectedChestId] = useState(null)
  const [openingChestId, setOpeningChestId] = useState('')
  const [revealedChestId, setRevealedChestId] = useState('')
  const rewardPools = useMemo(
    () =>
      new Map(
        CHEST_CATALOG.map((chest) => [
          chest.id,
          getChestRewards(cosmetics, chest),
        ]),
      ),
    [cosmetics],
  )
  const selectedChest = CHEST_CATALOG.find(
    (chest) => chest.id === selectedChestId,
  )
  const availableRewards = selectedChest
    ? rewardPools.get(selectedChest.id) || []
    : []
  const availableRewardsByRarity = selectedChest
    ? Object.fromEntries(
        selectedChest.odds.map(([rarity]) => [
          rarity,
          availableRewards.filter((item) => item.rarity === rarity).length,
        ]),
      )
    : {}
  const selectedReward =
    selectedChest &&
    revealedChestId === selectedChest.id &&
    reward?.chestId === selectedChest.id
      ? reward
      : null
  const isOpeningSelectedChest =
    selectedChest &&
    (openingChestId === selectedChest.id || busyChestId === selectedChest.id)

  function selectChest(chest) {
    setRevealedChestId('')
    setSelectedChestId(chest.id)
  }

  function closeChestModal() {
    if (isOpeningSelectedChest) return
    setSelectedChestId(null)
    setRevealedChestId('')
  }

  async function handleOpenChest(chest) {
    if (openingChestId || busyChestId) return

    setOpeningChestId(chest.id)
    setRevealedChestId('')

    try {
      await Promise.all([
        onOpenChest(chest),
        new Promise((resolve) => window.setTimeout(resolve, 1250)),
      ])
      setRevealedChestId(chest.id)
    } finally {
      setOpeningChestId('')
    }
  }

  useEffect(() => {
    if (!selectedChestId) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !isOpeningSelectedChest) {
        setSelectedChestId(null)
        setRevealedChestId('')
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedChestId, isOpeningSelectedChest])

  return (
    <section className="cosmetics-page">
      <div className="cosmetics-heading">
        <div>
          <span className="hub-eyebrow">ЗИМНЯЯ КОЛЛЕКЦИЯ</span>
          <h2>Сундуки</h2>
          <p>Открой сундук и получи косметический предмет для шахмат.</p>
        </div>
        <span className="cosmetics-wallet">✦ {coins}</span>
      </div>

      <div className="cosmetics-rules">
        <span>Только игровые монеты</span>
        <span>1 предмет в каждом сундуке</span>
        <span>Шансы показаны до открытия</span>
        <span>Дубликат возвращает 15% цены</span>
      </div>

      {error && <p className="hub-error">{error}</p>}
      {notice && !selectedChest && <p className="hub-inline-message">{notice}</p>}

      {reward && !selectedChest && (
        <div
          className={`chest-reward chest-reward--${reward.item.rarity}`}
          role="status"
        >
          <div className="chest-reward-art">
            <CosmeticArt item={reward.item} large />
          </div>
          <div>
            <span>{reward.duplicate ? 'ДУБЛИКАТ · КОМПЕНСАЦИЯ' : 'НОВАЯ НАГРАДА'}</span>
            <h3>{reward.item.name}</h3>
            <RarityBadge rarity={reward.item.rarity} />
          </div>
          <strong>
            {reward.duplicate
              ? `+${reward.bonusCoins} ✦`
              : cosmeticSlotLabel(reward.item.slot)}
          </strong>
        </div>
      )}

      {loading ? (
        <p className="hub-note">Загружаем сундуки…</p>
      ) : (
        <div className="chest-grid">
          {CHEST_CATALOG.map((chest) => {
            const chestRewards = rewardPools.get(chest.id) || []

            return (
              <article
                className={[
                  'chest-card',
                  chest.featured ? 'is-featured' : '',
                  `chest-card--${chest.id}`,
                ].join(' ')}
                key={chest.id}
              >
                <div className="chest-card-top">
                  <span className="chest-icon" aria-hidden="true">
                    {chest.icon}
                  </span>
                  {chest.featured && (
                    <span className="chest-event-label">СЕЗОННЫЙ</span>
                  )}
                </div>
                <h3>{chest.name}</h3>
                <p>{chest.subtitle}</p>

                <div className="chest-odds" aria-label="Шансы выпадения">
                  {chest.odds.map(([rarity, chance]) => (
                    <div className="chest-odd" key={rarity}>
                      <span>
                        {RARITIES[rarity].label}
                        <strong>{chance}%</strong>
                      </span>
                      <div className="chest-odd-track">
                        <i
                          className={`cosmetic-rarity--${rarity}`}
                          style={{ width: `${Math.min(chance, 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <span className="chest-pool-summary">
                  {chestRewards.length} предметов в пуле
                </span>
                <button
                  className="chest-open-button"
                  type="button"
                  disabled={
                    loading || Boolean(busyChestId) || !chestRewards.length
                  }
                  onClick={() => selectChest(chest)}
                >
                  Награды · {chest.price.toLocaleString('ru-RU')} ✦
                </button>
              </article>
            )
          })}
        </div>
      )}

      {selectedChest &&
        createPortal(
          <div
            className="cosmetic-detail-backdrop chest-detail-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeChestModal()
            }}
          >
            <section
              className={`chest-detail-modal chest-card--${selectedChest.id}`}
              role="dialog"
              aria-modal="true"
              aria-labelledby="chest-detail-title"
            >
              <button
                type="button"
                className="cosmetic-detail-close"
                aria-label="Закрыть"
                disabled={Boolean(isOpeningSelectedChest)}
                onClick={closeChestModal}
              >
                ×
              </button>
              {selectedReward ? (
                <div
                  className={`chest-reveal chest-reveal--${selectedReward.item.rarity}`}
                  role="status"
                >
                  <span className="chest-reveal-eyebrow">
                    {selectedReward.duplicate ? 'ПОВТОРНАЯ НАГРАДА' : 'НОВАЯ НАГРАДА'}
                  </span>
                  <div className="chest-reveal-art">
                    <CosmeticArt item={selectedReward.item} large />
                  </div>
                  <h3>{selectedReward.item.name}</h3>
                  <RarityBadge rarity={selectedReward.item.rarity} />
                  <p>
                    {selectedReward.duplicate
                      ? `Этот предмет уже есть. Начислено +${selectedReward.bonusCoins} ✦`
                      : 'Предмет добавлен в твою коллекцию!'}
                  </p>
                  <button
                    className="chest-open-button chest-reveal-close"
                    type="button"
                    onClick={closeChestModal}
                  >
                    Отлично
                  </button>
                </div>
              ) : isOpeningSelectedChest ? (
                <div className="chest-opening-stage" role="status">
                  <span className="chest-opening-icon">{selectedChest.icon}</span>
                  <h3>Открываем сундук…</h3>
                  <p>Сейчас узнаем, что внутри</p>
                  <div className="chest-roll-window">
                    <div className="chest-roll-track">
                      {[...availableRewards.slice(0, 12), ...availableRewards.slice(0, 12)].map(
                        (item, index) => (
                          <span className="chest-roll-item" key={`${item.id}-${index}`}>
                            <CosmeticArt item={item} />
                          </span>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="chest-detail-heading">
                    <span className={`chest-icon chest-icon--${selectedChest.id}`}>
                      {selectedChest.icon}
                    </span>
                    <div>
                      <span className="hub-eyebrow">ВОЗМОЖНЫЕ НАГРАДЫ</span>
                      <h3 id="chest-detail-title">{selectedChest.name}</h3>
                      <p>{selectedChest.subtitle}</p>
                    </div>
                    <strong className="chest-detail-price">
                      {selectedChest.price.toLocaleString('ru-RU')} ✦
                    </strong>
                  </div>
                  {error && <p className="hub-error">{error}</p>}
                  <div className="chest-detail-odds">
                    {selectedChest.odds.map(([rarity, chance]) => (
                      <span key={rarity} className={`chest-detail-odd cosmetic-rarity--${rarity}`}>
                        {RARITIES[rarity].label} <strong>{chance}%</strong>
                      </span>
                    ))}
                  </div>
                  <div className="chest-contents-heading">
                    <strong>Содержимое сундука</strong>
                    <span>{availableRewards.length} предметов · 1 выпадет</span>
                  </div>
                  <div className="chest-contents-grid">
                    {availableRewards.map((item) => {
                      const duplicate = inventory.some(
                        (entry) => entry.cosmetic_id === item.id,
                      )
                      const rarityChance =
                        selectedChest.odds.find(
                          ([rarity]) => rarity === item.rarity,
                        )?.[1] || 0
                      const itemChance =
                        availableRewardsByRarity[item.rarity] > 0
                          ? rarityChance / availableRewardsByRarity[item.rarity]
                          : 0
                      const formattedChance =
                        itemChance > 0 && itemChance < 0.001
                          ? '<0,001%'
                          : `${itemChance.toLocaleString('ru-RU', {
                              maximumFractionDigits: 3,
                            })}%`

                      return (
                        <article
                          className={`chest-content-item cosmetic-item-card--${item.rarity}`}
                          key={item.id}
                        >
                          <div className="chest-content-art">
                            <CosmeticArt item={item} />
                          </div>
                          <strong>{item.name}</strong>
                          <RarityBadge rarity={item.rarity} />
                          <span className="chest-content-chance">
                            {duplicate
                              ? `Дубликат · ${formattedChance}`
                              : formattedChance}
                          </span>
                        </article>
                      )
                    })}
                  </div>
                  <button
                    className="chest-open-button chest-detail-open"
                    type="button"
                    disabled={
                      loading ||
                      Boolean(busyChestId) ||
                      Boolean(openingChestId) ||
                      !availableRewards.length
                    }
                    onClick={() => handleOpenChest(selectedChest)}
                  >
                    {loading || busyChestId || openingChestId
                      ? 'Открываем…'
                      : `Открыть сундук · ${selectedChest.price.toLocaleString('ru-RU')} ✦`}
                  </button>
                </>
              )}
            </section>
          </div>,
          document.body,
        )}
    </section>
  )
}

export function CosmeticsCollectionPage({
  cosmetics,
  inventory,
  loadout,
  pieceStyle,
  pieceColor,
  loading,
  error,
  notice,
  busyCosmeticId,
  onEquip,
}) {
  const [filter, setFilter] = useState('all')
  const [rarityOrder, setRarityOrder] = useState('high-to-low')
  const [selectedCosmeticId, setSelectedCosmeticId] = useState(null)
  const cosmeticsById = useMemo(
    () => new Map(cosmetics.map((item) => [item.id, item])),
    [cosmetics],
  )
  const styleItems = useMemo(
    () => cosmetics.filter((item) => item.slot === 'style'),
    [cosmetics],
  )
  const colorItems = useMemo(
    () => cosmetics.filter((item) => item.slot === 'color'),
    [cosmetics],
  )
  const allItemsById = useMemo(
    () => new Map(cosmetics.map((item) => [item.id, item])),
    [cosmetics],
  )
  const ownedIds = useMemo(
    () => new Set(inventory.map((item) => item.cosmetic_id)),
    [inventory],
  )
  const visibleItems = useMemo(() => {
    const rarityRank = { common: 0, rare: 1, epic: 2, legendary: 3 }
    const boardStyleKeys = new Set(
      BOARD_STYLE_OPTIONS.map((option) => option.id),
    )
    const boardItems = cosmetics.filter(
      (item) =>
        item.slot === 'board' && boardStyleKeys.has(item.style_key),
    )
    const uniqueBoardItems = Array.from(
      new Map(boardItems.map((item) => [item.style_key, item])).values(),
    )
    const items =
      filter === 'all'
        ? [
            ...styleItems,
            ...colorItems,
            ...uniqueBoardItems,
          ]
        : filter === 'styles'
          ? styleItems
          : filter === 'colors'
            ? colorItems
          : filter === 'board'
            ? uniqueBoardItems
            : cosmetics.filter(
                (item) => cosmeticSlot(item.slot)?.group === filter,
              )
    const direction = rarityOrder === 'high-to-low' ? -1 : 1

    return items.sort(
      (first, second) =>
        direction * (rarityRank[first.rarity] - rarityRank[second.rarity]) ||
        first.name.localeCompare(second.name, 'ru'),
    )
  }, [colorItems, cosmetics, filter, rarityOrder, styleItems])
  const selectedCosmetic = allItemsById.get(selectedCosmeticId)
  const selectedItemChests =
    selectedCosmetic
    ? CHEST_CATALOG.filter(
        (chest) =>
          Boolean(chest.featured) === Boolean(selectedCosmetic.is_event) &&
          chest.odds.some(([rarity]) => rarity === selectedCosmetic.rarity),
      )
    : []
  const equippedCount =
    2 +
    (cosmeticsById.has(loadout.board) ? 1 : 0)

  useEffect(() => {
    if (!selectedCosmeticId) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape') setSelectedCosmeticId(null)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedCosmeticId])

  return (
    <section className="cosmetics-page">
      <div className="cosmetics-heading">
        <div>
          <span className="hub-eyebrow">ТВОЙ ШАХМАТНЫЙ СТИЛЬ</span>
          <h2>Коллекция</h2>
          <p>Выбери стиль фигур, скин каждой фигуры и доску.</p>
        </div>
        <span className="cosmetics-wallet">
          Набор {equippedCount}/3
        </span>
      </div>

      {error && <p className="hub-error">{error}</p>}
      {notice && <p className="hub-inline-message">{notice}</p>}

      <div className="loadout-panel">
        <div className="loadout-heading">
          <div>
            <span className="hub-eyebrow">АКТИВНОЕ СНАРЯЖЕНИЕ</span>
            <h3>Твой набор</h3>
          </div>
          <span>Изменения применятся в следующих партиях</span>
        </div>

        <div className="loadout-grid">
          <article className="loadout-slot loadout-slot--style">
            <span className="loadout-slot-label">Стиль фигур</span>
            <div className="loadout-slot-art">
              <CosmeticArt
                item={{ slot: 'style', style_key: pieceStyle }}
                large
              />
            </div>
            <strong>
              {
                PIECE_STYLE_OPTIONS.find(
                  (option) => option.id === pieceStyle,
                )?.label
              }
            </strong>
          </article>

          <article className="loadout-slot loadout-slot--color">
            <span className="loadout-slot-label">Цвет фигур</span>
            <div className="loadout-slot-art">
              <CosmeticArt
                item={{ slot: 'color', style_key: pieceColor }}
                large
              />
            </div>
            <strong>
              {
                PIECE_COLOR_OPTIONS.find(
                  (option) => option.id === pieceColor,
                )?.label
              }
            </strong>
          </article>

          <article className="loadout-slot">
            <span className="loadout-slot-label">Доска</span>
            <div className="loadout-slot-art">
              {cosmeticsById.has(loadout.board) ? (
                <CosmeticArt
                  item={cosmeticsById.get(loadout.board)}
                  large
                />
              ) : (
                <span className="loadout-empty">▦</span>
              )}
            </div>
            <strong>
              {cosmeticsById.get(loadout.board)?.name ||
                'Классическая доска'}
            </strong>
          </article>
        </div>
      </div>

      <div className="collection-heading">
        <div>
          <span className="hub-eyebrow">ПРЕДМЕТЫ</span>
          <h3>Каталог стилей</h3>
        </div>
        <span>
          {ownedIds.size} / {cosmetics.length} получено
        </span>
      </div>

      <div className="collection-toolbar">
        <div className="collection-filters" aria-label="Фильтр коллекции">
          {[
            ['all', 'Все'],
            ['styles', 'Стили'],
            ['colors', 'Цвета'],
            ['board', 'Доски'],
          ].map(([id, label]) => (
            <button
              className={filter === id ? 'is-selected' : ''}
              type="button"
              key={id}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="collection-sort">
          <span>Редкость</span>
          <select
            value={rarityOrder}
            onChange={(event) => setRarityOrder(event.target.value)}
          >
            <option value="high-to-low">Сначала легендарные</option>
            <option value="low-to-high">Сначала обычные</option>
          </select>
        </label>
      </div>

      {loading ? (
        <p className="hub-note">Загружаем коллекцию…</p>
      ) : visibleItems.length ? (
        <div className="cosmetic-collection-grid">
          {visibleItems.map((item) => {
            const owned = ownedIds.has(item.id)
            const equipped =
              item.slot === 'style'
                ? pieceStyle === item.style_key
                : item.slot === 'color'
                  ? pieceColor === item.style_key
                  : loadout[item.slot] === item.id

            return (
              <article
                className={[
                  'cosmetic-item-card',
                  `cosmetic-item-card--${item.rarity}`,
                  owned ? '' : 'is-locked',
                ].join(' ')}
                key={item.id}
              >
                <button
                  type="button"
                  className="cosmetic-item-details"
                  aria-label={`Подробнее: ${item.name}`}
                  onClick={() => setSelectedCosmeticId(item.id)}
                >
                  <span className="cosmetic-item-art">
                    <CosmeticArt item={item} large />
                  </span>
                  <span className="cosmetic-item-copy">
                    <span>
                      {item.slot === 'style'
                        ? 'Стиль фигур'
                        : item.slot === 'color'
                          ? 'Цвет фигур'
                          : cosmeticSlot(item.slot)?.label || item.slot}
                    </span>
                    <strong>{item.name}</strong>
                    <span className={`cosmetic-ownership ${owned ? 'is-owned' : ''}`}>
                      {owned ? 'Получен' : 'Не получен'}
                    </span>
                  </span>
                  <RarityBadge rarity={item.rarity} />
                </button>
                <button
                  type="button"
                  className={equipped ? 'is-equipped' : ''}
                  disabled={!owned || equipped || busyCosmeticId === item.id}
                  onClick={() => onEquip(item)}
                >
                  {equipped
                    ? 'Экипировано'
                    : !owned
                      ? 'Пока недоступно'
                    : busyCosmeticId === item.id
                      ? 'Сохраняем…'
                      : 'Экипировать'}
                </button>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="cosmetics-empty">
          <span aria-hidden="true">♞</span>
          <h3>Предметы не найдены</h3>
          <p>В этой категории пока нет стилей.</p>
        </div>
      )}

      {selectedCosmetic && (
        createPortal(
          <div
            className="cosmetic-detail-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSelectedCosmeticId(null)
            }}
          >
            <section
              className={`cosmetic-detail-modal cosmetic-item-card--${selectedCosmetic.rarity}`}
              role="dialog"
              aria-modal="true"
              aria-labelledby="cosmetic-detail-title"
            >
              <button
                type="button"
                className="cosmetic-detail-close"
                aria-label="Закрыть"
                onClick={() => setSelectedCosmeticId(null)}
              >
                ×
              </button>
              <div className={`cosmetic-detail-preview cosmetic-detail-preview--${selectedCosmetic.slot}`}>
                {cosmeticSlot(selectedCosmetic.slot)?.group === 'pieces' ? (
                  <CosmeticPieceShowcase item={selectedCosmetic} />
                ) : (
                  <CosmeticArt item={selectedCosmetic} large />
                )}
              </div>
              <div className="cosmetic-detail-content">
                <span className="cosmetic-detail-slot">
                  {selectedCosmetic.slot === 'style'
                    ? 'Стиль фигур'
                    : selectedCosmetic.slot === 'color'
                      ? 'Цвет фигур'
                      : cosmeticSlot(selectedCosmetic.slot)?.label ||
                        selectedCosmetic.slot}
                </span>
                <h3 id="cosmetic-detail-title">{selectedCosmetic.name}</h3>
                <div className="cosmetic-detail-badges">
                  <RarityBadge rarity={selectedCosmetic.rarity} />
                  <span className={`cosmetic-ownership ${ownedIds.has(selectedCosmetic.id) ? 'is-owned' : ''}`}>
                    {ownedIds.has(selectedCosmetic.id) ? 'В коллекции' : 'Пока не получен'}
                  </span>
                </div>
                <p className="cosmetic-detail-description">
                  {selectedCosmetic.description || 'Косметический предмет для шахмат.'}
                </p>
                <div className="cosmetic-detail-sources">
                  <strong>Где найти</strong>
                  {selectedItemChests.length ? (
                    selectedItemChests.map((chest) => {
                      const chance = chest.odds.find(
                        ([rarity]) => rarity === selectedCosmetic.rarity,
                      )?.[1]

                      return (
                        <div className="cosmetic-detail-source" key={chest.id}>
                          <span aria-hidden="true">{chest.icon}</span>
                          <span>{chest.name}</span>
                          <strong>{chance}%</strong>
                        </div>
                      )
                    })
                  ) : (
                    <p>Сейчас не выпадает из доступных сундуков.</p>
                  )}
                </div>
                {ownedIds.has(selectedCosmetic.id) && (
                  <button
                    type="button"
                    className="cosmetic-detail-equip"
                    disabled={
                      (selectedCosmetic.slot === 'style'
                        ? pieceStyle === selectedCosmetic.style_key
                        : selectedCosmetic.slot === 'color'
                          ? pieceColor === selectedCosmetic.style_key
                          : loadout[selectedCosmetic.slot] ===
                            selectedCosmetic.id) ||
                      busyCosmeticId === selectedCosmetic.id
                    }
                    onClick={() => onEquip(selectedCosmetic)}
                  >
                    {(selectedCosmetic.slot === 'style'
                      ? pieceStyle === selectedCosmetic.style_key
                      : selectedCosmetic.slot === 'color'
                        ? pieceColor === selectedCosmetic.style_key
                        : loadout[selectedCosmetic.slot] ===
                          selectedCosmetic.id)
                      ? 'Уже экипировано'
                      : busyCosmeticId === selectedCosmetic.id
                        ? 'Сохраняем…'
                        : 'Экипировать'}
                  </button>
                )}
              </div>
            </section>
          </div>,
          document.body,
        )
      )}
    </section>
  )
}
