import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { useOutletContext, useParams } from 'react-router-dom'

import {
  runSavingOperation,
  toUserFacingErrorMessage,
  type PurchaseFilter,
  type PurchaseItemView,
  type PurchaseView,
} from '../../application'
import {
  PURCHASE_STATUSES,
  type Event,
  type Image,
  type ItemRecord,
  type PurchaseStatus,
  type PurchaseStatusCommand,
} from '../../domain'
import { useAppStatus } from '../shell/AppStatus'
import {
  CircleIdentity,
  CircleImageDialog,
  sharedCircleImageUrls,
  useImageUrls,
  type CircleImageTarget,
  type CircleImageUrls,
} from '../shopping/CircleIdentity'

/** 買い物モード画面が利用するApplication Controller境界。 */
export interface ShoppingModeController {
  getSummary(eventId: string, filter: PurchaseFilter): Promise<PurchaseView>
  /** 拡大表示用のサークル画像を読み込む。ダイアログを開いたときだけ呼ばれる。 */
  getCircleImage(circleId: string): Promise<Image | undefined>
  changeStatus(
    itemId: string,
    command: PurchaseStatusCommand,
  ): Promise<ItemRecord>
}

type PageState =
  | { phase: 'loading' }
  | { phase: 'ready'; view: PurchaseView }
  | { phase: 'error'; message: string }

type StatusPresentation = {
  label: string
  symbol: string
}

const statusPresentations: Readonly<
  Record<PurchaseStatus, StatusPresentation>
> = {
  unprocessed: { label: '未処理', symbol: '○' },
  purchased: { label: '購入済み', symbol: '✓' },
  'sold-out': { label: '売り切れ', symbol: '×' },
  skipped: { label: '見送り', symbol: '－' },
}

const filters: readonly PurchaseFilter[] = ['all', ...PURCHASE_STATUSES]

function formatMoney(value: number): string {
  return `${value.toLocaleString('ja-JP')}円`
}

function actualAmount(item: ItemRecord): number {
  if (
    item.status !== 'purchased' ||
    item.actualUnitPrice === null ||
    item.purchasedQuantity === null
  ) {
    return 0
  }
  return item.actualUnitPrice * item.purchasedQuantity
}

function updateViewAfterSave(
  view: PurchaseView,
  previous: PurchaseItemView,
  savedItem: ItemRecord,
): PurchaseView {
  const nextActualAmount = actualAmount(savedItem)
  const counts = { ...view.counts }

  if (previous.item.status !== savedItem.status) {
    counts[previous.item.status] -= 1
    counts[savedItem.status] += 1
  }

  const savedView: PurchaseItemView = {
    ...previous,
    item: savedItem,
    actualAmount: nextActualAmount,
  }
  const remainsVisible =
    view.filter === 'all' || view.filter === savedItem.status

  return {
    ...view,
    items: remainsVisible
      ? view.items.map((entry) =>
          entry.item.id === savedItem.id ? savedView : entry,
        )
      : view.items.filter((entry) => entry.item.id !== savedItem.id),
    counts,
    actualTotal:
      view.actualTotal - previous.actualAmount + nextActualAmount,
  }
}

function parseIntegerInput(
  value: string,
  minimum: number,
  label: string,
): { value?: number; error?: string } {
  if (!/^\d+$/.test(value)) {
    return { error: `${label}は${minimum}以上の整数で入力してください。` }
  }

  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    return { error: `${label}は${minimum}以上の整数で入力してください。` }
  }

  return { value: parsed }
}

