// @vitest-environment node

import 'fake-indexeddb/auto'

import * as fc from 'fast-check'
import { deleteDB } from 'idb'
import { describe, expect, it } from 'vitest'

import type {
  Circle,
  Event,
  Image,
  Item,
  Marker,
  VenueMap,
} from '../domain'
import { DatabaseManager } from './database'
import { createRepositories, type Repositories } from './repositories'

type ShoppingState = {
  events: Event[]
  circles: Circle[]
  items: Item[]
  maps: VenueMap[]
  markers: Marker[]
  images: Image[]
}

type DeletionScenario = {
  state: ShoppingState
  targetCircleId: string
  targetItemId: string
}

const deletionScenarioArbitrary = fc
  .record({
    itemCounts: fc.array(fc.integer({ min: 2, max: 4 }), {
      minLength: 2,
      maxLength: 5,
    }),
    targetCircleIndex: fc.nat(),
    targetItemIndex: fc.nat(),
    dataSeed: fc.integer({ min: 0, max: 1_000_000 }),
  })
  .map(({ itemCounts, targetCircleIndex, targetItemIndex, dataSeed }) => {
    const state = createShoppingState(itemCounts, dataSeed)
    const circleIndex = targetCircleIndex % state.circles.length
    const targetCircle = state.circles[circleIndex]
    const targetItems = state.items.filter(
      (item) => item.circleId === targetCircle.id,
    )

    return {
      state,
      targetCircleId: targetCircle.id,
      targetItemId: targetItems[targetItemIndex % targetItems.length].id,
    }
  })

function createImage(id: string, seed: number): Image {
  return {
    id,
    data: new Blob([`${id}:${seed}`], { type: 'image/png' }),
    mimeType: 'image/png',
    width: 100 + (seed % 101),
    height: 80 + (seed % 83),
  }
}

function createShoppingState(
  itemCounts: readonly number[],
  dataSeed: number,
): ShoppingState {
  const timestamp = '2027-01-01T00:00:00.000Z'
  const events: Event[] = [0, 1].map((index) => ({
    id: `event-${index}`,
    name: `イベント${dataSeed + index}`,
    eventDate: `2027-01-${String(index + 1).padStart(2, '0')}`,
    venueName: `会場${dataSeed % 17}`,
    memo: `イベントメモ${dataSeed}`,
    createdAt: timestamp,
    updatedAt: timestamp,
  }))
  const mapImages = events.map((_, index) =>
    createImage(`map-image-${index}`, dataSeed + index),
  )
  const maps: VenueMap[] = events.map((event, index) => ({
    id: `map-${index}`,
    eventId: event.id,
    name: `マップ${dataSeed + index}`,
    imageId: mapImages[index].id,
    order: index,
  }))
  const circles: Circle[] = []
  const items: Item[] = []
  const markers: Marker[] = []
  const images: Image[] = [...mapImages]

  itemCounts.forEach((itemCount, circleIndex) => {
    const suffix = String(circleIndex).padStart(2, '0')
    const eventIndex = circleIndex % events.length
    const circleImage = createImage(
      `circle-image-${suffix}`,
      dataSeed + circleIndex + 10,
    )
    const circleThumbnail = createImage(
      `circle-thumbnail-${suffix}`,
      dataSeed + circleIndex + 50,
    )
    const circle: Circle = {
      id: `circle-${suffix}`,
      eventId: events[eventIndex].id,
      name: `サークル${dataSeed + circleIndex}`,
      spaceNumber: `${String.fromCharCode(65 + eventIndex)}-${suffix}`,
      priority: circleIndex % 2 === 0 ? 'high' : 'normal',
      manualOrder: circleIndex,
      memo: `サークルメモ${dataSeed + circleIndex}`,
      referenceUrl: `https://example.com/${dataSeed}/${circleIndex}`,
      imageId: circleImage.id,
      thumbnailImageId: circleThumbnail.id,
    }
    circles.push(circle)
    images.push(circleImage, circleThumbnail)
    markers.push({
      id: `marker-${suffix}`,
      mapId: maps[eventIndex].id,
      circleId: circle.id,
      xRatio: ((dataSeed + circleIndex) % 101) / 100,
      yRatio: ((dataSeed + circleIndex * 3) % 101) / 100,
    })

    for (let itemIndex = 0; itemIndex < itemCount; itemIndex += 1) {
      const itemId = `item-${suffix}-${String(itemIndex).padStart(2, '0')}`
      const itemImage = createImage(
        `${itemId}-image`,
        dataSeed + circleIndex * 10 + itemIndex + 100,
      )
      items.push({
        id: itemId,
        circleId: circle.id,
        name: `頒布物${dataSeed + circleIndex + itemIndex}`,
        plannedUnitPrice: (dataSeed + itemIndex) % 10_001,
        desiredQuantity: (itemIndex % 5) + 1,
        memo: `頒布物メモ${dataSeed + itemIndex}`,
        imageId: itemImage.id,
        status: 'unprocessed',
        actualUnitPrice: null,
        purchasedQuantity: null,
      })
      images.push(itemImage)
    }
  })

  return { events, circles, items, maps, markers, images }
}

