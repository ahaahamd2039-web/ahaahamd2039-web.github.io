import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  confirmEventDeletion,
  runSavingOperation,
  toUserFacingErrorMessage,
  type EventController,
} from '../../application'
import type { DateOrder, Event } from '../../domain'
import { AppShell } from '../shell/AppShell'
import { useAppStatus } from '../shell/AppStatus'
import { ConfirmDialog } from './ConfirmDialog'
import { DataManagement, type BackupController } from './DataManagement'

export type EventManagementController = Pick<
  EventController,
  'listEvents' | 'createEvent' | 'updateEvent' | 'deleteEvent'
>

type ListState =
  | { phase: 'loading' }
  | { phase: 'ready'; events: Event[] }
  | { phase: 'error'; message: string }

export function EventListPage({
  controller,
  backupController,
}: {
  controller: EventManagementController
  backupController?: BackupController
}) {
  const [order, setOrder] = useState<DateOrder>('date-asc')
  const [listState, setListState] = useState<ListState>({ phase: 'loading' })
  const [reloadCount, setReloadCount] = useState(0)
  const [deleteTarget, setDeleteTarget] = useState<Event | null>(null)
  const [deleting, setDeleting] = useState(false)
  const notifier = useAppStatus()

  useEffect(() => {
    let active = true
    setListState({ phase: 'loading' })

    void controller.listEvents(order).then(
      (events) => {
        if (active) setListState({ phase: 'ready', events })
      },
      (error: unknown) => {
        if (active) {
          setListState({
            phase: 'error',
            message: toUserFacingErrorMessage(error),
          })
        }
      },
    )

    return () => {
      active = false
    }
  }, [controller, order, reloadCount])

  const retry = useCallback(() => {
    setReloadCount((count) => count + 1)
  }, [])

  const deleteEvent = useCallback(async () => {
    if (!deleteTarget || deleting) return

    setDeleting(true)
    try {
      await runSavingOperation({
        execute: () =>
          controller.deleteEvent(confirmEventDeletion(deleteTarget.id)),
        updateScreen: () => {
          setListState((current) =>
            current.phase === 'ready'
              ? {
                  phase: 'ready',
                  events: current.events.filter(
                    (event) => event.id !== deleteTarget.id,
                  ),
                }
              : current,
          )
          setDeleteTarget(null)
        },
        notifier,
        processingMessage: 'イベントを削除しています。',
        savedMessage: 'イベントを削除しました。',
      })
    } catch {
      // 共通通知に未保存エラーが表示されるため、一覧は変更しない。
    } finally {
      setDeleting(false)
    }
  }, [controller, deleteTarget, deleting, notifier])

  return (
    <AppShell>
      <section className="event-list-page" aria-labelledby="event-list-title">
        <div className="page-heading">
          <div>
            <h1 id="event-list-title">イベント一覧</h1>
            <p>参加するイベントごとに買い物計画を管理します。</p>
          </div>
          <Link className="button button--primary" to="/events/new">
            新しいイベント
          </Link>
        </div>

        <label className="sort-control">
          <span>開催日の並び順</span>
          <select
            value={order}
            onChange={(event) => setOrder(event.target.value as DateOrder)}
          >
            <option value="date-asc">昇順（近い日付から）</option>
            <option value="date-desc">降順（遠い日付から）</option>
          </select>
        </label>

        {listState.phase === 'loading' && <p role="status">読み込み中です。</p>}

        {listState.phase === 'error' && (
          <div className="inline-message inline-message--error">
            <p role="alert">{listState.message}</p>
            <button className="button button--secondary" type="button" onClick={retry}>
              再試行
            </button>
          </div>
        )}

        {listState.phase === 'ready' && listState.events.length === 0 && (
          <div className="empty-state">
            <p>登録されたイベントはありません。</p>
            <Link className="button button--primary" to="/events/new">
              最初のイベントを作成
            </Link>
          </div>
        )}

        {listState.phase === 'ready' && listState.events.length > 0 && (
          <ul className="event-list">
            {listState.events.map((event) => (
              <li className="event-card" key={event.id}>
                <div className="event-card__body">
                  <h2>{event.name}</h2>
                  <dl>
                    <div>
                      <dt>開催日</dt>
                      <dd>{event.eventDate}</dd>
                    </div>
                    {event.venueName && (
                      <div>
                        <dt>会場</dt>
                        <dd>{event.venueName}</dd>
                      </div>
                    )}
                  </dl>
                  {event.memo && <p>{event.memo}</p>}
                </div>
                <div className="event-card__actions">
                  <Link
                    className="button button--primary"
                    to={`/events/${encodeURIComponent(event.id)}/list`}
                  >
                    開く
                  </Link>
                  <Link
                    className="button button--secondary"
                    to={`/events/${encodeURIComponent(event.id)}/edit`}
                  >
                    編集
                  </Link>
                  <button
                    className="button button--danger-secondary"
                    type="button"
                    onClick={() => setDeleteTarget(event)}
                  >
                    削除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {backupController && (
          <DataManagement
            controller={backupController}
            onRestored={retry}
          />
        )}
      </section>

      {deleteTarget && (
        <ConfirmDialog
          title="イベントを削除しますか？"
          description={`「${deleteTarget.name}」と、その買い物リストや会場マップを削除します。この操作は元に戻せません。`}
          confirmLabel="イベントを削除"
          busy={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void deleteEvent()}
        />
      )}
    </AppShell>
  )
}
