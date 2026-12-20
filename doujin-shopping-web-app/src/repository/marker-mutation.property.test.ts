// @vitest-environment node

import 'fake-indexeddb/auto'

import * as fc from 'fast-check'
import { deleteDB } from 'idb'
import { describe, expect, it } from 'vitest'

import { MapController } from '../application/map-controller'
import type { ImageService } from '../application/image-service'
import type {
  Circle,
  Event,
  Marker,
  NormalizedPoint,
  VenueMap,
} from '../domain'
import { createTestDependencies } from '../test/dependencies'
import { DatabaseManager } from './database'
import { createRepositories, type Repositories } from './repositories'

const normalizedPointArbitrary: fc.Arbitrary<NormalizedPoint> = fc.record({
  xRatio: fc.double({ min: 0, max: 1, noNaN: true }),
  yRatio: fc.double({ min: 0, max: 1, noNaN: true }),
})

const markerMutationScenarioArbitrary = fc.record({
  seed: fc.integer({ min: 0, max: 1_000_000 }),
  mapCount: fc.integer({ min: 2, max: 4 }),
  initialPositions: fc.array(normalizedPointArbitrary, {
    minLength: 2,
    maxLength: 6,
  }),
  placeExistingCircle: fc.boolean(),
  targetIndex: fc.nat(),
  mapIndex: fc.nat(),
  placedPosition: normalizedPointArbitrary,
  movedPosition: normalizedPointArbitrary,
})

const unusedImageService: ImageService = {
  decode: async () => {
    throw new Error('このテストでは画像デコードを使用しません。')
  },
}

let databaseNumber = 0

function sortById(markers: readonly Marker[]): Marker[] {
  return [...markers].sort((left, right) => left.id.localeCompare(right.id))
}

function createEvent(seed: number): Event {
  return {
    id: `event-${seed}`,
    name: `イベント${seed}`,
    eventDate: '2030-01-01',
    venueName: '会場',
    memo: '',
    createdAt: '2029-01-01T00:00:00.000Z',
    updatedAt: '2029-01-01T00:00:00.000Z',
  }
}

async function seedScenario(
  repositories: Repositories,
  seed: number,
  mapCount: number,
  initialPositions: readonly NormalizedPoint[],
): Promise<{
  circles: Circle[]
  maps: VenueMap[]
  markers: Marker[]
}> {
  const event = createEvent(seed)
  const maps: VenueMap[] = Array.from({ length: mapCount }, (_, index) => ({
    id: `map-${seed}-${index}`,
    eventId: event.id,
    name: `マップ${index}`,
    imageId: `map-image-${seed}-${index}`,
    order: index,
  }))
  const circles: Circle[] = Array.from(
    { length: initialPositions.length + 1 },
    (_, index) => ({
      id: `circle-${seed}-${index}`,
      eventId: event.id,
      name: `サークル${index}`,
      spaceNumber: `A-${index + 1}`,
      priority: 'normal',
      manualOrder: index,
      memo: '',
      referenceUrl: '',
      thumbnailImageId: null,
      imageId: null,
    }),
  )
  const markers: Marker[] = initialPositions.map((position, index) => ({
    id: `marker-${seed}-${index}`,
    mapId: maps[index % maps.length].id,
    circleId: circles[index].id,
    ...position,
  }))

  await repositories.events.create(event)
  for (const map of maps) await repositories.maps.create(map)
  for (const circle of circles) await repositories.circles.create(circle)
  for (const marker of markers) await repositories.markers.create(marker)

  return { circles, maps, markers }
}

function replaceMarker(
  markers: readonly Marker[],
  targetId: string,
  replacement: Marker,
): Marker[] {
  return markers.map((marker) =>
    marker.id === targetId ? replacement : marker,
  )
}

/**
 * Property 9: マーカー配置と移動の局所性
 * **Validates: Requirements 3.3, 3.4**
 */
describe('Property 9: マーカー配置と移動の局所性', () => {
  it('配置先と座標を保存し、移動時も対象以外のマーカーを変更しない', async () => {
    await fc.assert(
      fc.asyncProperty(markerMutationScenarioArbitrary, async (scenario) => {
        databaseNumber += 1
        const manager = new DatabaseManager(
          `marker-mutation-property-${databaseNumber}`,
        )
        const repositories = createRepositories(manager)

        try {
          const seeded = await seedScenario(
            repositories,
            scenario.seed,
            scenario.mapCount,
            scenario.initialPositions,
          )
          const targetMap = seeded.maps[scenario.mapIndex % seeded.maps.length]
          const existingTargetIndex =
            scenario.targetIndex % seeded.markers.length
          const targetCircle = scenario.placeExistingCircle
            ? seeded.circles[existingTargetIndex]
            : seeded.circles.at(-1) as Circle
          const generatedMarkerId = `placed-marker-${scenario.seed}`
          const controller = new MapController(
            createTestDependencies(repositories, {
              uuids: [generatedMarkerId],
            }),
            unusedImageService,
          )

          const beforePlacement = sortById(await repositories.markers.list())
          const placed = await controller.placeMarker(
            targetMap.id,
            targetCircle.id,
            scenario.placedPosition,
          )
          const expectedPlaced: Marker = scenario.placeExistingCircle
            ? {
                ...seeded.markers[existingTargetIndex],
                mapId: targetMap.id,
                ...scenario.placedPosition,
              }
            : {
                id: generatedMarkerId,
                mapId: targetMap.id,
                circleId: targetCircle.id,
                ...scenario.placedPosition,
              }
          const expectedAfterPlacement = scenario.placeExistingCircle
            ? replaceMarker(beforePlacement, expectedPlaced.id, expectedPlaced)
            : [...beforePlacement, expectedPlaced]

          expect(placed).toEqual(expectedPlaced)
          expect(placed).toMatchObject({
            mapId: targetMap.id,
            circleId: targetCircle.id,
            ...scenario.placedPosition,
          })
          expect(sortById(await repositories.markers.list())).toEqual(
            sortById(expectedAfterPlacement),
          )

          const beforeMovement = sortById(await repositories.markers.list())
          const expectedMoved: Marker = {
            ...expectedPlaced,
            ...scenario.movedPosition,
          }
          const moved = await controller.moveMarker(
            placed.id,
            scenario.movedPosition,
          )

          expect(moved).toEqual(expectedMoved)
          expect(sortById(await repositories.markers.list())).toEqual(
            sortById(replaceMarker(beforeMovement, placed.id, expectedMoved)),
          )
        } finally {
          await manager.close()
          await deleteDB(manager.name)
        }
      }),
      { numRuns: 100 },
    )
  })
})
