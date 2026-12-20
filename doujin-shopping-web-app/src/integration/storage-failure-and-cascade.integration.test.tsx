import 'fake-indexeddb/auto'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  EventController,
  MapController,
  ShoppingController,
  confirmEventDeletion,
  runSavingOperation,
  type ImageService,
} from '../application'
import {
  ImageDecodeError,
  type Circle,
  type Event,
  type Image,
  type Item,
  type Marker,
  type VenueMap,
} from '../domain'
import {
  DatabaseManager,
  EventRepository,
  createRepositories,
  type Repositories,
} from '../repository'
import { createTestDependencies } from '../test/dependencies'
import { AppStatusProvider, AppStatusRegion, useAppStatus } from '../ui/shell/AppStatus'

let databaseNumber = 0
let manager: DatabaseManager
let repositories: Repositories

interface CompleteGraph {
  event: Event
  circle: Circle
  item: Item
  map: VenueMap
  marker: Marker
  images: {
    circle: Image
    thumbnail: Image
    item: Image
    map: Image
  }
}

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

function image(id: string): Image {
  return {
    id,
    data: new Blob([id], { type: 'image/png' }),
    mimeType: 'image/png',
    width: 100,
    height: 80,
  }
}

async function seedCompleteGraph(suffix: string): Promise<CompleteGraph> {
  const graph: CompleteGraph = {
    event: event(`event-${suffix}`),
    circle: {
      id: `circle-${suffix}`,
      eventId: `event-${suffix}`,
      name: `サークル${suffix}`,
      spaceNumber: 'A-01',
      priority: 'normal',
      manualOrder: 0,
      memo: '',
      referenceUrl: '',
      imageId: `circle-image-${suffix}`,
      thumbnailImageId: `circle-thumbnail-${suffix}`,
    },
    item: {
      id: `item-${suffix}`,
      circleId: `circle-${suffix}`,
      name: `頒布物${suffix}`,
      plannedUnitPrice: 500,
      desiredQuantity: 1,
      memo: '',
      imageId: `item-image-${suffix}`,
      status: 'unprocessed',
      actualUnitPrice: null,
      purchasedQuantity: null,
    },
    map: {
      id: `map-${suffix}`,
      eventId: `event-${suffix}`,
      name: `マップ${suffix}`,
      imageId: `map-image-${suffix}`,
      order: 0,
    },
    marker: {
      id: `marker-${suffix}`,
      mapId: `map-${suffix}`,
      circleId: `circle-${suffix}`,
      xRatio: 0.25,
      yRatio: 0.75,
    },
    images: {
      circle: image(`circle-image-${suffix}`),
      thumbnail: image(`circle-thumbnail-${suffix}`),
      item: image(`item-image-${suffix}`),
      map: image(`map-image-${suffix}`),
    },
  }

  await repositories.events.create(graph.event)
  await repositories.images.create(graph.images.circle)
  await repositories.images.create(graph.images.thumbnail)
  await repositories.images.create(graph.images.item)
  await repositories.images.create(graph.images.map)
  await repositories.circles.create(graph.circle)
  await repositories.items.create(graph.item)
  await repositories.maps.create(graph.map)
  await repositories.markers.create(graph.marker)
  return graph
}

/** 全ストアを横断し、参照切れとどこからも参照されない画像がないことを確認する。 */
async function expectReferentialIntegrity(): Promise<void> {
  const [events, circles, items, maps, markers, images] = await Promise.all([
    repositories.events.list(),
    repositories.circles.list(),
    repositories.items.list(),
    repositories.maps.list(),
    repositories.markers.list(),
    repositories.images.list(),
  ])
  const eventIds = new Set(events.map(({ id }) => id))
  const circlesById = new Map(circles.map((record) => [record.id, record]))
  const mapsById = new Map(maps.map((record) => [record.id, record]))
  const imageIds = new Set(images.map(({ id }) => id))
  const referencedImageIds = new Set<string>()

  for (const circle of circles) {
    expect(eventIds, `${circle.id}のイベント参照`).toContain(circle.eventId)
    if (circle.imageId) {
      expect(imageIds, `${circle.id}の画像参照`).toContain(circle.imageId)
      referencedImageIds.add(circle.imageId)
    }
    if (circle.thumbnailImageId) {
      expect(imageIds, `のサムネイル参照`).toContain(circle.thumbnailImageId)
      referencedImageIds.add(circle.thumbnailImageId)
    }
  }
  for (const item of items) {
    expect(circlesById.has(item.circleId), `${item.id}のサークル参照`).toBe(true)
    if (item.imageId) {
      expect(imageIds, `${item.id}の画像参照`).toContain(item.imageId)
      referencedImageIds.add(item.imageId)
    }
  }
  for (const map of maps) {
    expect(eventIds, `${map.id}のイベント参照`).toContain(map.eventId)
    expect(imageIds, `${map.id}の画像参照`).toContain(map.imageId)
    referencedImageIds.add(map.imageId)
  }
  for (const marker of markers) {
    const map = mapsById.get(marker.mapId)
    const circle = circlesById.get(marker.circleId)
    expect(map, `${marker.id}のマップ参照`).toBeDefined()
    expect(circle, `${marker.id}のサークル参照`).toBeDefined()
    expect(map?.eventId, `${marker.id}のイベント整合性`).toBe(circle?.eventId)
  }

  expect([...imageIds].sort()).toEqual([...referencedImageIds].sort())
}

