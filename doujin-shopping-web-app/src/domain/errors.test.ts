import { describe, expect, it } from 'vitest'
import {
  ImageDecodeError,
  NotFoundError,
  StorageQuotaError,
  StorageTransactionError,
  ValidationError,
} from './errors'

describe('ドメインエラー', () => {
  it('検証エラーは項目別に複数のメッセージを保持する', () => {
    const error = new ValidationError([
      { field: 'name', message: '名前を入力してください。' },
      { field: 'name', message: '名前が長すぎます。' },
      { field: 'date', message: '日付を入力してください。' },
    ])

    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('ValidationError')
    expect(error.message).toContain('名前を入力してください。')
    expect(error.fieldErrors).toEqual({
      name: ['名前を入力してください。', '名前が長すぎます。'],
      date: ['日付を入力してください。'],
    })
  })

  it('画像エラーは利用者向けの既定メッセージを持つ', () => {
    const error = new ImageDecodeError()

    expect(error.name).toBe('ImageDecodeError')
    expect(error.message).toContain('画像を読み取れませんでした')
  })

  it('対象なしエラーは対象種別と識別子を保持する', () => {
    const error = new NotFoundError('イベント', 'event-1')

    expect(error.name).toBe('NotFoundError')
    expect(error.message).toBe('イベントが見つかりません。')
    expect(error.entityName).toBe('イベント')
    expect(error.entityId).toBe('event-1')
  })

  it('保存エラーは原因と具体的な対処を保持する', () => {
    const cause = new DOMException('失敗', 'QuotaExceededError')
    const quotaError = new StorageQuotaError(undefined, cause)
    const transactionError = new StorageTransactionError(undefined, cause)

    expect(quotaError.name).toBe('StorageQuotaError')
    expect(quotaError.message).toContain('不要な画像やイベントを削除')
    expect(quotaError.cause).toBe(cause)
    expect(transactionError.name).toBe('StorageTransactionError')
    expect(transactionError.message).toContain('保存されていません')
    expect(transactionError.cause).toBe(cause)
  })
})
