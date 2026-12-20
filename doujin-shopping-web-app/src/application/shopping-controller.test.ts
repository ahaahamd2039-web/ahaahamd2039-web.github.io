// @vitest-environment node

import 'fake-indexeddb/auto'

import { deleteDB } from 'idb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  ImageDecodeError,
  NotFoundError,
  ValidationError,
  type CircleInput,
  type Event,
  type Image,
  type ItemInput,
} from '../domain'
import { DatabaseManager, createRepositories, type Repositories } from '../repository'
import { createTestDependencies } from '../test/dependencies'
import type { ImageService } from './image-service'
import { ShoppingController } from './shopping-controller'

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

function circleInput(
  overrides: Partial<CircleInput> = {},
): CircleInput {
  return {
    name: 'サークル名',
    spaceNumber: 'A-01',
    priority: 'normal',
    manualOrder: 0,
    memo: '',
    referenceUrl: '',
    imageId: null,
    ...overrides,
  }
}

function itemInput(overrides: Partial<ItemInput> = {}): ItemInput {
  return {
    name: '新刊',
    plannedUnitPrice: 500,
    desiredQuantity: 1,
    memo: '',
    imageId: null,
    ...overrides,
  }
}

function image(id: string): Image {
  return {
    id,
    data: new Blob([id], { type: 'image/png' }),
    mimeType: 'image/png',
    width: 100,
    height: 100,
  }
}

beforeEach(() => {
  databaseNumber += 1
  manager = new DatabaseManager(`shopping-controller-test-${databaseNumber}`)
  repositories = createRepositories(manager)
})

afterEach(async () => {
  await manager.close()
  await deleteDB(manager.name)
})

describe('ShoppingControllerの作成と編集', () => {
  it('指定イベントへサークル、指定サークルへ未処理の頒布物を追加する', async () => {
    await repositories.events.create(event('event-1'))
    const controller = new ShoppingController(
      createTestDependencies(repositories, {
        uuids: ['circle-1', 'item-1'],
      }),
    )

    const circle = await controller.createCircle(
      'event-1',
      circleInput({ name: '  第一サークル  ' }),
    )
    const item = await controller.createItem(
      circle.id,
      itemInput({ name: '  新刊セット  ', plannedUnitPrice: 700 }),
    )

    expect(circle).toMatchObject({
      id: 'circle-1',
      eventId: 'event-1',
      name: '第一サークル',
    })
    expect(item).toMatchObject({
      id: 'item-1',
      circleId: 'circle-1',
      name: '新刊セット',
      plannedUnitPrice: 700,
      status: 'unprocessed',
      actualUnitPrice: null,
      purchasedQuantity: null,
    })
    await expect(repositories.circles.listByEvent('event-1')).resolves.toEqual([
      circle,
    ])
    await expect(repositories.items.listByCircle(circle.id)).resolves.toEqual([
      item,
    ])
  })

  it('対象だけを編集し、不正入力や存在しない親への追加を保存しない', async () => {
    await repositories.events.create(event('event-1'))
    const controller = new ShoppingController(
      createTestDependencies(repositories, {
        uuids: ['circle-1', 'circle-2', 'item-1'],
      }),
    )
    const first = await controller.createCircle('event-1', circleInput())
    const second = await controller.createCircle(
      'event-1',
      circleInput({ name: '変更しないサークル' }),
    )
    const firstItem = await controller.createItem(first.id, itemInput())

    const updatedCircle = await controller.updateCircle(first.id, {
      spaceNumber: '東A-12',
      priority: 'high',
    })
    const updatedItem = await controller.updateItem(firstItem.id, {
      plannedUnitPrice: 800,
      desiredQuantity: 2,
    })

    expect(updatedCircle).toMatchObject({ spaceNumber: '東A-12', priority: 'high' })
    expect(updatedItem).toMatchObject({
      plannedUnitPrice: 800,
      desiredQuantity: 2,
    })
    await expect(repositories.circles.get(second.id)).resolves.toEqual(second)
    await expect(
      controller.updateItem(firstItem.id, { plannedUnitPrice: -1 }),
    ).rejects.toBeInstanceOf(ValidationError)
    await expect(repositories.items.get(firstItem.id)).resolves.toEqual(updatedItem)
    await expect(
      controller.createCircle('missing-event', circleInput()),
    ).rejects.toBeInstanceOf(NotFoundError)
    await expect(
      controller.createItem('missing-circle', itemInput()),
    ).rejects.toBeInstanceOf(NotFoundError)
    await expect(repositories.circles.listByEvent('missing-event')).resolves.toEqual([])
  })
  it('画像を実デコード後に差し替え、デコード失敗時は既存データを維持する', async () => {
    await repositories.events.create(event('event-1'))
    await repositories.images.create(image('old-image'))
    const baseController = new ShoppingController(
      createTestDependencies(repositories, { uuids: ['circle-1'] }),
    )
    const circle = await baseController.createCircle(
      'event-1',
      circleInput({ imageId: 'old-image' }),
    )
    const decodedData = new Blob(['new-image'], { type: 'image/webp' })
    const successfulImageService: ImageService = {
      decode: async () => ({
        data: decodedData,
        mimeType: 'image/webp',
        width: 320,
        height: 240,
      }),
    }
    const updateController = new ShoppingController(
      createTestDependencies(repositories, { uuids: ['new-image'] }),
      successfulImageService,
    )

    const updated = await updateController.updateCircle(
      circle.id,
      { memo: '画像更新済み' },
      new Blob(['file'], { type: 'image/webp' }) as File,
    )

    expect(updated).toMatchObject({ imageId: 'new-image', memo: '画像更新済み' })
    await expect(repositories.images.get('new-image')).resolves.toMatchObject({
      data: decodedData,
      mimeType: 'image/webp',
      width: 320,
      height: 240,
    })
    await expect(repositories.images.get('old-image')).resolves.toBeUndefined()

    const itemController = new ShoppingController(
      createTestDependencies(repositories, {
        uuids: ['item-image', 'item-with-image'],
      }),
      successfulImageService,
    )
    const itemWithImage = await itemController.createItem(
      circle.id,
      itemInput({ name: '画像付き頒布物' }),
      new Blob(['item-file'], { type: 'image/webp' }) as File,
    )
    expect(itemWithImage).toMatchObject({
      id: 'item-with-image',
      imageId: 'item-image',
      name: '画像付き頒布物',
    })
    await expect(repositories.images.get('item-image')).resolves.toBeDefined()

    const failedImageService: ImageService = {
      decode: async () => {
        throw new ImageDecodeError('画像を読み取れませんでした。')
      },
    }
    const failedController = new ShoppingController(
      createTestDependencies(repositories, { uuids: ['unused-image'] }),
      failedImageService,
    )
    await expect(
      failedController.updateCircle(
        circle.id,
        { memo: '保存してはいけない' },
        new Blob(['broken'], { type: 'image/png' }) as File,
      ),
    ).rejects.toBeInstanceOf(ImageDecodeError)

    await expect(repositories.circles.get(circle.id)).resolves.toEqual(updated)
    await expect(repositories.images.get('new-image')).resolves.toBeDefined()
    await expect(repositories.images.get('unused-image')).resolves.toBeUndefined()
  })
})