function SavingOperationHarness({
  execute,
}: {
  execute: () => Promise<unknown>
}) {
  const notifier = useAppStatus()
  const [screenState, setScreenState] = useState('変更前')

  return (
    <>
      <p>画面状態: {screenState}</p>
      <button
        type="button"
        onClick={() => {
          void runSavingOperation({
            execute,
            updateScreen: () => setScreenState('変更後'),
            notifier,
          }).catch(() => undefined)
        }}
      >
        保存を実行
      </button>
      <AppStatusRegion />
    </>
  )
}

function renderSavingOperation(execute: () => Promise<unknown>) {
  return render(
    <AppStatusProvider>
      <SavingOperationHarness execute={execute} />
    </AppStatusProvider>,
  )
}

const unusedImageService: ImageService = {
  decode: async () => {
    throw new Error('このテストでは画像デコードを呼び出しません。')
  },
}

beforeEach(() => {
  databaseNumber += 1
  manager = new DatabaseManager(`cross-cutting-integration-${databaseNumber}`)
  repositories = createRepositories(manager)
})

afterEach(async () => {
  await manager.close()
  await deleteDB(manager.name)
})

describe('保存失敗と画像失敗の横断統合', () => {
  it('容量超過を未保存として表示し、削除後の再試行を案内して画面状態を確定しない', async () => {
    const user = userEvent.setup()
    const quotaRepository = new EventRepository({
      open: async () => {
        throw new DOMException('容量超過を注入', 'QuotaExceededError')
      },
    })

    renderSavingOperation(() => quotaRepository.create(event('quota')))
    await user.click(screen.getByRole('button', { name: '保存を実行' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '保存容量が不足しています。不要な画像やイベントを削除してから再試行してください。',
    )
    expect(screen.getByText('画面状態: 変更前')).toBeInTheDocument()
  })

  it('複数ストアの途中失敗を未保存として表示し、追加済み画像をロールバックする', async () => {
    const user = userEvent.setup()
    const graph = await seedCompleteGraph('transaction-failure')
    const rollbackImage = image('rollback-image')
    const duplicateMap: VenueMap = {
      ...graph.map,
      imageId: rollbackImage.id,
      name: '保存してはいけないマップ',
    }

    renderSavingOperation(() =>
      repositories.maps.createWithImage(duplicateMap, rollbackImage),
    )
    await user.click(screen.getByRole('button', { name: '保存を実行' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '保存されていません。時間をおいてもう一度お試しください。',
    )
    expect(screen.getByText('画面状態: 変更前')).toBeInTheDocument()
    await expect(repositories.images.get(rollbackImage.id)).resolves.toBeUndefined()
    await expect(repositories.maps.get(graph.map.id)).resolves.toEqual(graph.map)
    await expectReferentialIntegrity()
  })

  it('画像デコード失敗では更新を開始せず、既存レコードと画像を維持する', async () => {
    const user = userEvent.setup()
    const graph = await seedCompleteGraph('image-failure')
    const controller = new ShoppingController(
      createTestDependencies(repositories, { uuids: ['unused-image-id'] }),
      {
        decode: async () => {
          throw new ImageDecodeError('画像が破損しているため保存できません。')
        },
      },
    )

    renderSavingOperation(() =>
      controller.updateCircle(
        graph.circle.id,
        { memo: '保存してはいけない変更' },
        { image: new File(['broken'], 'broken.png', { type: 'image/png' }) },
      ),
    )
    await user.click(screen.getByRole('button', { name: '保存を実行' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '画像が破損しているため保存できません。',
    )
    expect(screen.getByText('画面状態: 変更前')).toBeInTheDocument()
    await expect(repositories.circles.get(graph.circle.id)).resolves.toEqual(
      graph.circle,
    )
    await expect(
      repositories.images.get(graph.images.circle.id),
    ).resolves.toMatchObject({
      id: graph.images.circle.id,
      mimeType: graph.images.circle.mimeType,
      width: graph.images.circle.width,
      height: graph.images.circle.height,
    })
    await expect(repositories.images.get('unused-image-id')).resolves.toBeUndefined()
    await expectReferentialIntegrity()
  })
})

describe('連鎖削除の横断参照整合性', () => {
  it('各Controllerからイベント・サークル・頒布物・マップを削除しても参照切れと孤立画像を残さない', async () => {
    const eventTarget = await seedCompleteGraph('delete-event')
    const circleTarget = await seedCompleteGraph('delete-circle')
    const itemTarget = await seedCompleteGraph('delete-item')
    const mapTarget = await seedCompleteGraph('delete-map')
    const kept = await seedCompleteGraph('keep')
    const dependencies = createTestDependencies(repositories)
    const eventController = new EventController(dependencies)
    const shoppingController = new ShoppingController(dependencies)
    const mapController = new MapController(dependencies, unusedImageService)

    await eventController.deleteEvent(
      confirmEventDeletion(eventTarget.event.id),
    )
    await shoppingController.deleteCircle(circleTarget.circle.id)
    await shoppingController.deleteItem(itemTarget.item.id)
    await mapController.deleteMap(mapTarget.map.id)

    await expect(repositories.events.get(eventTarget.event.id)).resolves.toBeUndefined()
    await expect(repositories.circles.get(eventTarget.circle.id)).resolves.toBeUndefined()
    await expect(repositories.items.get(eventTarget.item.id)).resolves.toBeUndefined()
    await expect(repositories.maps.get(eventTarget.map.id)).resolves.toBeUndefined()
    await expect(repositories.markers.get(eventTarget.marker.id)).resolves.toBeUndefined()
    for (const targetImage of Object.values(eventTarget.images)) {
      await expect(repositories.images.get(targetImage.id)).resolves.toBeUndefined()
    }

    await expect(repositories.events.get(circleTarget.event.id)).resolves.toEqual(
      circleTarget.event,
    )
    await expect(repositories.circles.get(circleTarget.circle.id)).resolves.toBeUndefined()
    await expect(repositories.items.get(circleTarget.item.id)).resolves.toBeUndefined()
    await expect(repositories.markers.get(circleTarget.marker.id)).resolves.toBeUndefined()
    await expect(repositories.maps.get(circleTarget.map.id)).resolves.toEqual(
      circleTarget.map,
    )
    await expect(
      repositories.images.get(circleTarget.images.map.id),
    ).resolves.toMatchObject({
      id: circleTarget.images.map.id,
      mimeType: circleTarget.images.map.mimeType,
      width: circleTarget.images.map.width,
      height: circleTarget.images.map.height,
    })

    await expect(repositories.circles.get(itemTarget.circle.id)).resolves.toEqual(
      itemTarget.circle,
    )
    await expect(repositories.items.get(itemTarget.item.id)).resolves.toBeUndefined()
    await expect(
      repositories.images.get(itemTarget.images.item.id),
    ).resolves.toBeUndefined()
    await expect(repositories.markers.get(itemTarget.marker.id)).resolves.toEqual(
      itemTarget.marker,
    )

    await expect(repositories.maps.get(mapTarget.map.id)).resolves.toBeUndefined()
    await expect(repositories.markers.get(mapTarget.marker.id)).resolves.toBeUndefined()
    await expect(
      repositories.images.get(mapTarget.images.map.id),
    ).resolves.toBeUndefined()
    await expect(repositories.circles.get(mapTarget.circle.id)).resolves.toEqual(
      mapTarget.circle,
    )
    await expect(repositories.items.get(mapTarget.item.id)).resolves.toEqual(
      mapTarget.item,
    )

    await expect(repositories.events.get(kept.event.id)).resolves.toEqual(kept.event)
    await expect(repositories.circles.get(kept.circle.id)).resolves.toEqual(kept.circle)
    await expect(repositories.items.get(kept.item.id)).resolves.toEqual(kept.item)
    await expect(repositories.maps.get(kept.map.id)).resolves.toEqual(kept.map)
    await expect(repositories.markers.get(kept.marker.id)).resolves.toEqual(kept.marker)
    await expectReferentialIntegrity()
  })
})
