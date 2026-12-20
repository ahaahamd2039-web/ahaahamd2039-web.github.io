import { describe, expect, it, vi } from 'vitest'

import { ValidationError, type Event } from '../domain'
import { createTestDependencies } from '../test/dependencies'
import {
  EventController,
  confirmEventDeletion,
  type ConfirmedEventDeletionCommand,
  type EventRepositoryPort,
} from './event-controller'

const storedEvent: Event = {
  id: 'event-1',
  name: '既存イベント',
  eventDate: '2027-08-15',
  venueName: '展示場',
  memo: 'メモ',
  createdAt: '2027-01-01T00:00:00.000Z',
  updatedAt: '2027-01-01T00:00:00.000Z',
}

function createEventRepository(
  overrides: Partial<EventRepositoryPort> = {},
): EventRepositoryPort {
  return {
    create: vi.fn(async (event) => event),
    list: vi.fn(async () => []),
    update: vi.fn(async (_eventId, patch) => ({ ...storedEvent, ...patch })),
    delete: vi.fn(async () => undefined),
    ...overrides,
  }
}

function createController(repository: EventRepositoryPort): EventController {
  return new EventController(
    createTestDependencies(
      { events: repository },
      {
        now: '2027-02-03T04:05:06.000Z',
        uuids: ['550e8400-e29b-41d4-a716-446655440000'],
      },
    ),
  )
}

describe('EventController', () => {
  it('検証済み入力、UUID、現在時刻を使ってイベントを作成する', async () => {
    const repository = createEventRepository()
    const controller = createController(repository)

    const result = await controller.createEvent({
      name: '  夏イベント  ',
      eventDate: '  2027-08-15  ',
      venueName: '展示場',
      memo: '新刊を確認',
    })

    const expected: Event = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      name: '夏イベント',
      eventDate: '2027-08-15',
      venueName: '展示場',
      memo: '新刊を確認',
      createdAt: '2027-02-03T04:05:06.000Z',
      updatedAt: '2027-02-03T04:05:06.000Z',
    }
    expect(repository.create).toHaveBeenCalledWith(expected)
    expect(result).toEqual(expected)
  })

  it('必須入力が不正な場合はイベントを保存しない', async () => {
    const repository = createEventRepository()
    const controller = createController(repository)

    await expect(
      controller.createEvent({
        name: '   ',
        eventDate: '2027-08-15',
        venueName: '',
        memo: '',
      }),
    ).rejects.toBeInstanceOf(ValidationError)

    expect(repository.create).not.toHaveBeenCalled()
  })

  it('検証済みの対象項目と更新時刻だけをリポジトリへ渡す', async () => {
    const repository = createEventRepository()
    const controller = createController(repository)

    const result = await controller.updateEvent('event-1', {
      name: '  更新イベント  ',
      memo: '更新後メモ',
    })

    expect(repository.update).toHaveBeenCalledWith('event-1', {
      name: '更新イベント',
      memo: '更新後メモ',
      updatedAt: '2027-02-03T04:05:06.000Z',
    })
    expect(result).toEqual({
      ...storedEvent,
      name: '更新イベント',
      memo: '更新後メモ',
      updatedAt: '2027-02-03T04:05:06.000Z',
    })
  })

  it('更新入力が不正な場合はリポジトリ更新を呼ばない', async () => {
    const repository = createEventRepository()
    const controller = createController(repository)

    await expect(
      controller.updateEvent('event-1', { eventDate: ' ' }),
    ).rejects.toBeInstanceOf(ValidationError)

    expect(repository.update).not.toHaveBeenCalled()
  })

  it('イベントを開催日の昇順または降順で安定して取得する', async () => {
    const sameDateFirst = { ...storedEvent, id: 'same-first' }
    const earlier = {
      ...storedEvent,
      id: 'earlier',
      eventDate: '2027-01-01',
    }
    const sameDateSecond = { ...storedEvent, id: 'same-second' }
    const source = [sameDateFirst, earlier, sameDateSecond]
    const repository = createEventRepository({
      list: vi.fn(async () => source),
    })
    const controller = createController(repository)

    await expect(controller.listEvents('date-asc')).resolves.toEqual([
      earlier,
      sameDateFirst,
      sameDateSecond,
    ])
    await expect(controller.listEvents('date-desc')).resolves.toEqual([
      sameDateFirst,
      sameDateSecond,
      earlier,
    ])
    expect(source).toEqual([sameDateFirst, earlier, sameDateSecond])
  })

  it('確認済み削除コマンドから連鎖削除リポジトリを呼び出す', async () => {
    const repository = createEventRepository()
    const controller = createController(repository)

    await controller.deleteEvent(confirmEventDeletion('event-1'))

    expect(repository.delete).toHaveBeenCalledWith('event-1')
  })

  it('確認済みファクトリを通さない削除コマンドを拒否する', async () => {
    const repository = createEventRepository()
    const controller = createController(repository)
    const unconfirmed = {
      eventId: 'event-1',
    } as unknown as ConfirmedEventDeletionCommand

    await expect(controller.deleteEvent(unconfirmed)).rejects.toThrow(
      'イベント削除には確認済みのコマンドが必要です。',
    )
    expect(repository.delete).not.toHaveBeenCalled()
  })
})
