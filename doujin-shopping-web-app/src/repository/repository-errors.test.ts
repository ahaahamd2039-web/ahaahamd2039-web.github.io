// @vitest-environment node

import { describe, expect, it } from 'vitest'

import {
  NotFoundError,
  StorageQuotaError,
  StorageTransactionError,
} from '../domain'
import { toRepositoryError } from './repositories'

describe('toRepositoryError', () => {
  it('容量超過例外をStorageQuotaErrorへ変換して原因を保持する', () => {
    const cause = new DOMException('quota', 'QuotaExceededError')

    const error = toRepositoryError(cause)

    expect(error).toBeInstanceOf(StorageQuotaError)
    expect((error as StorageQuotaError).cause).toBe(cause)
  })

  it('一般的な保存例外をStorageTransactionErrorへ変換する', () => {
    const cause = new DOMException('failed', 'UnknownError')

    const error = toRepositoryError(cause)

    expect(error).toBeInstanceOf(StorageTransactionError)
    expect((error as StorageTransactionError).cause).toBe(cause)
  })

  it('NotFoundErrorを変換せずそのまま返す', () => {
    const cause = new NotFoundError('イベント', 'missing')

    expect(toRepositoryError(cause)).toBe(cause)
  })
})