describe('ShoppingControllerの買い物リスト取得', () => {
  it('優先度・スペース番号・手動順で取得し、頒布物ごとの予定金額と合計を返す', async () => {
    await repositories.events.create(event('event-1'))
    const controller = new ShoppingController(
      createTestDependencies(repositories, {
        uuids: ['circle-low', 'circle-high-b', 'circle-high-a', 'item-1', 'item-2'],
      }),
    )
    const low = await controller.createCircle(
      'event-1',
      circleInput({ priority: 'low', spaceNumber: 'A-2', manualOrder: 0 }),
    )
    const highB = await controller.createCircle(
      'event-1',
      circleInput({ priority: 'high', spaceNumber: 'B-1', manualOrder: 2 }),
    )
    const highA = await controller.createCircle(
      'event-1',
      circleInput({ priority: 'high', spaceNumber: 'A-10', manualOrder: 1 }),
    )
    await controller.createItem(
      highB.id,
      itemInput({ plannedUnitPrice: 600, desiredQuantity: 2 }),
    )
    await controller.createItem(
      low.id,
      itemInput({ plannedUnitPrice: 300, desiredQuantity: 1 }),
    )

    const byPriority = await controller.getShoppingList('event-1', 'priority')
    const bySpace = await controller.getShoppingList('event-1', 'space-number')
    const byManual = await controller.getShoppingList('event-1', 'manual')

    expect(byPriority.circles.map(({ circle }) => circle.id)).toEqual([
      highA.id,
      highB.id,
      low.id,
    ])
    expect(bySpace.circles.map(({ circle }) => circle.id)).toEqual([
      low.id,
      highA.id,
      highB.id,
    ])
    expect(byManual.circles.map(({ circle }) => circle.id)).toEqual([
      low.id,
      highA.id,
      highB.id,
    ])
    const highBCircle = byPriority.circles.find(
      ({ circle }) => circle.id === highB.id,
    )
    expect(highBCircle?.items[0]?.plannedAmount).toBe(1_200)
    expect(highBCircle?.plannedTotal).toBe(1_200)
    expect(byPriority.plannedTotal).toBe(1_500)
  })
  it('手動順をイベント内で保存し、不完全または重複した順序を拒否する', async () => {
    await repositories.events.create(event('event-1'))
    const controller = new ShoppingController(
      createTestDependencies(repositories, {
        uuids: ['circle-1', 'circle-2', 'circle-3'],
      }),
    )
    const first = await controller.createCircle(
      'event-1',
      circleInput({ name: '第一', manualOrder: 0 }),
    )
    const second = await controller.createCircle(
      'event-1',
      circleInput({ name: '第二', manualOrder: 0 }),
    )
    const third = await controller.createCircle(
      'event-1',
      circleInput({ name: '第三', manualOrder: 5 }),
    )

    const reordered = await controller.reorderCircles('event-1', [
      third.id,
      first.id,
      second.id,
    ])

    expect(reordered.map(({ id, manualOrder }) => ({ id, manualOrder }))).toEqual([
      { id: third.id, manualOrder: 0 },
      { id: first.id, manualOrder: 1 },
      { id: second.id, manualOrder: 2 },
    ])
    await expect(
      controller.getShoppingList('event-1', 'manual'),
    ).resolves.toMatchObject({
      circles: [
        { circle: { id: third.id } },
        { circle: { id: first.id } },
        { circle: { id: second.id } },
      ],
    })

    await expect(
      controller.reorderCircles('event-1', [first.id, first.id, third.id]),
    ).rejects.toBeInstanceOf(ValidationError)
    const afterRejectedOrder = await controller.getShoppingList(
      'event-1',
      'manual',
    )
    expect(afterRejectedOrder.circles.map(({ circle }) => circle.id)).toEqual([
      third.id,
      first.id,
      second.id,
    ])
  })
})

