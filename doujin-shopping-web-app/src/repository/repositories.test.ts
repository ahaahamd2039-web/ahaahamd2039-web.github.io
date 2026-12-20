// @vitest-environment node

import 'fake-indexeddb/auto'

import { deleteDB } from 'idb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  NotFoundError,
  StorageTransactionError,
  ValidationError,
  type Circle,
  type Event,
  type Image,
  type Item,
  type Marker,
  type VenueMap,
} from '../domain'
import { DatabaseManager } from './database'
import {
  ItemRepository,
  createRepositories,
  type Repositories,
} from './repositories'

let databaseNumber = 0
let manager: DatabaseManager
let repositories: Repositories

function event(id: string): Event {
  return {
    id,
    name: `イベント${id}`,
    eventDate: '2027-01-01',
    venueName: '会場',
    memo: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
}

function circle(
  id: string,
  eventId: string,
  imageId: string | null = null,
  thumbnailImageId: string | null = null,
): Circle {
  return {
    id,
    eventId,
    name: `サークル${id}`,
    spaceNumber: 'A-01',
    priority: 'normal',
    manualOrder: 0,
    memo: '',
    referenceUrl: '',
    imageId,
    thumbnailImageId,
  }
}

function item(id: string, circleId: string, imageId: string | null = null): Item {
  return {
    id,
    circleId,
    name: `頒布物${id}`,
    plannedUnitPrice: 500,
    desiredQuantity: 1,
    memo: '',
    imageId,
    status: 'unprocessed',
    actualUnitPrice: null,
    purchasedQuantity: null,
  }
}

function image(id: string): Image {
  return {
    id,
    data: new Blob([id], { type: 'image/png' }),
    mimeType: 'image/png',
    width: 100,
    height: 80,
  }
}

function venueMap(id: string, eventId: string, imageId: string): VenueMap {
  return { id, eventId, imageId, name: `マップ${id}`, order: 0 }
}

function marker(id: string, mapId: string, circleId: string): Marker {
  return { id, mapId, circleId, xRatio: 0.25, yRatio: 0.75 }
}

async function addCompleteEvent(suffix: string): Promise<{
  event: Event
  circle: Circle
  item: Item
  map: VenueMap
  marker: Marker
  images: Image[]
}> {
  const records = {
    event: event(`event-${suffix}`),
    circle: circle(
      `circle-${suffix}`,
      `event-${suffix}`,
      `circle-image-${suffix}`,
      `circle-thumbnail-${suffix}`,
    ),
    item: item(`item-${suffix}`, `circle-${suffix}`, `item-image-${suffix}`),
    map: venueMap(`map-${suffix}`, `event-${suffix}`, `map-image-${suffix}`),
    marker: marker(`marker-${suffix}`, `map-${suffix}`, `circle-${suffix}`),
    images: [
      image(`circle-image-${suffix}`),
      image(`circle-thumbnail-${suffix}`),
      image(`item-image-${suffix}`),
      image(`map-image-${suffix}`),
    ],
  }
  await repositories.events.create(records.event)
  for (const record of records.images) await repositories.images.create(record)
  await repositories.circles.create(records.circle)
  await repositories.items.create(records.item)
  await repositories.maps.create(records.map)
  await repositories.markers.create(records.marker)
  return records
}

beforeEach(() => {
  databaseNumber += 1
  manager = new DatabaseManager(`repository-test-${databaseNumber}`)
  repositories = createRepositories(manager)
})

afterEach(async () => {
  await manager.close()
  await deleteDB(manager.name)
})

describe('各エンティティのCRUD', () => {
  it('作成・取得・一覧・対象更新を行い、非対象データを変更しない', async () => {
    const firstEvent = event('event-1')
    const secondEvent = event('event-2')
    await repositories.events.create(firstEvent)
    await repositories.events.create(secondEvent)
    await expect(repositories.events.get(firstEvent.id)).resolves.toEqual(firstEvent)
    expect(await repositories.events.list()).toHaveLength(2)
    await repositories.events.update(firstEvent.id, { memo: '更新済み' })
    await expect(repositories.events.get(secondEvent.id)).resolves.toEqual(secondEvent)

    const firstCircle = circle('circle-1', firstEvent.id)
    const secondCircle = circle('circle-2', secondEvent.id)
    await repositories.circles.create(firstCircle)
    await repositories.circles.create(secondCircle)
    await expect(repositories.circles.listByEvent(firstEvent.id)).resolves.toEqual([firstCircle])
    await repositories.circles.update(firstCircle.id, { spaceNumber: 'B-10' })
    await expect(repositories.circles.get(secondCircle.id)).resolves.toEqual(secondCircle)

    const firstItem = item('item-1', firstCircle.id)
    const secondItem = item('item-2', secondCircle.id)
    await repositories.items.create(firstItem)
    await repositories.items.create(secondItem)
    await expect(repositories.items.listByCircle(firstCircle.id)).resolves.toEqual([firstItem])
    await expect(repositories.items.listByEvent(firstEvent.id)).resolves.toEqual([firstItem])
    await repositories.items.update(firstItem.id, { memo: '更新済み' })
    await expect(repositories.items.get(secondItem.id)).resolves.toEqual(secondItem)

    const firstImage = image('image-1')
    const secondImage = image('image-2')
    await repositories.images.create(firstImage)
    await repositories.images.create(secondImage)
    await repositories.images.update(firstImage.id, { width: 200 })
    expect((await repositories.images.get(firstImage.id))?.width).toBe(200)
    expect((await repositories.images.get(secondImage.id))?.width).toBe(100)

    const firstMap = venueMap('map-1', firstEvent.id, firstImage.id)
    const secondMap = venueMap('map-2', secondEvent.id, secondImage.id)
    await repositories.maps.create(firstMap)
    await repositories.maps.create(secondMap)
    await expect(repositories.maps.listByEvent(firstEvent.id)).resolves.toEqual([firstMap])
    await repositories.maps.update(firstMap.id, { name: '東ホール' })
    await expect(repositories.maps.get(secondMap.id)).resolves.toEqual(secondMap)

    const firstMarker = marker('marker-1', firstMap.id, firstCircle.id)
    const secondMarker = marker('marker-2', secondMap.id, secondCircle.id)
    await repositories.markers.create(firstMarker)
    await repositories.markers.create(secondMarker)
    await expect(repositories.markers.listByMap(firstMap.id)).resolves.toEqual([firstMarker])
    await repositories.markers.update(firstMarker.id, { xRatio: 0.5 })
    await expect(repositories.markers.get(secondMarker.id)).resolves.toEqual(secondMarker)

    await repositories.markers.delete(firstMarker.id)
    await repositories.images.delete(firstImage.id)
    await expect(repositories.markers.get(firstMarker.id)).resolves.toBeUndefined()
    await expect(repositories.images.get(firstImage.id)).resolves.toBeUndefined()
  })

  it('存在しない対象の更新と削除ではNotFoundErrorを返す', async () => {
    await expect(repositories.events.update('missing', { memo: 'x' })).rejects.toBeInstanceOf(NotFoundError)
    await expect(repositories.items.delete('missing')).rejects.toBeInstanceOf(NotFoundError)
  })
})

describe('関連データのトランザクション削除', () => {
  it('イベント配下だけを全ストアから削除し、他イベントを維持する', async () => {
    const target = await addCompleteEvent('target')
    const other = await addCompleteEvent('other')

    await repositories.events.delete(target.event.id)

    await expect(repositories.events.get(target.event.id)).resolves.toBeUndefined()
    await expect(repositories.circles.get(target.circle.id)).resolves.toBeUndefined()
    await expect(repositories.items.get(target.item.id)).resolves.toBeUndefined()
    await expect(repositories.maps.get(target.map.id)).resolves.toBeUndefined()
    await expect(repositories.markers.get(target.marker.id)).resolves.toBeUndefined()
    for (const record of target.images) {
      await expect(repositories.images.get(record.id)).resolves.toBeUndefined()
    }
    await expect(repositories.events.get(other.event.id)).resolves.toEqual(other.event)
    await expect(repositories.circles.get(other.circle.id)).resolves.toEqual(other.circle)
    await expect(repositories.items.get(other.item.id)).resolves.toEqual(other.item)
    await expect(repositories.maps.get(other.map.id)).resolves.toEqual(other.map)
    await expect(repositories.markers.get(other.marker.id)).resolves.toEqual(other.marker)
  })

  it('サークル削除で配下の頒布物・画像・マーカーだけを削除する', async () => {
    const target = await addCompleteEvent('circle-delete')
    const unrelatedCircle = circle('circle-keep', target.event.id)
    await repositories.circles.create(unrelatedCircle)

    await repositories.circles.delete(target.circle.id)

    await expect(repositories.circles.get(target.circle.id)).resolves.toBeUndefined()
    await expect(repositories.items.get(target.item.id)).resolves.toBeUndefined()
    await expect(repositories.markers.get(target.marker.id)).resolves.toBeUndefined()
    await expect(repositories.images.get(target.circle.imageId!)).resolves.toBeUndefined()
    await expect(repositories.images.get(target.circle.thumbnailImageId!)).resolves.toBeUndefined()
    await expect(repositories.images.get(target.item.imageId!)).resolves.toBeUndefined()
    await expect(repositories.circles.get(unrelatedCircle.id)).resolves.toEqual(unrelatedCircle)
    await expect(repositories.maps.get(target.map.id)).resolves.toEqual(target.map)
    await expect(repositories.images.get(target.map.imageId)).resolves.toEqual(target.images[3])
  })

  it('頒布物削除で画像を削除し、同じサークルの別頒布物を維持する', async () => {
    const target = await addCompleteEvent('item-delete')
    const kept = item('item-keep', target.circle.id)
    await repositories.items.create(kept)

    await repositories.items.delete(target.item.id)

    await expect(repositories.items.get(target.item.id)).resolves.toBeUndefined()
    await expect(repositories.images.get(target.item.imageId!)).resolves.toBeUndefined()
    await expect(repositories.items.get(kept.id)).resolves.toEqual(kept)
  })

  it('マップ削除で画像と配下マーカーを削除し、他マップを維持する', async () => {
    const target = await addCompleteEvent('map-delete')
    const otherImage = image('map-image-keep')
    const otherMap = venueMap('map-keep', target.event.id, otherImage.id)
    await repositories.images.create(otherImage)
    await repositories.maps.create(otherMap)

    await repositories.maps.delete(target.map.id)

    await expect(repositories.maps.get(target.map.id)).resolves.toBeUndefined()
    await expect(repositories.images.get(target.map.imageId)).resolves.toBeUndefined()
    await expect(repositories.markers.get(target.marker.id)).resolves.toBeUndefined()
    await expect(repositories.maps.get(otherMap.id)).resolves.toEqual(otherMap)
    await expect(repositories.images.get(otherImage.id)).resolves.toEqual(otherImage)
  })
})

describe('状態更新、マーカー配置、ロールバック', () => {
  it('購入状態を最後の値で置き換え、非購入状態で実績値を消去する', async () => {
    const record = item('item-status', 'circle-status')
    await repositories.items.create(record)

    await repositories.items.updatePurchaseStatus(record.id, {
      status: 'purchased',
      actualUnitPrice: 700,
      purchasedQuantity: 2,
    })
    const updated = await repositories.items.updatePurchaseStatus(record.id, { status: 'skipped' })

    expect(updated).toMatchObject({
      status: 'skipped',
      actualUnitPrice: null,
      purchasedQuantity: null,
    })
  })

  it('不正な購入実績ではトランザクションを開始しない', async () => {
    let openCount = 0
    const repository = new ItemRepository({
      open: () => {
        openCount += 1
        throw new Error('openは呼ばれない')
      },
    })

    await expect(repository.updatePurchaseStatus('item', {
      status: 'purchased',
      actualUnitPrice: -1,
      purchasedQuantity: 1,
    })).rejects.toBeInstanceOf(ValidationError)
    expect(openCount).toBe(0)
  })

  it('同じサークルを再配置すると既存マーカーを移動する', async () => {
    const first = marker('marker-original', 'map-1', 'circle-1')
    await repositories.markers.place(first)

    const moved = await repositories.markers.place({
      ...marker('marker-unused', 'map-2', 'circle-1'),
      xRatio: 0.8,
      yRatio: 0.2,
    })

    expect(moved).toEqual({ ...first, mapId: 'map-2', xRatio: 0.8, yRatio: 0.2 })
    await expect(repositories.markers.list()).resolves.toEqual([moved])
  })

  it('複数ストア書き込みの途中失敗時に全書き込みを取り消す', async () => {
    const existingImage = image('image-existing')
    const existingMap = venueMap('map-duplicate', 'event-1', existingImage.id)
    await repositories.images.create(existingImage)
    await repositories.maps.create(existingMap)
    const rolledBackImage = image('image-rollback')
    const duplicateMap = venueMap(existingMap.id, 'event-1', rolledBackImage.id)

    await expect(
      repositories.maps.createWithImage(duplicateMap, rolledBackImage),
    ).rejects.toBeInstanceOf(StorageTransactionError)

    await expect(repositories.images.get(rolledBackImage.id)).resolves.toBeUndefined()
    await expect(repositories.maps.get(existingMap.id)).resolves.toEqual(existingMap)
  })
})

describe('サークルのサムネイル保存と旧データ互換', () => {
  it('新しい画像と更新を同時に保存し、差し替え・取り消しで参照されなくなった画像を削除する', async () => {
    const target = circle('circle-thumb', 'event-1', 'large-1', 'thumb-1')
    await repositories.images.create(image('large-1'))
    await repositories.images.create(image('thumb-1'))
    await repositories.circles.create(target)

    const replaced = await repositories.circles.update(
      target.id,
      { thumbnailImageId: 'thumb-2' },
      [image('thumb-2')],
    )
    expect(replaced.thumbnailImageId).toBe('thumb-2')
    await expect(repositories.images.get('thumb-1')).resolves.toBeUndefined()
    await expect(repositories.images.get('thumb-2')).resolves.toBeDefined()
    await expect(repositories.images.get('large-1')).resolves.toBeDefined()

    const cleared = await repositories.circles.update(target.id, { thumbnailImageId: null })
    expect(cleared.thumbnailImageId).toBeNull()
    await expect(repositories.images.get('thumb-2')).resolves.toBeUndefined()
    await expect(repositories.images.get('large-1')).resolves.toBeDefined()
  })

  it('更新の途中で失敗したら新しい画像も更新も取り消し、既存データを維持する', async () => {
    const target = circle('circle-rollback', 'event-1', null, 'thumb-1')
    await repositories.images.create(image('thumb-1'))
    await repositories.images.create(image('duplicate'))
    await repositories.circles.create(target)

    // 既存IDと衝突する画像の追加は失敗し、旧サムネイルの削除も行われない。
    await expect(
      repositories.circles.update(target.id, { thumbnailImageId: 'duplicate' }, [image('duplicate')]),
    ).rejects.toBeInstanceOf(StorageTransactionError)

    await expect(repositories.circles.get(target.id)).resolves.toEqual(target)
    await expect(repositories.images.get('thumb-1')).resolves.toBeDefined()
    await expect(
      repositories.circles.update(target.id, { memo: 'x' }, [image('unreferenced')]),
    ).rejects.toBeInstanceOf(StorageTransactionError)
    await expect(repositories.images.get('unreferenced')).resolves.toBeUndefined()
  })

  it('thumbnailImageIdが欠落した旧レコードをnullとして読み出す', async () => {
    const database = await manager.open()
    const { thumbnailImageId: _omitted, ...legacy } = circle('circle-legacy', 'event-1')
    await database.put('circles', legacy as Circle)

    await expect(repositories.circles.get('circle-legacy')).resolves.toMatchObject({
      thumbnailImageId: null,
    })
    await expect(repositories.circles.listByEvent('event-1')).resolves.toMatchObject([
      { thumbnailImageId: null },
    ])
    const updated = await repositories.circles.update('circle-legacy', { memo: '更新' })
    expect(updated.thumbnailImageId).toBeNull()
  })

  it('新規作成では拡大画像とサムネイルを同じトランザクションで保存する', async () => {
    const created = circle('circle-new', 'event-1', 'large', 'thumb')

    await repositories.circles.createWithImages(created, [image('large'), image('thumb')])
    await expect(repositories.circles.get(created.id)).resolves.toEqual(created)
    await expect(repositories.images.get('thumb')).resolves.toBeDefined()

    await expect(
      repositories.circles.createWithImages(circle('circle-bad', 'event-1', 'a', 'b'), [image('a'), image('unrelated')]),
    ).rejects.toBeInstanceOf(StorageTransactionError)
    await expect(repositories.images.get('a')).resolves.toBeUndefined()
    await expect(repositories.circles.get('circle-bad')).resolves.toBeUndefined()
  })
})
