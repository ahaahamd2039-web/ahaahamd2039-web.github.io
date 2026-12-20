import { useCallback, useState, type FormEvent } from 'react'

import { runSavingOperation, toUserFacingErrorMessage } from '../../application'
import {
  ValidationError,
  validateCircleInput,
  type CircleInput,
  type CircleRecord,
  type Priority,
} from '../../domain'
import { useAppStatus } from '../shell/AppStatus'

export interface CircleFormProps {
  initialCircle?: CircleRecord
  manualOrder: number
  save(input: CircleInput, imageFile?: File): Promise<CircleRecord>
  onSaved(circle: CircleRecord): void
  onCancel(): void
}

type CircleField = 'name' | 'referenceUrl' | 'priority'
type FieldErrors = Partial<Record<CircleField, string>>

const priorityLabels: Readonly<Record<Priority, string>> = {
  high: '高',
  normal: '通常',
  low: '低',
}

function initialInput(circle: CircleRecord | undefined, manualOrder: number): CircleInput {
  return circle
    ? {
        name: circle.name,
        spaceNumber: circle.spaceNumber,
        priority: circle.priority,
        manualOrder: circle.manualOrder,
        memo: circle.memo,
        referenceUrl: circle.referenceUrl,
        imageId: circle.imageId,
      }
    : {
        name: '',
        spaceNumber: '',
        priority: 'normal',
        manualOrder,
        memo: '',
        referenceUrl: '',
        imageId: null,
      }
}

function fieldErrorsFrom(error: ValidationError): FieldErrors {
  const errors: FieldErrors = {}
  for (const issue of error.issues) {
    if (issue.field === 'name' || issue.field === 'referenceUrl' || issue.field === 'priority') {
      errors[issue.field] ??= issue.message
    }
  }
  return errors
}

/** サークルの全編集項目と画像選択を扱うダイアログフォーム。 */
export function CircleForm({
  initialCircle,
  manualOrder,
  save,
  onSaved,
  onCancel,
}: CircleFormProps) {
  const notifier = useAppStatus()
  const [input, setInput] = useState(() => initialInput(initialCircle, manualOrder))
  const [imageFile, setImageFile] = useState<File>()
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState(false)

  const updateField = useCallback(
    <K extends keyof CircleInput>(field: K, value: CircleInput[K]) => {
      setInput((current) => ({ ...current, [field]: value }))
      setFieldErrors((current) => {
        if (!(field in current)) return current
        const next = { ...current }
        delete next[field as CircleField]
        return next
      })
      setFormError(undefined)
    },
    [],
  )

  const submit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      let validated: CircleInput
      try {
        validated = validateCircleInput(input)
      } catch (error) {
        if (error instanceof ValidationError) {
          setFieldErrors(fieldErrorsFrom(error))
          return
        }
        throw error
      }

      setFieldErrors({})
      setFormError(undefined)
      setSaving(true)
      try {
        await runSavingOperation({
          execute: () => save(validated, imageFile),
          updateScreen: onSaved,
          notifier,
          processingMessage: 'サークルを保存しています。',
          savedMessage: 'サークルを保存しました。',
        })
      } catch (error) {
        if (error instanceof ValidationError) {
          setFieldErrors(fieldErrorsFrom(error))
        } else {
          setFormError(toUserFacingErrorMessage(error))
        }
      } finally {
        setSaving(false)
      }
    },
    [imageFile, input, notifier, onSaved, save],
  )

  const title = initialCircle ? 'サークルを編集' : 'サークルを追加'

  return (
    <div className="dialog-backdrop">
      <section className="entity-form-dialog" role="dialog" aria-modal="true" aria-labelledby="circle-form-title">
        <h2 id="circle-form-title">{title}</h2>
        <p><span aria-hidden="true">*</span> は必須項目です。</p>
        <form className="entity-form" noValidate onSubmit={(event) => void submit(event)}>
          <div className="form-field">
            <label htmlFor="circle-name">サークル名 *</label>
            <input
              id="circle-name"
              value={input.name}
              aria-invalid={fieldErrors.name ? 'true' : undefined}
              aria-describedby={fieldErrors.name ? 'circle-name-error' : undefined}
              onChange={(event) => updateField('name', event.target.value)}
            />
            {fieldErrors.name && <p className="form-field__error" id="circle-name-error">{fieldErrors.name}</p>}
          </div>

          <div className="form-field">
            <label htmlFor="circle-space-number">スペース番号</label>
            <input id="circle-space-number" value={input.spaceNumber} onChange={(event) => updateField('spaceNumber', event.target.value)} />
          </div>

          <div className="form-field">
            <label htmlFor="circle-priority">優先度</label>
            <select id="circle-priority" value={input.priority} onChange={(event) => updateField('priority', event.target.value as Priority)}>
              {(Object.keys(priorityLabels) as Priority[]).map((priority) => <option key={priority} value={priority}>{priorityLabels[priority]}</option>)}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="circle-reference-url">参照URL</label>
            <input
              id="circle-reference-url"
              type="url"
              inputMode="url"
              value={input.referenceUrl}
              aria-invalid={fieldErrors.referenceUrl ? 'true' : undefined}
              aria-describedby={fieldErrors.referenceUrl ? 'circle-reference-url-error' : undefined}
              onChange={(event) => updateField('referenceUrl', event.target.value)}
            />
            {fieldErrors.referenceUrl && <p className="form-field__error" id="circle-reference-url-error">{fieldErrors.referenceUrl}</p>}
          </div>

          <div className="form-field">
            <label htmlFor="circle-memo">メモ</label>
            <textarea id="circle-memo" rows={4} value={input.memo} onChange={(event) => updateField('memo', event.target.value)} />
          </div>

          <div className="form-field">
            <label htmlFor="circle-image">画像</label>
            <input
              id="circle-image"
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={(event) => {
                setImageFile(event.target.files?.[0])
                setFormError(undefined)
              }}
            />
            <p className="form-field__hint">
              JPEG、PNG、WebPに対応しています。
              {initialCircle?.imageId && !imageFile ? ' 現在の画像は新しい画像を選ぶまで維持されます。' : ''}
            </p>
          </div>

          {formError && <p className="entity-form__error" role="alert">{formError}</p>}

          <div className="entity-form__actions">
            <button className="button button--secondary" type="button" disabled={saving} onClick={onCancel}>キャンセル</button>
            <button className="button button--primary" type="submit" disabled={saving}>{saving ? '保存中です…' : '保存'}</button>
          </div>
        </form>
      </section>
    </div>
  )
}
