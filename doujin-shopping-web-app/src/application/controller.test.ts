import { describe, expect, it, vi } from 'vitest'

import {
  ImageDecodeError,
  NotFoundError,
  StorageQuotaError,
  StorageTransactionError,
  type Event,
} from '../domain'
import {
  EventRouteController,
  runSavingOperation,
  toUserFacingErrorMessage,
} from './controller'

const event: Event = {
  id: 'event-1',
  name: 'テストイベント',
  eventDate: '2026-08-01',
  venueName: '展示場',
  memo: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('runSavingOperation', () => {
  it('リポジトリ成功後に画面状態を更新して保存成功を通知する', async () => {
    const calls: string[] = []
    const result = await runSavingOperation({
      execute: async () => {
        calls.push('repository')
        return event
      },
      updateScreen: (savedEvent) => {
        calls.push(`screen:${savedEvent.id}`)
      },
      notifier: {
        begin: () => calls.push('processing'),
        saved: () => calls.push('saved'),
        failed: () => calls.push('failed'),
      },
    })

    expect(result).toBe(event)
    expect(calls).toEqual([
      'processing',
      'repository',
      'screen:event-1',
      'saved',
    ])
  })

  it('リポジトリ失敗時は画面状態を更新せず未保存を通知する', async () => {
    const error = new StorageTransactionError()
    const updateScreen = vi.fn()
    const failed = vi.fn()

    await expect(
      runSavingOperation({
        execute: async () => {
          throw error
        },
        updateScreen,
        notifier: {
          begin: vi.fn(),
          saved: vi.fn(),
          failed,
        },
      }),
    ).rejects.toBe(error)

    expect(updateScreen).not.toHaveBeenCalled()
    expect(failed).toHaveBeenCalledWith(
      '保存されていません。時間をおいてもう一度お試しください。',
    )
  })
})

describe('toUserFacingErrorMessage', () => {
  it.each([
    [
      new StorageQuotaError(),
      '保存容量が不足しています。不要な画像やイベントを削除してから再試行してください。',
    ],
    [
      new StorageTransactionError(),
      '保存されていません。時間をおいてもう一度お試しください。',
    ],
    [
      new NotFoundError('頒布物', 'item-1'),
      '頒布物が見つかりません。イベント一覧へ戻って選び直してください。',
    ],
    [
      new ImageDecodeError('画像ファイルが破損しています。'),
      '画像ファイルが破損しています。',
    ],
  ])('%sを利用者向けメッセージへ変換する', (error, expected) => {
    expect(toUserFacingErrorMessage(error)).toBe(expected)
  })
})

describe('EventRouteController', () => {
  it('指定イベントを読み込む', async () => {
    const controller = new EventRouteController({
      get: vi.fn().mockResolvedValue(event),
    })

    await expect(controller.loadEvent('event-1')).resolves.toBe(event)
  })

  it('存在しないイベントをNotFoundErrorとして扱う', async () => {
    const controller = new EventRouteController({
      get: vi.fn().mockResolvedValue(undefined),
    })

    await expect(controller.loadEvent('missing')).rejects.toMatchObject({
      name: 'NotFoundError',
      entityName: 'イベント',
      entityId: 'missing',
    })
  })
})
