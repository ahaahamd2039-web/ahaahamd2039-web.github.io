// @vitest-environment node

import 'fake-indexeddb/auto'

import { deleteDB } from 'idb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  NotFoundError,
  ValidationError,
  type Circle,
  type Event,
  type Item,
  type PurchaseStatusCommand,
} from '../domain'
import {
  DatabaseManager,
  createRepositories,
  type Repositories,
} from '../repository'
import { createTestDependencies } from '../test/dependencies'
import {
  PurchaseController,
  type PurchaseRepositories,
} from './purchase-controller'

let databaseNumber = 0
let manager: DatabaseManager
let repositories: Repositories

function event(id: string): Event {
  return {
    id,
    name: `イベント${id}`,
    eventDate: '2027-08-15',
    venueName: '展示場',
    memo: '',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
  }
}

function circle(id: string, eventId: string): Circle {
  return {
    id,
    eventId,
    name: `サークル${id}`,
    spaceNumber: 'A-01',
    priority: 'normal',
    manualOrder: 0,
    memo: '',
    referenceUrl: '',
    thumbnailImageId: null,
    imageId: null,
  }
}

function item(
  id: string,
  circleId: string,
  overrides: Partial<Item> = {},
): Item {
  return {
    id,
    circleId,
    name: `頒布物${id}`,
    plannedUnitPrice: 500,
    desiredQuantity: 1,
    memo: '',
    imageId: null,
    status: 'unprocessed',
    actualUnitPrice: null,
    purchasedQuantity: null,
    ...overrides,
  }
}

beforeEach(() => {
  databaseNumber += 1
  manager = new DatabaseManager(`purchase-controller-test-${databaseNumber}`)
  repositories = createRepositories(manager)
})

afterEach(async () => {
  await manager.close()
  await deleteDB(manager.name)
})

describe('PurchaseControllerの買い物モード集計', () => {
  it('状態で絞り込み、全頒布物の状態別件数と購入済み実績合計を返す', async () => {
    const targetEvent = event('event-1')
    const firstCircle = circle('circle-1', targetEvent.id)
    const secondCircle = circle('circle-2', targetEvent.id)
    await repositories.events.create(targetEvent)
    await repositories.circles.create(firstCircle)
    await repositories.circles.create(secondCircle)
    await repositories.items.create(item('unprocessed', firstCircle.id))
    await repositories.items.create(
      item('purchased', firstCircle.id, {
        status: 'purchased',
        actualUnitPrice: 600,
        purchasedQuantity: 2,
      }),
    )
    await repositories.items.create(
      item('sold-out', secondCircle.id, { status: 'sold-out' }),
    )
    const controller = new PurchaseController(
      createTestDependencies(repositories),
    )

    const summary = await controller.getSummary(targetEvent.id, 'purchased')

    expect(summary.filter).toBe('purchased')
    expect(summary.items).toHaveLength(1)
    expect(summary.items[0]).toMatchObject({
      circle: { id: firstCircle.id },
      item: { id: 'purchased', status: 'purchased' },
      actualAmount: 1_200,
    })
    expect(summary.counts).toEqual({
      unprocessed: 1,
      purchased: 1,
      'sold-out': 1,
      skipped: 0,
    })
    expect(summary.actualTotal).toBe(1_200)
  })

  it('全件指定ではすべての頒布物を返し、存在しないイベントを拒否する', async () => {
    const targetEvent = event('event-1')
    const targetCircle = circle('circle-1', targetEvent.id)
    await repositories.events.create(targetEvent)
    await repositories.circles.create(targetCircle)
    await repositories.items.create(item('item-1', targetCircle.id))
    const controller = new PurchaseController(
      createTestDependencies(repositories),
    )

    await expect(controller.getSummary(targetEvent.id, 'all')).resolves.toMatchObject({
      eventId: targetEvent.id,
      filter: 'all',
      items: [{ item: { id: 'item-1' }, actualAmount: 0 }],
      actualTotal: 0,
    })
    await expect(
      controller.getSummary('missing-event', 'all'),
    ).rejects.toBeInstanceOf(NotFoundError)
  })
})

