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
import { DatabaseManager, type ShoppingDatabase } from './database'
import { createRepositories } from './repositories'

type EventGraphSpec = {
  circles: Array<{
    hasImage: boolean
    hasThumbnail: boolean
    itemImages: boolean[]
  }>
  mapCount: number
}

type ReferenceModel = {
  events: Event[]
  circles: Circle[]
  items: Item[]
  maps: VenueMap[]
  markers: Marker[]
  images: Image[]
}

type GeneratedCase = {
  model: ReferenceModel
  targetEventId: string
}

const graphSpecArbitrary = fc.record({
  circles: fc.array(
    fc.record({
      hasImage: fc.boolean(),
      hasThumbnail: fc.boolean(),
      itemImages: fc.array(fc.boolean(), { minLength: 1, maxLength: 3 }),
    }),
    { minLength: 1, maxLength: 3 },
  ),
  mapCount: fc.integer({ min: 1, max: 3 }),
})

const deletionCaseArbitrary: fc.Arbitrary<GeneratedCase> = fc
  .array(graphSpecArbitrary, { minLength: 2, maxLength: 4 })
  .chain((eventSpecs) =>
    fc.integer({ min: 0, max: eventSpecs.length - 1 }).map((targetIndex) => ({
      model: buildReferenceModel(eventSpecs),
      targetEventId: `event-${targetIndex}`,
    })),
  )

function createImage(id: string): Image {
  return {
    id,
    data: new Blob([`画像:${id}`], { type: 'image/png' }),
    mimeType: 'image/png',
    width: 100 + id.length,
    height: 80 + id.length,
  }
}

function buildReferenceModel(eventSpecs: readonly EventGraphSpec[]): ReferenceModel {
  const model: ReferenceModel = {
    events: [],
    circles: [],
    items: [],
    maps: [],
    markers: [],
    images: [],
  }

  eventSpecs.forEach((eventSpec, eventIndex) => {
    const eventId = `event-${eventIndex}`
    model.events.push({
      id: eventId,
      name: `イベント${eventIndex}`,
      eventDate: `2027-01-${String(eventIndex + 1).padStart(2, '0')}`,
      venueName: `会場${eventIndex}`,
      memo: `メモ${eventIndex}`,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    })

    const mapIds = Array.from({ length: eventSpec.mapCount }, (_, mapIndex) => {
      const mapId = `map-${eventIndex}-${mapIndex}`
      const imageId = `image-${mapId}`
      model.maps.push({
        id: mapId,
        eventId,
        name: `マップ${eventIndex}-${mapIndex}`,
        imageId,
        order: mapIndex,
      })
      model.images.push(createImage(imageId))
      return mapId
    })

    eventSpec.circles.forEach((circleSpec, circleIndex) => {
      const circleId = `circle-${eventIndex}-${circleIndex}`
      const circleImageId = circleSpec.hasImage
        ? `image-${circleId}`
        : null
      const circleThumbnailId = circleSpec.hasThumbnail
        ? `thumbnail-${circleId}`
        : null
      model.circles.push({
        id: circleId,
        eventId,
        name: `サークル${eventIndex}-${circleIndex}`,
        spaceNumber: `A-${String(circleIndex + 1).padStart(2, '0')}`,
        priority: circleIndex % 2 === 0 ? 'high' : 'normal',
        manualOrder: circleIndex,
        memo: `サークルメモ${circleIndex}`,
        referenceUrl: `https://example.com/${circleId}`,
        imageId: circleImageId,
        thumbnailImageId: circleThumbnailId,
      })
      if (circleImageId) model.images.push(createImage(circleImageId))
      if (circleThumbnailId) model.images.push(createImage(circleThumbnailId))

      circleSpec.itemImages.forEach((hasImage, itemIndex) => {
        const itemId = `item-${eventIndex}-${circleIndex}-${itemIndex}`
        const itemImageId = hasImage ? `image-${itemId}` : null
        model.items.push({
          id: itemId,
          circleId,
          name: `頒布物${eventIndex}-${circleIndex}-${itemIndex}`,
          plannedUnitPrice: 500 + itemIndex * 100,
          desiredQuantity: itemIndex + 1,
          memo: `頒布物メモ${itemIndex}`,
          imageId: itemImageId,
          status: 'unprocessed',
          actualUnitPrice: null,
          purchasedQuantity: null,
        })
        if (itemImageId) model.images.push(createImage(itemImageId))
      })

      model.markers.push({
        id: `marker-${eventIndex}-${circleIndex}`,
        mapId: mapIds[circleIndex % mapIds.length],
        circleId,
        xRatio: (circleIndex + 1) / (eventSpec.circles.length + 1),
        yRatio: (eventIndex + 1) / (eventSpecs.length + 1),
      })
    })
  })

  return model
}