export function PurchaseResultDialog({
  entry,
  busy,
  onCancel,
  onConfirm,
}: {
  entry: PurchaseItemView
  busy: boolean
  onCancel: () => void
  onConfirm: (actualUnitPrice: number, purchasedQuantity: number) => void
}) {
  const item = entry.item
  const unitPriceRef = useRef<HTMLInputElement>(null)
  const [actualUnitPrice, setActualUnitPrice] = useState(
    String(item.actualUnitPrice ?? item.plannedUnitPrice),
  )
  const [purchasedQuantity, setPurchasedQuantity] = useState(
    String(item.purchasedQuantity ?? item.desiredQuantity),
  )
  const [errors, setErrors] = useState<{
    actualUnitPrice?: string
    purchasedQuantity?: string
    actualAmount?: string
  }>({})

  useEffect(() => {
    unitPriceRef.current?.focus()
  }, [])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const price = parseIntegerInput(actualUnitPrice, 0, '実際の単価')
    const quantity = parseIntegerInput(purchasedQuantity, 1, '購入数')
    const actualAmountIsSafe =
      price.value === undefined ||
      quantity.value === undefined ||
      Number.isSafeInteger(price.value * quantity.value)

    const nextErrors = {
      actualUnitPrice: price.error,
      purchasedQuantity: quantity.error,
      actualAmount: actualAmountIsSafe
        ? undefined
        : '実績金額が安全な整数の範囲を超えています。',
    }
    setErrors(nextErrors)

    if (
      price.value === undefined ||
      quantity.value === undefined ||
      !actualAmountIsSafe
    ) {
      return
    }

    onConfirm(price.value, quantity.value)
  }

  return (
    <div className="dialog-backdrop">
      <section
        className="purchase-result-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="purchase-result-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !busy) onCancel()
        }}
      >
        <div>
          <p className="purchase-result-dialog__circle">{entry.circle.name}</p>
          <h2 id="purchase-result-title">「{item.name}」の購入結果</h2>
          <p>実際の単価と購入数を確認してください。</p>
        </div>
        <form className="purchase-result-form" onSubmit={submit} noValidate>
          <label className="form-field">
            <span>実際の単価（円）</span>
            <input
              ref={unitPriceRef}
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={actualUnitPrice}
              disabled={busy}
              aria-invalid={errors.actualUnitPrice ? 'true' : 'false'}
              aria-describedby={
                errors.actualUnitPrice ? 'actual-unit-price-error' : undefined
              }
              onChange={(event) => setActualUnitPrice(event.target.value)}
            />
            {errors.actualUnitPrice && (
              <span
                className="form-field__error"
                id="actual-unit-price-error"
              >
                {errors.actualUnitPrice}
              </span>
            )}
          </label>
          <label className="form-field">
            <span>購入数</span>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={purchasedQuantity}
              disabled={busy}
              aria-invalid={errors.purchasedQuantity ? 'true' : 'false'}
              aria-describedby={
                errors.purchasedQuantity
                  ? 'purchased-quantity-error'
                  : undefined
              }
              onChange={(event) => setPurchasedQuantity(event.target.value)}
            />
            {errors.purchasedQuantity && (
              <span
                className="form-field__error"
                id="purchased-quantity-error"
              >
                {errors.purchasedQuantity}
              </span>
            )}
          </label>
          {errors.actualAmount && (
            <p className="form-field__error" role="alert">
              {errors.actualAmount}
            </p>
          )}
          <div className="purchase-result-dialog__actions">
            <button
              className="button button--secondary"
              type="button"
              disabled={busy}
              onClick={onCancel}
            >
              キャンセル
            </button>
            <button
              className="button button--primary"
              type="submit"
              disabled={busy}
            >
              {busy ? '保存中です…' : '購入済みとして保存'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

function PurchaseItemCard({
  entry,
  busy,
  onSelectStatus,
}: {
  entry: PurchaseItemView
  busy: boolean
  onSelectStatus: (status: PurchaseStatus) => void
}) {
  const { item } = entry
  const currentStatus = statusPresentations[item.status]

  return (
    <article
      className="purchase-item-card"
      aria-labelledby={`purchase-item-${item.id}`}
    >
      <header className="purchase-item-card__header">
        <div>
          <h3 id={`purchase-item-${item.id}`}>{item.name}</h3>
          <p>
            予定 {formatMoney(item.plannedUnitPrice)} × {item.desiredQuantity}点
          </p>
        </div>
        <span
          className={`purchase-status purchase-status--${item.status}`}
          aria-label={`現在の状態: ${currentStatus.label}`}
        >
          <span aria-hidden="true">{currentStatus.symbol}</span>
          {currentStatus.label}
        </span>
      </header>

      {item.status === 'purchased' && (
        <p className="purchase-item-card__actual">
          実績 {formatMoney(item.actualUnitPrice ?? 0)} ×{' '}
          {item.purchasedQuantity ?? 0}点
          <strong>{formatMoney(entry.actualAmount)}</strong>
        </p>
      )}

      <div
        className="purchase-status-actions"
        role="group"
        aria-label={`${item.name}の購入状態`}
      >
        {PURCHASE_STATUSES.map((status) => {
          const presentation = statusPresentations[status]
          return (
            <button
              className={`purchase-status-action purchase-status-action--${status}`}
              key={status}
              type="button"
              disabled={busy}
              aria-pressed={item.status === status}
              aria-label={`${item.name}を${presentation.label}に変更`}
              onClick={() => onSelectStatus(status)}
            >
              <span aria-hidden="true">{presentation.symbol}</span>
              <span>{presentation.label}</span>
            </button>
          )
        })}
      </div>
    </article>
  )
}

export function ShoppingModePage({
  controller,
  imageUrls = sharedCircleImageUrls,
}: {
  controller: ShoppingModeController
  imageUrls?: CircleImageUrls
}) {
  const { eventId = '' } = useParams()
  const { event } = useOutletContext<{ event: Event }>()
  const appStatus = useAppStatus()
  const [filter, setFilter] = useState<PurchaseFilter>('all')
  const [reloadCount, setReloadCount] = useState(0)
  const [savingItemId, setSavingItemId] = useState<string | null>(null)
  const [purchaseDialogEntry, setPurchaseDialogEntry] =
    useState<PurchaseItemView | null>(null)
  const [state, setState] = useState<PageState>({ phase: 'loading' })
  const [imageTarget, setImageTarget] = useState<CircleImageTarget | null>(null)
  const thumbnailUrls = useImageUrls(
    state.phase === 'ready' ? state.view.thumbnails : undefined,
    imageUrls,
  )

  useEffect(() => {
    let active = true
    setState({ phase: 'loading' })

    void controller.getSummary(eventId, filter).then(
      (view) => {
        if (active) setState({ phase: 'ready', view })
      },
      (error: unknown) => {
        if (active) {
          setState({
            phase: 'error',
            message: toUserFacingErrorMessage(error),
          })
        }
      },
    )

    return () => {
      active = false
    }
  }, [controller, eventId, filter, reloadCount])

  const retry = useCallback(() => {
    setReloadCount((count) => count + 1)
  }, [])

  const saveStatus = useCallback(
    async (
      entry: PurchaseItemView,
      command: PurchaseStatusCommand,
    ): Promise<boolean> => {
      if (savingItemId) return false
      setSavingItemId(entry.item.id)

      try {
        await runSavingOperation({
          execute: () => controller.changeStatus(entry.item.id, command),
          updateScreen: (savedItem) => {
            setState((current) =>
              current.phase === 'ready'
                ? {
                    phase: 'ready',
                    view: updateViewAfterSave(current.view, entry, savedItem),
                  }
                : current,
            )
          },
          notifier: appStatus,
          processingMessage: '購入状態を保存しています。',
          savedMessage: '購入状態を保存しました。',
        })
        return true
      } catch {
        return false
      } finally {
        setSavingItemId(null)
      }
    },
    [appStatus, controller, savingItemId],
  )

  const selectStatus = (
    entry: PurchaseItemView,
    status: PurchaseStatus,
  ) => {
    if (status === 'purchased') {
      setPurchaseDialogEntry(entry)
      return
    }
    void saveStatus(entry, { status })
  }

  const counts =
    state.phase === 'ready'
      ? state.view.counts
      : { unprocessed: 0, purchased: 0, 'sold-out': 0, skipped: 0 }
  const totalCount = Object.values(counts).reduce(
    (total, count) => total + count,
    0,
  )
  const groupedItems =
    state.phase === 'ready'
      ? Array.from(
          state.view.items.reduce((groups, entry) => {
            const group = groups.get(entry.circle.id)
            if (group) group.items.push(entry)
            else groups.set(entry.circle.id, { entry, items: [entry] })
            return groups
          }, new Map<string, { entry: PurchaseItemView; items: PurchaseItemView[] }>()),
          ([circleId, group]) => ({ circleId, ...group }),
        )
      : []

  return (
    <section className="shopping-mode-page" aria-labelledby="shopping-mode-title">
      <header className="shopping-mode-page__header">
        <div>
          <p className="shopping-mode-page__event-name">{event.name}</p>
          <h1 id="shopping-mode-title">買い物モード</h1>
        </div>
        {state.phase === 'ready' && (
          <p className="shopping-mode-page__total">
            実績合計 <strong>{formatMoney(state.view.actualTotal)}</strong>
          </p>
        )}
      </header>

      <div className="purchase-filters" aria-label="購入状態で絞り込み">
        {filters.map((value) => {
          const label =
            value === 'all' ? 'すべて' : statusPresentations[value].label
          const count = value === 'all' ? totalCount : counts[value]
          return (
            <button
              key={value}
              type="button"
              className="purchase-filter"
              aria-label={`${label} ${count}件`}
              aria-pressed={filter === value}
              disabled={savingItemId !== null}
              onClick={() => setFilter(value)}
            >
              <span>{label}</span>
              <strong aria-hidden="true">{count}</strong>
            </button>
          )
        })}
      </div>

      {state.phase === 'loading' && (
        <p role="status">買い物情報を読み込んでいます。</p>
      )}

      {state.phase === 'error' && (
        <div className="shopping-mode-page__message">
          <p role="alert">{state.message}</p>
          <button type="button" onClick={retry}>
            再試行
          </button>
        </div>
      )}

      {state.phase === 'ready' && state.view.items.length === 0 && (
        <p className="shopping-mode-page__empty">
          この状態の頒布物はありません。
        </p>
      )}

      {groupedItems.map(({ circleId, entry, items }) => (
        <section
          className="purchase-circle"
          key={circleId}
          aria-labelledby={`purchase-circle-${circleId}`}
        >
          <header className="purchase-circle__header">
            <CircleIdentity
              circle={entry.circle}
              thumbnailUrl={thumbnailUrls[circleId]}
              onOpenImage={setImageTarget}
            >
              <h2 id={`purchase-circle-${circleId}`}>{entry.circle.name}</h2>
              <p>スペース {entry.circle.spaceNumber || '未設定'}</p>
            </CircleIdentity>
          </header>
          <div className="purchase-circle__items">
            {items.map((itemEntry) => (
              <PurchaseItemCard
                key={itemEntry.item.id}
                entry={itemEntry}
                busy={savingItemId !== null}
                onSelectStatus={(status) => selectStatus(itemEntry, status)}
              />
            ))}
          </div>
        </section>
      ))}

      {imageTarget && (
        <CircleImageDialog
          key={imageTarget.id}
          circleName={imageTarget.name}
          loadImage={() => controller.getCircleImage(imageTarget.id)}
          imageUrls={imageUrls}
          onClose={() => setImageTarget(null)}
        />
      )}

      {purchaseDialogEntry && (
        <PurchaseResultDialog
          entry={purchaseDialogEntry}
          busy={savingItemId === purchaseDialogEntry.item.id}
          onCancel={() => setPurchaseDialogEntry(null)}
          onConfirm={(actualUnitPrice, purchasedQuantity) => {
            void saveStatus(purchaseDialogEntry, {
              status: 'purchased',
              actualUnitPrice,
              purchasedQuantity,
            }).then((saved) => {
              if (saved) setPurchaseDialogEntry(null)
            })
          }}
        />
      )}
    </section>
  )
}
