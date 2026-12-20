import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import {
  runSavingOperation,
  toUserFacingErrorMessage,
  type EventRouteController,
} from '../../application'
import { NotFoundError, ValidationError, type EventInput } from '../../domain'
import { AppShell } from '../shell/AppShell'
import { useAppStatus } from '../shell/AppStatus'
import type { EventManagementController } from './EventListPage'

type FieldErrors = Partial<Record<keyof EventInput, string>>

type EditLoadState =
  | { phase: 'loading' }
  | { phase: 'ready' }
  | { phase: 'not-found' }
  | { phase: 'error'; message: string }

const emptyInput: EventInput = {
  name: '',
  eventDate: '',
  venueName: '',
  memo: '',
}

function requiredFieldErrors(input: EventInput): FieldErrors {
  const errors: FieldErrors = {}
  if (input.name.trim().length === 0) {
    errors.name = 'イベント名を入力してください。'
  }
  if (input.eventDate.trim().length === 0) {
    errors.eventDate = '開催日を入力してください。'
  }
  return errors
}

function validationFieldErrors(error: ValidationError): FieldErrors {
  const errors: FieldErrors = {}
  for (const issue of error.issues) {
    if (
      issue.field === 'name' ||
      issue.field === 'eventDate' ||
      issue.field === 'venueName' ||
      issue.field === 'memo'
    ) {
      errors[issue.field] ??= issue.message
    }
  }
  return errors
}

export function EventFormPage({
  controller,
  routeController,
}: {
  controller: EventManagementController
  routeController: EventRouteController
}) {
  const { eventId } = useParams()
  const editing = eventId !== undefined
  const navigate = useNavigate()
  const notifier = useAppStatus()
  const [input, setInput] = useState<EventInput>(emptyInput)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const [reloadCount, setReloadCount] = useState(0)
  const [loadState, setLoadState] = useState<EditLoadState>(
    editing ? { phase: 'loading' } : { phase: 'ready' },
  )

  useEffect(() => {
    if (!eventId) {
      setInput(emptyInput)
      setLoadState({ phase: 'ready' })
      return
    }

    let active = true
    setLoadState({ phase: 'loading' })

    void routeController.loadEvent(eventId).then(
      (event) => {
        if (!active) return
        setInput({
          name: event.name,
          eventDate: event.eventDate,
          venueName: event.venueName,
          memo: event.memo,
        })
        setLoadState({ phase: 'ready' })
      },
      (error: unknown) => {
        if (!active) return
        if (error instanceof NotFoundError) {
          setLoadState({ phase: 'not-found' })
          return
        }
        setLoadState({
          phase: 'error',
          message: toUserFacingErrorMessage(error),
        })
      },
    )

    return () => {
      active = false
    }
  }, [eventId, reloadCount, routeController])

  const updateField = useCallback(
    (field: keyof EventInput, value: string) => {
      setInput((current) => ({ ...current, [field]: value }))
      setFieldErrors((current) => {
        if (!current[field]) return current
        const next = { ...current }
        delete next[field]
        return next
      })
    },
    [],
  )

  const submit = useCallback(
    async (formEvent: FormEvent<HTMLFormElement>) => {
      formEvent.preventDefault()
      const missing = requiredFieldErrors(input)
      if (Object.keys(missing).length > 0) {
        setFieldErrors(missing)
        return
      }

      setFieldErrors({})
      setSaving(true)
      try {
        const savedEvent = await runSavingOperation({
          execute: () =>
            eventId
              ? controller.updateEvent(eventId, input)
              : controller.createEvent(input),
          updateScreen: () => undefined,
          notifier,
          processingMessage: 'イベントを保存しています。',
          savedMessage: 'イベントを保存しました。',
        })
        navigate(
          eventId
            ? '/events'
            : `/events/${encodeURIComponent(savedEvent.id)}/list`,
        )
      } catch (error) {
        if (error instanceof ValidationError) {
          setFieldErrors(validationFieldErrors(error))
        }
      } finally {
        setSaving(false)
      }
    },
    [controller, eventId, input, navigate, notifier],
  )

  if (loadState.phase === 'loading') {
    return (
      <AppShell>
        <section className="route-message">
          <h1>イベントを読み込んでいます</h1>
          <p role="status">処理中です。</p>
        </section>
      </AppShell>
    )
  }

  if (loadState.phase === 'not-found') {
    return (
      <AppShell>
        <section className="route-message">
          <h1>イベントが見つかりません</h1>
          <p>削除されたか、URLが正しくない可能性があります。</p>
          <Link className="route-message__action" to="/events">
            イベント一覧へ戻る
          </Link>
        </section>
      </AppShell>
    )
  }

  if (loadState.phase === 'error') {
    return (
      <AppShell>
        <section className="route-message">
          <h1>イベントを読み込めませんでした</h1>
          <p role="alert">{loadState.message}</p>
          <div className="route-message__actions">
            <button
              type="button"
              onClick={() => setReloadCount((count) => count + 1)}
            >
              再試行
            </button>
            <Link className="route-message__action" to="/events">
              イベント一覧へ戻る
            </Link>
          </div>
        </section>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <section className="event-form-page" aria-labelledby="event-form-title">
        <div className="page-heading">
          <div>
            <h1 id="event-form-title">
              {editing ? 'イベントを編集' : 'イベントを作成'}
            </h1>
            <p>
              <span aria-hidden="true">*</span> は必須項目です。
            </p>
          </div>
        </div>

        <form className="event-form" noValidate onSubmit={(event) => void submit(event)}>
          <div className="form-field">
            <label htmlFor="event-name">イベント名 *</label>
            <input
              id="event-name"
              name="name"
              type="text"
              autoComplete="off"
              value={input.name}
              aria-invalid={fieldErrors.name ? 'true' : undefined}
              aria-describedby={fieldErrors.name ? 'event-name-error' : undefined}
              onChange={(event) => updateField('name', event.target.value)}
            />
            {fieldErrors.name && (
              <p className="form-field__error" id="event-name-error">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="event-date">開催日 *</label>
            <input
              id="event-date"
              name="eventDate"
              type="date"
              value={input.eventDate}
              aria-invalid={fieldErrors.eventDate ? 'true' : undefined}
              aria-describedby={
                fieldErrors.eventDate ? 'event-date-error' : undefined
              }
              onChange={(event) => updateField('eventDate', event.target.value)}
            />
            {fieldErrors.eventDate && (
              <p className="form-field__error" id="event-date-error">
                {fieldErrors.eventDate}
              </p>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="event-venue">会場名</label>
            <input
              id="event-venue"
              name="venueName"
              type="text"
              autoComplete="off"
              value={input.venueName}
              onChange={(event) => updateField('venueName', event.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="event-memo">メモ</label>
            <textarea
              id="event-memo"
              name="memo"
              rows={5}
              value={input.memo}
              onChange={(event) => updateField('memo', event.target.value)}
            />
          </div>

          <div className="event-form__actions">
            <Link className="button button--secondary" to="/events">
              キャンセル
            </Link>
            <button className="button button--primary" type="submit" disabled={saving}>
              {saving ? '保存中です…' : '保存'}
            </button>
          </div>
        </form>
      </section>
    </AppShell>
  )
}
