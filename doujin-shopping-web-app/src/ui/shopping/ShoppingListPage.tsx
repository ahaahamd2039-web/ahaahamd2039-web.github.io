import { useCallback, useEffect, useState } from 'react'
import { useOutletContext, useParams } from 'react-router-dom'

import {
  runSavingOperation,
  toUserFacingErrorMessage,
  type CircleImageFiles,
  type ShoppingListView,
} from '../../application'
import type {
  CircleInput,
  CircleOrder,
  CirclePatch,
  CircleRecord,
  Event,
  Image,
  ItemInput,
  ItemPatch,
  ItemRecord,
} from '../../domain'
import { ConfirmDialog } from '../events/ConfirmDialog'
import { useAppStatus } from '../shell/AppStatus'
import { CircleForm } from './CircleForm'
import {
  CircleIdentity,
  CircleImageDialog,
  sharedCircleImageUrls,
  useImageUrls,
  type CircleImageTarget,
  type CircleImageUrls,
} from './CircleIdentity'
import { ItemForm } from './ItemForm'

/** 買い物リスト画面が利用するApplication Controller境界。 */
export interface ShoppingListController {
  getShoppingList(eventId: string, order: CircleOrder): Promise<ShoppingListView>
  /** 拡大表示用のサークル画像を読み込む。ダイアログを開いたときだけ呼ばれる。 */
  getCircleImage(circleId: string): Promise<Image | undefined>
  createCircle(
    eventId: string,
    input: CircleInput,
    files?: CircleImageFiles,
  ): Promise<CircleRecord>
  updateCircle(
    circleId: string,
    patch: CirclePatch,
    files?: CircleImageFiles,
  ): Promise<CircleRecord>
  createItem(circleId: string, input: ItemInput): Promise<ItemRecord>
  updateItem(itemId: string, patch: ItemPatch): Promise<ItemRecord>
  deleteCircle(circleId: string): Promise<void>
  deleteItem(itemId: string): Promise<void>
  reorderCircles(
    eventId: string,
    orderedCircleIds: readonly string[],
  ): Promise<CircleRecord[]>
}

type PageState =
  | { phase: 'loading' }
  | { phase: 'ready'; view: ShoppingListView }
  | { phase: 'error'; message: string }

type EditorState =
  | { kind: 'circle-create' }
  | { kind: 'circle-edit'; circle: CircleRecord }
  | { kind: 'item-create'; circleId: string }
  | { kind: 'item-edit'; item: ItemRecord }
  | null

type DeletionTarget =
  | { kind: 'circle'; id: string; name: string }
  | { kind: 'item'; id: string; name: string }

const orderLabels: Readonly<Record<CircleOrder, string>> = {
  priority: '優先度順',
  'space-number': 'スペース番号順',
  manual: '手動順',
}

const priorityLabels: Readonly<Record<CircleRecord['priority'], string>> = {
  high: '高',
  normal: '通常',
  low: '低',
}

function formatMoney(value: number): string {
  return `${value.toLocaleString('ja-JP')}円`
}

