import { useCallback, useState, type FormEvent } from 'react'

import { runSavingOperation, toUserFacingErrorMessage } from '../../application'
import {
  ValidationError,
  validateItemInput,
  type ItemInput,
  type ItemRecord,
} from '../../domain'
import { useAppStatus } from '../shell/AppStatus'

export interface ItemFormProps {
  initialItem?: ItemRecord
  save(input: ItemInput, imageFile?: File): Promise<ItemRecord>
  onSaved(item: ItemRecord): void
  onCancel(): void
}

type ItemField = 'name' | 'plannedUnitPrice' | 'desiredQuantity'
type FieldErrors = Partial<Record<ItemField, string>>

type ItemDraft = {
  name: string
  plannedUnitPrice: string
  desiredQuantity: string
  memo: string
  imageId: string | null
}

function initialDraft(item: ItemRecord | undefined): ItemDraft {
  return item
    ? {
        name: item.name,
        plannedUnitPrice: String(item.plannedUnitPrice),
        desiredQuantity: String(item.desiredQuantity),
        memo: item.memo,
        imageId: item.imageId,
      }
    : {
        name: '',
        plannedUnitPrice: '0',
        desiredQuantity: '1',
        memo: '',
        imageId: null,
      }
}

function fieldErrorsFrom(error: ValidationError): FieldErrors {
  const errors: FieldErrors = {}
  for (const issue of error.issues) {
    if (issue.field === 'name' || issue.field === 'plannedUnitPrice' || issue.field === 'desiredQuantity') {
      errors[issue.field] ??= issue.message
    }
  }
  return errors
}

/** 頒布物の全編集項目と画像選択を扱うダイアログフォーム。 */
export function ItemForm({ initialItem, save, onSaved, onCancel }: ItemFormProps) {
  const notifier = useAppStatus()
  const [draft, setDraft] = useState(() => initialDraft(initialItem))
  const [imageFile, setImageFile] = useState<File>()
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState(false)

  const updateField = useCallback((field: keyof ItemDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }))
    setFieldErrors((current) => {
      if (!(field in current)) return current
      const next = { ...current }
      delete next[field as ItemField]
      return next
    })
    setFormError(undefined)
  }, [])

  const submit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      const input: ItemInput = {
        name: draft.name,
        plannedUnitPrice: draft.plannedUnitPrice.trim() === '' ? Number.NaN : Number(draft.plannedUnitPrice),
        desiredQuantity: draft.desiredQuantity.trim() === '' ? Number.NaN : Number(draft.desiredQuantity),
        memo: draft.memo,
        imageId: draft.imageId,
      }
      let validated: ItemInput
      try {
        validated = validateItemInput(input)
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
          processingMessage: '頒布物を保存しています。',
          savedMessage: '頒布物を保存しました。',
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
    [draft, imageFile, notifier, onSaved, save],
  )

  const title = initialItem ? '頒布物を編集' : '頒布物を追加'

  return (
    <div className="dialog-backdrop">
      <section className="entity-form-dialog" role="dialog" aria-modal="true" aria-labelledby="item-form-title">
        <h2 id="item-form-title">{title}</h2>
        <p><span aria-hidden="true">*</span> は必須項目です。</p>
        <form className="entity-form" noValidate onSubmit={(event) => void submit(event)}>
          <div className="form-field">
            <label htmlFor="item-name">頒布物名 *</label>
            <input
              id="item-name"
              value={draft.name}
              aria-invalid={fieldErrors.name ? 'true' : undefined}
              aria-describedby={fieldErrors.name ? 'item-name-error' : undefined}
              onChange={(event) => updateField('name', event.target.value)}
            />
            {fieldErrors.name && <p className="form-field__error" id="item-name-error">{fieldErrors.name}</p>}
          </div>

          <div className="form-field">
            <label htmlFor="item-planned-unit-price">予定単価 *</label>
            <input
              id="item-planned-unit-price"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={draft.plannedUnitPrice}
              aria-invalid={fieldErrors.plannedUnitPrice ? 'true' : undefined}
              aria-describedby={fieldErrors.plannedUnitPrice ? 'item-planned-unit-price-error' : undefined}
              onChange={(event) => updateField('plannedUnitPrice', event.target.value)}
            />
            {fieldErrors.plannedUnitPrice && <p className="form-field__error" id="item-planned-unit-price-error">{fieldErrors.plannedUnitPrice}</p>}
          </div>

          <div className="form-field">
            <label htmlFor="item-desired-quantity">希望数 *</label>
            <input
              id="item-desired-quantity"
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={draft.desiredQuantity}
              aria-invalid={fieldErrors.desiredQuantity ? 'true' : undefined}
              aria-describedby={fieldErrors.desiredQuantity ? 'item-desired-quantity-error' : undefined}
              onChange={(event) => updateField('desiredQuantity', event.target.value)}
            />
            {fieldErrors.desiredQuantity && <p className="form-field__error" id="item-desired-quantity-error">{fieldErrors.desiredQuantity}</p>}
          </div>

          <div className="form-field">
            <label htmlFor="item-memo">メモ</label>
            <textarea id="item-memo" rows={4} value={draft.memo} onChange={(event) => updateField('memo', event.target.value)} />
          </div>

          <div className="form-field">
            <label htmlFor="item-image">画像</label>
            <input
              id="item-image"
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={(event) => {
                setImageFile(event.target.files?.[0])
                setFormError(undefined)
              }}
            />
            <p className="form-field__hint">
              JPEG、PNG、WebPに対応しています。
              {initialItem?.imageId && !imageFile ? ' 現在の画像は新しい画像を選ぶまで維持されます。' : ''}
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