describe('ShoppingControllerの連鎖削除', () => {
  it('サークル削除で配下データを削除し、頒布物削除では対象と画像だけを削除する', async () => {
    const targetEvent = event('event-1')
    await repositories.events.create(targetEvent)
    for (const imageId of [
      'circle-image',
      'item-image',
      'kept-item-image',
      'map-image',
    ]) {
      await repositories.images.create(image(imageId))
    }
    const controller = new ShoppingController(
      createTestDependencies(repositories, {
        uuids: ['circle-1', 'item-delete', 'item-cascade'],
      }),
    )
    const circle = await controller.createCircle(
      targetEvent.id,
      circleInput({ imageId: 'circle-image' }),
    )
    const deletedItem = await controller.createItem(
      circle.id,
      itemInput({ imageId: 'item-image' }),
    )
    const cascadedItem = await controller.createItem(
      circle.id,
      itemInput({ imageId: 'kept-item-image' }),
    )
    await repositories.maps.create({
      id: 'map-1',
      eventId: targetEvent.id,
      name: '東ホール',
      imageId: 'map-image',
      order: 0,
    })
    await repositories.markers.create({
      id: 'marker-1',
      mapId: 'map-1',
      circleId: circle.id,
      xRatio: 0.2,
      yRatio: 0.3,
    })

    await controller.deleteItem(deletedItem.id)

    await expect(repositories.items.get(deletedItem.id)).resolves.toBeUndefined()
    await expect(repositories.images.get('item-image')).resolves.toBeUndefined()
    await expect(repositories.circles.get(circle.id)).resolves.toEqual(circle)
    await expect(repositories.items.get(cascadedItem.id)).resolves.toEqual(cascadedItem)

    await controller.deleteCircle(circle.id)

    await expect(repositories.circles.get(circle.id)).resolves.toBeUndefined()
    await expect(repositories.items.get(cascadedItem.id)).resolves.toBeUndefined()
    await expect(repositories.images.get('circle-image')).resolves.toBeUndefined()
    await expect(repositories.images.get('kept-item-image')).resolves.toBeUndefined()
    await expect(repositories.markers.get('marker-1')).resolves.toBeUndefined()
    await expect(repositories.maps.get('map-1')).resolves.toBeDefined()
    await expect(repositories.images.get('map-image')).resolves.toBeDefined()
  })
})
