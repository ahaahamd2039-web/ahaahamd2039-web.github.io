import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'

import {
  runSavingOperation,
  toUserFacingErrorMessage,
  type CircleImageFiles,
} from '../../application'
import {
  ValidationError,
  validateCircleInput,
  type CircleInput,
  type CircleRecord,
  type Priority,
} from '../../domain'
import { useAppStatus } from '../shell/AppStatus'
import { sharedCircleImageUrls, type CircleImageUrls } from './CircleIdentity'

export interface CircleFormProps {
  initialCircle?: CircleRecord
  manualOrder: number
  /** 編集時に表示中の、保存済みサムネイルのObject URL。 */
  initialThumbnailUrl?: string
  /** プレビュー用Object URLの生成・解放に使う。 */
  imageUrls?: CircleImageUrls
  save(input: CircleInput, files: CircleImageFiles): Promise<CircleRecord>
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
        thumbnailImageId: circle.thumbnailImageId ?? null,
      }
    : {
        name: '',
        spaceNumber: '',
        priority: 'normal',
        manualOrder,
        memo: '',
        referenceUrl: '',
        imageId: null,
        thumbnailImageId: null,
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
  initialThumbnailUrl,
  imageUrls = sharedCircleImageUrls,
  save,
  onSaved,
  onCancel,
}: CircleFormProps) {
  const notifier = useAppStatus()
  const [input, setInput] = useState(() => initialInput(initialCircle, manualOrder))
  const [imageFile, setImageFile] = useState<File>()
  const [thumbnailFile, setThumbnailFile] = useState<File>()
  const [thumbnailPreviewUrl, setThumbnailPreviewUrl] = useState<string>()
  const [removeThumbnail, setRemoveThumbnail] = useState(false)
  const thumbnailInputRef = useRef<HTMLInputElement>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState(false)

  // 選択したサムネイルのプレビュー。選択の変更時とアンマウント時にURLを解放する。
  useEffect(() => {
    if (!thumbnailFile) {
      setThumbnailPreviewUrl(undefined)
      return
    }
    const url = imageUrls.create(thumbnailFile)
    setThumbnailPreviewUrl(url)
    return () => imageUrls.release(url)
  }, [imageUrls, thumbnailFile])

  const clearThumbnailSelection = useCallback(() => {
    setThumbnailFile(undefined)
    if (thumbnailInputRef.current) thumbnailInputRef.current.value = ''
    setFormError(undefined)
  }, [])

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
        validated = validateCircleInput({
          ...input,
          // サムネイルの削除指定は、新しい画像が選ばれていない場合だけ有効にする。
          thumbnailImageId:
            removeThumbnail && !thumbnailFile ? null : input.thumbnailImageId,
        })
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
          execute: () => save(validated, { image: imageFile, thumbnail: thumbnailFile }),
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
    [imageFile, input, notifier, onSaved, removeThumbnail, save, thumbnailFile],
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
            <label htmlFor="circle-image">拡大表示用の画像</label>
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
              JPEG、PNG、WebPに対応しています。買い物リストと買い物モードでタップすると拡大表示されます。
              {initialCircle?.imageId && !imageFile ? ' 現在の画像は新しい画像を選ぶまで維持されます。' : ''}
            </p>
          </div>

          <div className="form-field">
            <label htmlFor="circle-thumbnail">サムネイル画像</label>
            <input
              id="circle-thumbnail"
              ref={thumbnailInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={(event) => {
                setThumbnailFile(event.target.files?.[0])
                setRemoveThumbnail(false)
                setFormError(undefined)
              }}
            />
            <p className="form-field__hint">
              JPEG、PNG、WebPに対応しています。サークル名の隣に小さく表示されます。
              {initialThumbnailUrl && !thumbnailFile && !removeThumbnail
                ? ' 現在のサムネイルは新しい画像を選ぶか削除するまで維持されます。'
                : ''}
            </p>
            {(thumbnailPreviewUrl || (initialThumbnailUrl && !removeThumbnail)) && (
              <div className="thumbnail-preview">
                <img
                  className="circle-thumbnail"
                  src={thumbnailPreviewUrl ?? initialThumbnailUrl}
                  alt={thumbnailFile ? '選択したサムネイルのプレビュー' : '現在のサムネイル'}
                />
                {thumbnailFile ? (
                  <button className="button button--secondary" type="button" disabled={saving} onClick={clearThumbnailSelection}>
                    選択を取り消す
                  </button>
                ) : (
                  <button className="button button--secondary" type="button" disabled={saving} onClick={() => setRemoveThumbnail(true)}>
                    サムネイルを削除
                  </button>
                )}
              </div>
            )}
            {removeThumbnail && !thumbnailFile && (
              <div className="thumbnail-preview">
                <p className="form-field__hint">保存するとサムネイルが削除されます。</p>
                <button className="button button--secondary" type="button" disabled={saving} onClick={() => setRemoveThumbnail(false)}>
                  削除を取り消す
                </button>
              </div>
            )}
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