/** 対象イベントから到達できるレコードだけを取り除く参照実装。 */
function deleteEventFromReference(
  model: ReferenceModel,
  targetEventId: string,
): ReferenceModel {
  const circleIds = new Set(
    model.circles
      .filter(({ eventId }) => eventId === targetEventId)
      .map(({ id }) => id),
  )
  const itemIds = new Set(
    model.items
      .filter(({ circleId }) => circleIds.has(circleId))
      .map(({ id }) => id),
  )
  const mapIds = new Set(
    model.maps
      .filter(({ eventId }) => eventId === targetEventId)
      .map(({ id }) => id),
  )
  const imageIds = new Set<string>()

  for (const circle of model.circles) {
    if (circleIds.has(circle.id) && circle.imageId) imageIds.add(circle.imageId)
    if (circleIds.has(circle.id) && circle.thumbnailImageId) {
      imageIds.add(circle.thumbnailImageId)
    }
  }
  for (const item of model.items) {
    if (itemIds.has(item.id) && item.imageId) imageIds.add(item.imageId)
  }
  for (const map of model.maps) {
    if (mapIds.has(map.id)) imageIds.add(map.imageId)
  }

  return {
    events: model.events.filter(({ id }) => id !== targetEventId),
    circles: model.circles.filter(({ id }) => !circleIds.has(id)),
    items: model.items.filter(({ id }) => !itemIds.has(id)),
    maps: model.maps.filter(({ id }) => !mapIds.has(id)),
    markers: model.markers.filter(
      ({ circleId, mapId }) => !circleIds.has(circleId) && !mapIds.has(mapId),
    ),
    images: model.images.filter(({ id }) => !imageIds.has(id)),
  }
}

async function seedDatabase(
  database: ShoppingDatabase,
  model: ReferenceModel,
): Promise<void> {
  const transaction = database.transaction(
    ['events', 'circles', 'items', 'maps', 'markers', 'images'],
    'readwrite',
  )

  for (const record of model.events) {
    await transaction.objectStore('events').add(record)
  }
  for (const record of model.circles) {
    await transaction.objectStore('circles').add(record)
  }
  for (const record of model.items) {
    await transaction.objectStore('items').add(record)
  }
  for (const record of model.maps) {
    await transaction.objectStore('maps').add(record)
  }
  for (const record of model.markers) {
    await transaction.objectStore('markers').add(record)
  }
  for (const record of model.images) {
    await transaction.objectStore('images').add(record)
  }
  await transaction.done
}

function byId<T extends { id: string }>(records: T[]): T[] {
  return [...records].sort((left, right) => left.id.localeCompare(right.id))
}

async function comparableImages(images: Image[]) {
  return Promise.all(
    byId(images).map(async ({ data, ...image }) => ({
      ...image,
      bytes: [...new Uint8Array(await data.arrayBuffer())],
    })),
  )
}

async function expectDatabaseToEqual(
  database: ShoppingDatabase,
  expected: ReferenceModel,
): Promise<void> {
  expect(byId(await database.getAll('events'))).toEqual(byId(expected.events))
  expect(byId(await database.getAll('circles'))).toEqual(byId(expected.circles))
  expect(byId(await database.getAll('items'))).toEqual(byId(expected.items))
  expect(byId(await database.getAll('maps'))).toEqual(byId(expected.maps))
  expect(byId(await database.getAll('markers'))).toEqual(byId(expected.markers))
  expect(await comparableImages(await database.getAll('images'))).toEqual(
    await comparableImages(expected.images),
  )
}

let databaseNumber = 0

/**
 * Property 3: イベント削除の参照整合性
 * **Validates: Requirements 1.4**
 */
describe('Property 3: イベント削除の参照整合性', () => {
  it(
    '対象イベントの全配下データだけを削除し、他イベントを深く同値に保つ',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          deletionCaseArbitrary,
          async ({ model, targetEventId }) => {
            databaseNumber += 1
            const manager = new DatabaseManager(
              `event-delete-property-${databaseNumber}`,
            )

            try {
              const database = await manager.open()
              await seedDatabase(database, model)
              const expected = deleteEventFromReference(model, targetEventId)

              await createRepositories(manager).events.delete(targetEventId)

              await expectDatabaseToEqual(database, expected)
            } finally {
              await manager.close()
              await deleteDB(manager.name)
            }
          },
        ),
        { numRuns: 100 },
      )
    },
    30_000,
  )
})
