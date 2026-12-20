// @vitest-environment node

import 'fake-indexeddb/auto'

import * as fc from 'fast-check'
import { deleteDB } from 'idb'
import { describe, expect, it } from 'vitest'

import type { Circle, Event, Image, Marker, VenueMap } from '../domain'
import { DatabaseManager, type ShoppingDatabase } from './database'
import { createRepositories } from './repositories'

type MapDeletionState = {
  events: Event[]
  circles: Circle[]
  maps: VenueMap[]
  markers: Marker[]
  images: Image[]
}

type MapDeletionCase = {
  state: MapDeletionState
  targetMapId: string
}

const mapDeletionCaseArbitrary: fc.Arbitrary<MapDeletionCase> = fc
  .record({
    markerCounts: fc.array(fc.integer({ min: 1, max: 4 }), {
      minLength: 2,
      maxLength: 5,
    }),
    targetIndex: fc.nat(),
    dataSeed: fc.integer({ min: 0, max: 1_000_000 }),
  })
  .map(({ markerCounts, targetIndex, dataSeed }) => {
    const state = createState(markerCounts, dataSeed)
    return {
      state,
      targetMapId: state.maps[targetIndex % state.maps.length].id,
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

function createState(
  markerCounts: readonly number[],
  dataSeed: number,
): MapDeletionState {
  const timestamp = '2027-01-01T00:00:00.000Z'
  const events: Event[] = [0, 1].map((index) => ({
    id: `event-${index}`,
    name: `イベント${dataSeed + index}`,
    eventDate: `2027-01-${String(index + 1).padStart(2, '0')}`,
    venueName: `会場${dataSeed + index}`,
    memo: `イベントメモ${dataSeed + index}`,
    createdAt: timestamp,
    updatedAt: timestamp,
  }))
  const circles: Circle[] = []
  const maps: VenueMap[] = []
  const markers: Marker[] = []
  const images: Image[] = [createImage('unrelated-image', dataSeed)]

  markerCounts.forEach((markerCount, mapIndex) => {
    const event = events[mapIndex % events.length]
    const mapId = `map-${mapIndex}`
    const imageId = `map-image-${mapIndex}`
    maps.push({
      id: mapId,
      eventId: event.id,
      name: `マップ${dataSeed + mapIndex}`,
      imageId,
      order: mapIndex,
    })
    images.push(createImage(imageId, dataSeed + mapIndex + 1))

    for (let markerIndex = 0; markerIndex < markerCount; markerIndex += 1) {
      const suffix = `${mapIndex}-${markerIndex}`
      const circleId = `circle-${suffix}`
      circles.push({
        id: circleId,
        eventId: event.id,
        name: `サークル${dataSeed}-${suffix}`,
        spaceNumber: `${String.fromCharCode(65 + (mapIndex % 26))}-${markerIndex + 1}`,
        priority: markerIndex % 2 === 0 ? 'high' : 'normal',
        manualOrder: markerIndex,
        memo: `サークルメモ${suffix}`,
        referenceUrl: '',
        thumbnailImageId: null,
        imageId: null,
      })
      markers.push({
        id: `marker-${suffix}`,
        mapId,
        circleId,
        xRatio: ((dataSeed + mapIndex + markerIndex) % 101) / 100,
        yRatio: ((dataSeed + mapIndex * 3 + markerIndex * 7) % 101) / 100,
      })
    }
  })

  return { events, circles, maps, markers, images }
}

/** 対象マップから到達できる画像とマーカーだけを取り除く参照実装。 */
function deleteMapFromReference(
  state: MapDeletionState,
  targetMapId: string,
): MapDeletionState {
  const targetMap = state.maps.find((map) => map.id === targetMapId)
  if (!targetMap) throw new Error('参照モデルの削除対象マップがありません')

  return {
    events: state.events,
    circles: state.circles,
    maps: state.maps.filter((map) => map.id !== targetMapId),
    markers: state.markers.filter((marker) => marker.mapId !== targetMapId),
    images: state.images.filter((image) => image.id !== targetMap.imageId),
  }
}

async function seedDatabase(
  database: ShoppingDatabase,
  state: MapDeletionState,
): Promise<void> {
  const transaction = database.transaction(
    ['events', 'circles', 'maps', 'markers', 'images'],
    'readwrite',
  )

  for (const record of state.events) {
    await transaction.objectStore('events').add(record)
  }
  for (const record of state.circles) {
    await transaction.objectStore('circles').add(record)
  }
  for (const record of state.maps) {
    await transaction.objectStore('maps').add(record)
  }
  for (const record of state.markers) {
    await transaction.objectStore('markers').add(record)
  }
  for (const record of state.images) {
    await transaction.objectStore('images').add(record)
  }
  await transaction.done
}

function byId<T extends { id: string }>(records: readonly T[]): T[] {
  return [...records].sort((left, right) => left.id.localeCompare(right.id))
}

async function comparableImages(images: readonly Image[]) {
  return Promise.all(
    byId(images).map(async ({ data, ...image }) => ({
      ...image,
      bytes: Array.from(new Uint8Array(await data.arrayBuffer())),
    })),
  )
}

async function expectDatabaseToEqual(
  database: ShoppingDatabase,
  expected: MapDeletionState,
): Promise<void> {
  expect(byId(await database.getAll('events'))).toEqual(byId(expected.events))
  expect(byId(await database.getAll('circles'))).toEqual(byId(expected.circles))
  expect(byId(await database.getAll('maps'))).toEqual(byId(expected.maps))
  expect(byId(await database.getAll('markers'))).toEqual(byId(expected.markers))
  expect(await comparableImages(await database.getAll('images'))).toEqual(
    await comparableImages(expected.images),
  )
}

let databaseNumber = 0

/**
 * Property 11: 会場マップ削除の参照整合性
 * **Validates: Requirements 3.8**
 */
describe('Property 11: 会場マップ削除の参照整合性', () => {
  it(
    '対象マップ・対象画像・配下マーカーだけを削除し、他のデータを深く同値に保つ',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          mapDeletionCaseArbitrary,
          async ({ state, targetMapId }) => {
            databaseNumber += 1
            const manager = new DatabaseManager(
              `map-delete-property-${databaseNumber}`,
            )

            try {
              const database = await manager.open()
              await seedDatabase(database, state)
              const expected = deleteMapFromReference(state, targetMapId)

              await createRepositories(manager).maps.delete(targetMapId)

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