describe('PurchaseControllerのサークル画像', () => {
  const png = (id: string) => ({
    id,
    data: new Blob([id], { type: 'image/png' }),
    mimeType: 'image/png' as const,
    width: 10,
    height: 10,
  })

  it('表示対象の頒布物を持つサークルのサムネイルだけを返し、拡大画像は別途取得する', async () => {
    const targetEvent = event('event-1')
    await repositories.events.create(targetEvent)
    await repositories.images.create(png('thumb-shown'))
    await repositories.images.create(png('thumb-hidden'))
    await repositories.images.create(png('large-shown'))
    await repositories.circles.create({
      ...circle('shown', targetEvent.id),
      imageId: 'large-shown',
      thumbnailImageId: 'thumb-shown',
    })
    await repositories.circles.create({
      ...circle('hidden', targetEvent.id),
      thumbnailImageId: 'thumb-hidden',
    })
    // 参照先のないサムネイルは未登録として扱う。
    await repositories.circles.create({
      ...circle('dangling', targetEvent.id),
      thumbnailImageId: 'missing-thumb',
    })
    await repositories.items.create(item('item-shown', 'shown'))
    await repositories.items.create(item('item-dangling', 'dangling'))
    await repositories.items.create(
      item('item-hidden', 'hidden', { status: 'skipped' }),
    )
    const controller = new PurchaseController(createTestDependencies(repositories))

    const summary = await controller.getSummary(targetEvent.id, 'unprocessed')

    expect(Object.keys(summary.thumbnails)).toEqual(['shown'])
    await expect(controller.getCircleImage('shown').then((value) => value?.id)).resolves.toBe('large-shown')
    await expect(controller.getCircleImage('hidden')).resolves.toBeUndefined()
    await expect(controller.getCircleImage('missing')).rejects.toBeInstanceOf(NotFoundError)
  })
})

describe('PurchaseControllerの購入状態更新', () => {
  it('購入済み実績を保存し、購入済み以外への再変更で実績値を消去する', async () => {
    const targetEvent = event('event-1')
    const targetCircle = circle('circle-1', targetEvent.id)
    const targetItem = item('item-1', targetCircle.id)
    await repositories.events.create(targetEvent)
    await repositories.circles.create(targetCircle)
    await repositories.items.create(targetItem)
    const controller = new PurchaseController(
      createTestDependencies(repositories),
    )

    const purchased = await controller.changeStatus(targetItem.id, {
      status: 'purchased',
      actualUnitPrice: 700,
      purchasedQuantity: 2,
    })
    const skipped = await controller.changeStatus(targetItem.id, {
      status: 'skipped',
    })

    expect(purchased).toMatchObject({
      status: 'purchased',
      actualUnitPrice: 700,
      purchasedQuantity: 2,
    })
    expect(skipped).toMatchObject({
      status: 'skipped',
      actualUnitPrice: null,
      purchasedQuantity: null,
    })
    await expect(repositories.items.get(targetItem.id)).resolves.toEqual(skipped)
  })

  it('不正な購入実績はリポジトリを呼び出す前に拒否する', async () => {
    let updateCount = 0
    const repositoryBoundary: PurchaseRepositories = {
      events: { get: async () => event('event-1') },
      circles: { get: async () => undefined, listByEvent: async () => [] },
      images: { get: async () => undefined },
      items: {
        listByEvent: async () => [],
        updatePurchaseStatus: async (
          _itemId: string,
          _command: PurchaseStatusCommand,
        ) => {
          updateCount += 1
          return item('item-1', 'circle-1')
        },
      },
    }
    const controller = new PurchaseController(
      createTestDependencies(repositoryBoundary),
    )

    await expect(
      controller.changeStatus('item-1', {
        status: 'purchased',
        actualUnitPrice: -1,
        purchasedQuantity: 1,
      }),
    ).rejects.toBeInstanceOf(ValidationError)
    await expect(
      controller.changeStatus('item-1', {
        status: 'purchased',
        actualUnitPrice: Number.MAX_SAFE_INTEGER,
        purchasedQuantity: 2,
      }),
    ).rejects.toBeInstanceOf(ValidationError)
    expect(updateCount).toBe(0)
  })
})