export function ShoppingListPage({
  controller,
  imageUrls = sharedCircleImageUrls,
}: {
  controller: ShoppingListController
  imageUrls?: CircleImageUrls
}) {
  const { eventId = '' } = useParams()
  const { event } = useOutletContext<{ event: Event }>()
  const appStatus = useAppStatus()
  const [order, setOrder] = useState<CircleOrder>('priority')
  const [reloadCount, setReloadCount] = useState(0)
  const [isSavingOrder, setIsSavingOrder] = useState(false)
  const [editor, setEditor] = useState<EditorState>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeletionTarget | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [state, setState] = useState<PageState>({ phase: 'loading' })
  const [imageTarget, setImageTarget] = useState<CircleImageTarget | null>(null)
  const thumbnailUrls = useImageUrls(
    state.phase === 'ready' ? state.view.thumbnails : undefined,
    imageUrls,
  )

  useEffect(() => {
    let active = true
    setState({ phase: 'loading' })

    void controller.getShoppingList(eventId, order).then(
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
  }, [controller, eventId, order, reloadCount])

  const retry = useCallback(() => {
    setReloadCount((count) => count + 1)
  }, [])

  const moveCircle = useCallback(
    async (circleId: string, direction: -1 | 1) => {
      if (state.phase !== 'ready' || isSavingOrder) return
      const currentIndex = state.view.circles.findIndex(
        ({ circle }) => circle.id === circleId,
      )
      const targetIndex = currentIndex + direction
      if (currentIndex < 0 || targetIndex < 0 || targetIndex >= state.view.circles.length) {
        return
      }

      const reorderedViews = [...state.view.circles]
      ;[reorderedViews[currentIndex], reorderedViews[targetIndex]] = [
        reorderedViews[targetIndex],
        reorderedViews[currentIndex],
      ]
      const orderedIds = reorderedViews.map(({ circle }) => circle.id)

      setIsSavingOrder(true)
      try {
        await runSavingOperation({
          execute: () => controller.reorderCircles(eventId, orderedIds),
          updateScreen: (savedCircles) => {
            const savedById = new Map(savedCircles.map((circle) => [circle.id, circle]))
            setState({
              phase: 'ready',
              view: {
                ...state.view,
                circles: reorderedViews.map((circleView) => ({
                  ...circleView,
                  circle: savedById.get(circleView.circle.id) ?? circleView.circle,
                })),
              },
            })
          },
          notifier: appStatus,
          processingMessage: '手動順を保存しています。',
          savedMessage: '手動順を保存しました。',
        })
      } catch {
        // 保存失敗の案内は共通ステータス領域へ表示する。
      } finally {
        setIsSavingOrder(false)
      }
    },
    [appStatus, controller, eventId, isSavingOrder, state],
  )

  const deleteEntity = useCallback(async () => {
    if (!deleteTarget || deleting) return

    setDeleting(true)
    try {
      const entityLabel = deleteTarget.kind === 'circle' ? 'サークル' : '頒布物'
      await runSavingOperation({
        execute: () =>
          deleteTarget.kind === 'circle'
            ? controller.deleteCircle(deleteTarget.id)
            : controller.deleteItem(deleteTarget.id),
        updateScreen: () => {
          setDeleteTarget(null)
          setReloadCount((count) => count + 1)
        },
        notifier: appStatus,
        processingMessage: `${entityLabel}を削除しています。`,
        savedMessage: `${entityLabel}を削除しました。`,
      })
    } catch {
      // 共通通知に未保存エラーが表示されるため、表示中のデータは維持する。
    } finally {
      setDeleting(false)
    }
  }, [appStatus, controller, deleteTarget, deleting])

  return (
    <section className="shopping-list-page" aria-labelledby="shopping-list-title">
      <header className="shopping-list-page__header">
        <div>
          <p className="shopping-list-page__event-name">{event.name}</p>
          <h1 id="shopping-list-title">買い物リスト</h1>
        </div>
        {state.phase === 'ready' && (
          <p className="shopping-list-page__grand-total">
            予定合計 <strong>{formatMoney(state.view.plannedTotal)}</strong>
          </p>
        )}
      </header>

      <div className="shopping-list-page__actions">
        <button
          className="button button--primary"
          type="button"
          disabled={state.phase !== 'ready'}
          onClick={() => setEditor({ kind: 'circle-create' })}
        >
          サークルを追加
        </button>
      </div>

      <div className="shopping-list-page__sort">
        <label htmlFor="circle-order">サークルの並び順</label>
        <select
          id="circle-order"
          value={order}
          disabled={isSavingOrder}
          onChange={(event) => setOrder(event.target.value as CircleOrder)}
        >
          {(Object.keys(orderLabels) as CircleOrder[]).map((value) => (
            <option key={value} value={value}>
              {orderLabels[value]}
            </option>
          ))}
        </select>
      </div>

      {state.phase === 'loading' && <p role="status">買い物リストを読み込んでいます。</p>}

      {state.phase === 'error' && (
        <div className="shopping-list-page__message">
          <p role="alert">{state.message}</p>
          <button type="button" onClick={retry}>再試行</button>
        </div>
      )}

      {state.phase === 'ready' && state.view.circles.length === 0 && (
        <p className="shopping-list-page__empty">サークルはまだ登録されていません。</p>
      )}

      {state.phase === 'ready' && state.view.circles.length > 0 && (
        <div className="circle-list">
          {state.view.circles.map((circleView, index) => (
            <article
              className="circle-card"
              key={circleView.circle.id}
              aria-labelledby={`circle-${circleView.circle.id}`}
            >
              <header className="circle-card__header">
                <CircleIdentity
                  circle={circleView.circle}
                  thumbnailUrl={thumbnailUrls[circleView.circle.id]}
                  onOpenImage={setImageTarget}
                >
                  <h2 id={`circle-${circleView.circle.id}`}>
                    {circleView.circle.name}
                  </h2>
                  <p>
                    スペース {circleView.circle.spaceNumber || '未設定'}
                    <span aria-hidden="true"> ・ </span>
                    優先度 {priorityLabels[circleView.circle.priority]}
                  </p>
                </CircleIdentity>
                <div className="circle-card__header-actions">
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={() => setEditor({ kind: 'circle-edit', circle: circleView.circle })}
                  >
                    編集
                  </button>
                  <button
                    className="button button--danger-secondary"
                    type="button"
                    aria-label={`${circleView.circle.name}を削除`}
                    onClick={() => setDeleteTarget({
                      kind: 'circle',
                      id: circleView.circle.id,
                      name: circleView.circle.name,
                    })}
                  >
                    削除
                  </button>
                  {order === 'manual' && (
                    <div className="circle-card__order-actions" aria-label={`${circleView.circle.name}の手動順`}>
                      <button
                        type="button"
                        disabled={index === 0 || isSavingOrder}
                        aria-label={`${circleView.circle.name}を上へ移動`}
                        onClick={() => void moveCircle(circleView.circle.id, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={index === state.view.circles.length - 1 || isSavingOrder}
                        aria-label={`${circleView.circle.name}を下へ移動`}
                        onClick={() => void moveCircle(circleView.circle.id, 1)}
                      >
                        ↓
                      </button>
                    </div>
                  )}
                </div>
              </header>

              <div className="circle-card__item-actions">
                <button
                  className="button button--secondary"
                  type="button"
                  onClick={() => setEditor({ kind: 'item-create', circleId: circleView.circle.id })}
                >
                  頒布物を追加
                </button>
              </div>

              {circleView.items.length === 0 ? (
                <p className="circle-card__empty">頒布物はまだ登録されていません。</p>
              ) : (
                <ul className="item-list">
                  {circleView.items.map(({ item, plannedAmount }) => (
                    <li className="item-list__item" key={item.id}>
                      <div>
                        <h3>{item.name}</h3>
                        <p>
                          {formatMoney(item.plannedUnitPrice)} × {item.desiredQuantity}点
                        </p>
                      </div>
                      <div className="item-list__actions">
                        <strong>{formatMoney(plannedAmount)}</strong>
                        <button
                          className="button button--secondary"
                          type="button"
                          onClick={() => setEditor({ kind: 'item-edit', item })}
                        >
                          編集
                        </button>
                        <button
                          className="button button--danger-secondary"
                          type="button"
                          aria-label={`${item.name}を削除`}
                          onClick={() => setDeleteTarget({
                            kind: 'item',
                            id: item.id,
                            name: item.name,
                          })}
                        >
                          削除
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <p className="circle-card__total">
                サークル小計 <strong>{formatMoney(circleView.plannedTotal)}</strong>
              </p>
            </article>
          ))}
        </div>
      )}
      {editor?.kind === 'circle-create' && (
        <CircleForm
          manualOrder={state.phase === 'ready' ? state.view.circles.length : 0}
          imageUrls={imageUrls}
          save={(input, files) => controller.createCircle(eventId, input, files)}
          onSaved={() => {
            setEditor(null)
            setReloadCount((count) => count + 1)
          }}
          onCancel={() => setEditor(null)}
        />
      )}

      {editor?.kind === 'circle-edit' && (
        <CircleForm
          initialCircle={editor.circle}
          manualOrder={editor.circle.manualOrder}
          initialThumbnailUrl={thumbnailUrls[editor.circle.id]}
          imageUrls={imageUrls}
          save={(input, files) => controller.updateCircle(editor.circle.id, input, files)}
          onSaved={() => {
            setEditor(null)
            setReloadCount((count) => count + 1)
          }}
          onCancel={() => setEditor(null)}
        />
      )}

      {editor?.kind === 'item-create' && (
        <ItemForm
          save={(input) => controller.createItem(editor.circleId, input)}
          onSaved={() => {
            setEditor(null)
            setReloadCount((count) => count + 1)
          }}
          onCancel={() => setEditor(null)}
        />
      )}

      {editor?.kind === 'item-edit' && (
        <ItemForm
          initialItem={editor.item}
          save={(input) => controller.updateItem(editor.item.id, input)}
          onSaved={() => {
            setEditor(null)
            setReloadCount((count) => count + 1)
          }}
          onCancel={() => setEditor(null)}
        />
      )}

      {imageTarget && (
        <CircleImageDialog
          key={imageTarget.id}
          circleName={imageTarget.name}
          loadImage={() => controller.getCircleImage(imageTarget.id)}
          imageUrls={imageUrls}
          onClose={() => setImageTarget(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title={`${deleteTarget.kind === 'circle' ? 'サークル' : '頒布物'}を削除しますか？`}
          description={`「${deleteTarget.name}」を削除します。この操作は元に戻せません。`}
          confirmLabel={`${deleteTarget.kind === 'circle' ? 'サークル' : '頒布物'}を削除`}
          busy={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void deleteEntity()}
        />
      )}
    </section>
  )
}
