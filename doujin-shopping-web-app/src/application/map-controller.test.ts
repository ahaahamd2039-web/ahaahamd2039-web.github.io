// @vitest-environment node

import 'fake-indexeddb/auto'

import { deleteDB } from 'idb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  ImageDecodeError,
  NotFoundError,
  ValidationError,
  type Circle,
  type Event,
  type Item,
  type Marker,
} from '../domain'
import { DatabaseManager, createRepositories, type Repositories } from '../repository'
import { createTestDependencies } from '../test/dependencies'
import type { ImageService } from './image-service'
import { MapController } from './map-controller'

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

function decodedImageService(width = 640, height = 480): ImageService {
  return {
    decode: async (file) => ({
      data: file,
      mimeType: 'image/png',
      width,
      height,
    }),
  }
}

function imageFile(contents: string): File {
  return new Blob([contents], { type: 'image/png' }) as File
}

beforeEach(() => {
  databaseNumber += 1
  manager = new DatabaseManager(`map-controller-test-${databaseNumber}`)
  repositories = createRepositories(manager)
})

afterEach(async () => {
  await manager.close()
  await deleteDB(manager.name)
})

describe('MapController', () => {
  it('デコードしたBlobと寸法を保存し、同じイベントの複数マップを表示順で取得する', async () => {
    const targetEvent = event('event-target')
    const otherEvent = event('event-other')
    await repositories.events.create(targetEvent)
    await repositories.events.create(otherEvent)
    const controller = new MapController(
      createTestDependencies(repositories, {
        uuids: ['map-1', 'image-1', 'map-2', 'image-2', 'map-other', 'image-other'],
      }),
      decodedImageService(),
    )
    const firstFile = imageFile('first-map')
    const secondFile = imageFile('second-map')

    const first = await controller.addMap(targetEvent.id, firstFile, ' 東ホール ')
    const second = await controller.addMap(targetEvent.id, secondFile, '西ホール')
    await controller.addMap(otherEvent.id, imageFile('other-map'), '別イベント')

    expect(first).toMatchObject({
      id: 'map-1',
      eventId: targetEvent.id,
      name: '東ホール',
      imageId: 'image-1',
      order: 0,
    })
    expect(second.order).toBe(1)
    await expect(controller.listMaps(targetEvent.id)).resolves.toEqual([
      first,
      second,
    ])

    const firstImage = await repositories.images.get(first.imageId)
    expect(firstImage).toMatchObject({
      id: 'image-1',
      mimeType: 'image/png',
      width: 640,
      height: 480,
    })
    expect(firstImage?.data).toBeInstanceOf(Blob)
    expect(firstImage?.data.size).toBe(firstFile.size)
  })

  it('画像デコード失敗時は既存マップを変更しない', async () => {
    const targetEvent = event('event-decode-failure')
    await repositories.events.create(targetEvent)
    const successfulController = new MapController(
      createTestDependencies(repositories, {
        uuids: ['map-existing', 'image-existing'],
      }),
      decodedImageService(),
    )
    const existing = await successfulController.addMap(
      targetEvent.id,
      imageFile('existing'),
      '既存マップ',
    )
    const failingController = new MapController(
      createTestDependencies(repositories),
      {
        decode: async () => {
          throw new ImageDecodeError()
        },
      },
    )

    await expect(
      failingController.addMap(
        targetEvent.id,
        imageFile('broken'),
        '破損マップ',
      ),
    ).rejects.toBeInstanceOf(ImageDecodeError)

    await expect(repositories.maps.listByEvent(targetEvent.id)).resolves.toEqual([
      existing,
    ])
    await expect(repositories.images.list()).resolves.toHaveLength(1)
  })

  it('マップ削除時に画像と配下マーカーを削除し、別マップを維持する', async () => {
    const targetEvent = event('event-delete')
    await repositories.events.create(targetEvent)
    const controller = new MapController(
      createTestDependencies(repositories, {
        uuids: ['map-delete', 'image-delete', 'map-keep', 'image-keep'],
      }),
      decodedImageService(),
    )
    const targetMap = await controller.addMap(
      targetEvent.id,
      imageFile('delete'),
      '削除対象',
    )
    const keptMap = await controller.addMap(
      targetEvent.id,
      imageFile('keep'),
      '維持対象',
    )
    const circle: Circle = {
      id: 'circle-1',
      eventId: targetEvent.id,
      name: 'サークル',
      spaceNumber: 'A-01',
      priority: 'normal',
      manualOrder: 0,
      memo: '',
      referenceUrl: '',
      thumbnailImageId: null,
      imageId: null,
    }
    const marker: Marker = {
      id: 'marker-1',
      mapId: targetMap.id,
      circleId: circle.id,
      xRatio: 0.25,
      yRatio: 0.75,
    }
    await repositories.circles.create(circle)
    await repositories.markers.create(marker)

    await controller.deleteMap(targetMap.id)

    await expect(repositories.maps.get(targetMap.id)).resolves.toBeUndefined()
    await expect(repositories.images.get(targetMap.imageId)).resolves.toBeUndefined()
    await expect(repositories.markers.get(marker.id)).resolves.toBeUndefined()
    await expect(repositories.maps.get(keptMap.id)).resolves.toEqual(keptMap)
    await expect(repositories.images.get(keptMap.imageId)).resolves.toBeDefined()
  })

  it('マーカー配置と移動を正規化して保存する', async () => {
    const targetEvent = event('event-marker')
    await repositories.events.create(targetEvent)
    const circle: Circle = {
      id: 'circle-marker',
      eventId: targetEvent.id,
      name: '配置対象サークル',
      spaceNumber: 'A-01',
      priority: 'high',
      manualOrder: 0,
      memo: '',
      referenceUrl: '',
      thumbnailImageId: null,
      imageId: null,
    }
    await repositories.circles.create(circle)
    const controller = new MapController(
      createTestDependencies(repositories, {
        uuids: ['map-marker', 'image-marker', 'marker-created'],
      }),
      decodedImageService(),
    )
    const map = await controller.addMap(
      targetEvent.id,
      imageFile('marker-map'),
      '配置マップ',
    )

    const placed = await controller.placeMarker(map.id, circle.id, {
      xRatio: -0.2,
      yRatio: 1.4,
    })
    expect(placed).toEqual({
      id: 'marker-created',
      mapId: map.id,
      circleId: circle.id,
      xRatio: 0,
      yRatio: 1,
    })

    const moved = await controller.moveMarker(placed.id, {
      xRatio: 0.35,
      yRatio: 0.65,
    })
    expect(moved).toEqual({
      ...placed,
      xRatio: 0.35,
      yRatio: 0.65,
    })
    await expect(repositories.markers.get(placed.id)).resolves.toEqual(moved)
  })

  it('別イベントのサークルをマップへ配置しない', async () => {
    const mapEvent = event('event-map')
    const circleEvent = event('event-circle')
    await repositories.events.create(mapEvent)
    await repositories.events.create(circleEvent)
    const circle: Circle = {
      id: 'circle-other-event',
      eventId: circleEvent.id,
      name: '別イベントのサークル',
      spaceNumber: '',
      priority: 'normal',
      manualOrder: 0,
      memo: '',
      referenceUrl: '',
      thumbnailImageId: null,
      imageId: null,
    }
    await repositories.circles.create(circle)
    const controller = new MapController(
      createTestDependencies(repositories, {
        uuids: ['map-event', 'image-event'],
      }),
      decodedImageService(),
    )
    const map = await controller.addMap(
      mapEvent.id,
      imageFile('event-map'),
      'イベントマップ',
    )

    await expect(
      controller.placeMarker(map.id, circle.id, {
        xRatio: 0.5,
        yRatio: 0.5,
      }),
    ).rejects.toBeInstanceOf(ValidationError)
    await expect(repositories.markers.list()).resolves.toEqual([])
  })

  it('画面表示用にマーカー詳細と未配置サークルを取得する', async () => {
    const targetEvent = event('event-page')
    await repositories.events.create(targetEvent)
    const placedCircle: Circle = {
      id: 'circle-placed',
      eventId: targetEvent.id,
      name: '配置済みサークル',
      spaceNumber: '東A-01',
      priority: 'high',
      manualOrder: 0,
      memo: '',
      referenceUrl: '',
      thumbnailImageId: null,
      imageId: null,
    }
    const unplacedCircle: Circle = {
      ...placedCircle,
      id: 'circle-unplaced',
      name: '未配置サークル',
      manualOrder: 1,
    }
    const item: Item = {
      id: 'item-page',
      circleId: placedCircle.id,
      name: '新刊',
      plannedUnitPrice: 500,
      desiredQuantity: 1,
      memo: '',
      imageId: null,
      status: 'purchased',
      actualUnitPrice: 500,
      purchasedQuantity: 1,
    }
    await repositories.circles.create(placedCircle)
    await repositories.circles.create(unplacedCircle)
    await repositories.items.create(item)
    const controller = new MapController(
      createTestDependencies(repositories, {
        uuids: ['map-page', 'image-page'],
      }),
      decodedImageService(),
    )
    const map = await controller.addMap(
      targetEvent.id,
      imageFile('page-map'),
      '東ホール',
    )
    const marker: Marker = {
      id: 'marker-page',
      mapId: map.id,
      circleId: placedCircle.id,
      xRatio: 0.2,
      yRatio: 0.3,
    }
    await repositories.markers.create(marker)

    await expect(controller.getMapPage(targetEvent.id)).resolves.toEqual({
      maps: [
        {
          map,
          image: expect.objectContaining({ id: map.imageId, width: 640, height: 480 }),
          markers: [{ marker, circle: placedCircle, items: [item] }],
        },
      ],
      unplacedCircles: [unplacedCircle],
    })
  })

  it('存在しないイベントにはマップを追加・取得しない', async () => {
    const controller = new MapController(
      createTestDependencies(repositories),
      decodedImageService(),
    )

    await expect(
      controller.addMap('missing', imageFile('map'), 'マップ'),
    ).rejects.toBeInstanceOf(NotFoundError)
    await expect(controller.listMaps('missing')).rejects.toBeInstanceOf(
      NotFoundError,
    )
    await expect(repositories.maps.list()).resolves.toEqual([])
  })
})