function modelAfterCircleDeletion(
  state: ShoppingState,
  targetCircleId: string,
): ShoppingState {
  const targetCircle = state.circles.find(
    (circle) => circle.id === targetCircleId,
  )
  if (!targetCircle) throw new Error('参照モデルの削除対象サークルがありません')

  const targetItems = state.items.filter(
    (item) => item.circleId === targetCircleId,
  )
  const deletedImageIds = new Set(
    [
      targetCircle.imageId,
      targetCircle.thumbnailImageId,
      ...targetItems.map((item) => item.imageId),
    ].filter(
      (id): id is string => id !== null,
    ),
  )

  return {
    events: state.events,
    circles: state.circles.filter((circle) => circle.id !== targetCircleId),
    items: state.items.filter((item) => item.circleId !== targetCircleId),
    maps: state.maps,
    markers: state.markers.filter(
      (marker) => marker.circleId !== targetCircleId,
    ),
    images: state.images.filter((image) => !deletedImageIds.has(image.id)),
  }
}

function modelAfterItemDeletion(
  state: ShoppingState,
  targetItemId: string,
): ShoppingState {
  const targetItem = state.items.find((item) => item.id === targetItemId)
  if (!targetItem) throw new Error('参照モデルの削除対象頒布物がありません')

  return {
    events: state.events,
    circles: state.circles,
    items: state.items.filter((item) => item.id !== targetItemId),
    maps: state.maps,
    markers: state.markers,
    images: state.images.filter((image) => image.id !== targetItem.imageId),
  }
}

async function seedDatabase(
  manager: DatabaseManager,
  state: ShoppingState,
): Promise<void> {
  const database = await manager.open()
  const transaction = database.transaction(
    ['events', 'circles', 'items', 'maps', 'markers', 'images'],
    'readwrite',
  )

  for (const record of state.events) {
    await transaction.objectStore('events').put(record)
  }
  for (const record of state.circles) {
    await transaction.objectStore('circles').put(record)
  }
  for (const record of state.items) {
    await transaction.objectStore('items').put(record)
  }
  for (const record of state.maps) {
    await transaction.objectStore('maps').put(record)
  }
  for (const record of state.markers) {
    await transaction.objectStore('markers').put(record)
  }
  for (const record of state.images) {
    await transaction.objectStore('images').put(record)
  }
  await transaction.done
}

function sortById<T extends { id: string }>(records: readonly T[]): T[] {
  return [...records].sort((left, right) => left.id.localeCompare(right.id))
}

async function comparableState(state: ShoppingState) {
  return {
    events: sortById(state.events),
    circles: sortById(state.circles),
    items: sortById(state.items),
    maps: sortById(state.maps),
    markers: sortById(state.markers),
    images: await Promise.all(
      sortById(state.images).map(async ({ data, ...image }) => ({
        ...image,
        bytes: Array.from(new Uint8Array(await data.arrayBuffer())),
      })),
    ),
  }
}

async function readState(repositories: Repositories): Promise<ShoppingState> {
  const [events, circles, items, maps, markers, images] = await Promise.all([
    repositories.events.list(),
    repositories.circles.list(),
    repositories.items.list(),
    repositories.maps.list(),
    repositories.markers.list(),
    repositories.images.list(),
  ])
  return { events, circles, items, maps, markers, images }
}

let databaseNumber = 0

async function verifyDeletion(
  scenario: DeletionScenario,
  operation: (repositories: Repositories) => Promise<void>,
  expected: ShoppingState,
): Promise<void> {
  databaseNumber += 1
  const manager = new DatabaseManager(`shopping-delete-property-${databaseNumber}`)
  const repositories = createRepositories(manager)

  try {
    await seedDatabase(manager, scenario.state)
    await operation(repositories)
    expect(await comparableState(await readState(repositories))).toEqual(
      await comparableState(expected),
    )
  } finally {
    await manager.close()
    await deleteDB(manager.name)
  }
}

/**
 * Property 6: 買い物リスト削除の参照整合性
 * **Validates: Requirements 2.5**
 */
describe('Property 6: 買い物リスト削除の参照整合性', () => {
  it('サークル削除後は配下の頒布物・画像・マーカーだけが消え、非対象データは参照モデルと一致する', async () => {
    await fc.assert(
      fc.asyncProperty(deletionScenarioArbitrary, async (scenario) => {
        await verifyDeletion(
          scenario,
          (repositories) =>
            repositories.circles.delete(scenario.targetCircleId),
          modelAfterCircleDeletion(scenario.state, scenario.targetCircleId),
        )
      }),
      { numRuns: 100 },
    )
  })

  it('頒布物削除後は対象頒布物と画像だけが消え、同一サークルを含む非対象データは参照モデルと一致する', async () => {
    await fc.assert(
      fc.asyncProperty(deletionScenarioArbitrary, async (scenario) => {
        await verifyDeletion(
          scenario,
          (repositories) => repositories.items.delete(scenario.targetItemId),
          modelAfterItemDeletion(scenario.state, scenario.targetItemId),
        )
      }),
      { numRuns: 100 },
    )
  })
})
