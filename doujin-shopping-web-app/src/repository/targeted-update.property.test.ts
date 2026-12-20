// @vitest-environment node

import 'fake-indexeddb/auto'

import * as fc from 'fast-check'
import { deleteDB } from 'idb'
import { describe, expect, it } from 'vitest'

import {
  PRIORITIES,
  type Circle,
  type CirclePatch,
  type Event,
  type EventPatch,
  type Item,
  type ItemPatch,
} from '../domain'
import { DatabaseManager } from './database'
import { createRepositories, type Repositories } from './repositories'

const textArbitrary = fc
  .string({ maxLength: 20 })
  .map((value) => `更新-${value}`)

const eventPatchArbitrary: fc.Arbitrary<EventPatch> = fc.oneof(
  textArbitrary.map((name) => ({ name })),
  fc
    .integer({ min: 0, max: 364 })
    .map((day) => ({ eventDate: `2040-${String(Math.floor(day / 31) + 1).padStart(2, '0')}-${String((day % 28) + 1).padStart(2, '0')}` })),
  textArbitrary.map((venueName) => ({ venueName })),
  textArbitrary.map((memo) => ({ memo })),
)

const circlePatchArbitrary: fc.Arbitrary<CirclePatch> = fc.oneof(
  textArbitrary.map((name) => ({ name })),
  fc.integer({ min: 1, max: 999 }).map((number) => ({ spaceNumber: `Z-${number}` })),
  fc.constantFrom(...PRIORITIES).map((priority) => ({ priority })),
  fc.integer({ min: 0, max: 10_000 }).map((manualOrder) => ({ manualOrder })),
  textArbitrary.map((memo) => ({ memo })),
  fc.integer({ min: 0, max: 10_000 }).map((number) => ({ referenceUrl: `https://example.com/circles/${number}` })),
)

const itemPatchArbitrary: fc.Arbitrary<ItemPatch> = fc.oneof(
  textArbitrary.map((name) => ({ name })),
  fc.integer({ min: 0, max: 1_000_000 }).map((plannedUnitPrice) => ({ plannedUnitPrice })),
  fc.integer({ min: 1, max: 100 }).map((desiredQuantity) => ({ desiredQuantity })),
  textArbitrary.map((memo) => ({ memo })),
)

const scenarioArbitrary = fc.record({
  // 各イベントに1～3サークル、各サークルに1～3頒布物を持たせる。
  topology: fc.array(
    fc.array(fc.integer({ min: 1, max: 3 }), { minLength: 1, maxLength: 3 }),
    { minLength: 2, maxLength: 4 },
  ),
  seed: fc.integer({ min: 0, max: 1_000_000 }),
  eventTarget: fc.nat(),
  circleTarget: fc.nat(),
  itemTarget: fc.nat(),
  eventPatch: eventPatchArbitrary,
  circlePatch: circlePatchArbitrary,
  itemPatch: itemPatchArbitrary,
})

type Snapshot = {
  events: Event[]
  circles: Circle[]
  items: Item[]
}

let databaseNumber = 0

function sortById<T extends { id: string }>(records: readonly T[]): T[] {
  return [...records].sort((left, right) => left.id.localeCompare(right.id))
}

async function takeSnapshot(repositories: Repositories): Promise<Snapshot> {
  return {
    events: sortById(await repositories.events.list()),
    circles: sortById(await repositories.circles.list()),
    items: sortById(await repositories.items.list()),
  }
}

function replaceRecord<T extends { id: string }>(
  records: readonly T[],
  id: string,
  patch: Partial<T>,
): T[] {
  return records.map((record) =>
    record.id === id ? { ...record, ...patch } : record,
  )
}

async function saveScenario(
  repositories: Repositories,
  topology: readonly (readonly number[])[],
  seed: number,
): Promise<{ events: Event[]; circles: Circle[]; items: Item[] }> {
  const events: Event[] = []
  const circles: Circle[] = []
  const items: Item[] = []

  for (const [eventIndex, itemCounts] of topology.entries()) {
    const eventId = `event-${seed}-${eventIndex}`
    const event: Event = {
      id: eventId,
      name: `イベント${seed}-${eventIndex}`,
      eventDate: `2030-${String((eventIndex % 12) + 1).padStart(2, '0')}-01`,
      venueName: `会場${eventIndex}`,
      memo: `イベントメモ${eventIndex}`,
      createdAt: '2029-01-01T00:00:00.000Z',
      updatedAt: '2029-01-01T00:00:00.000Z',
    }
    events.push(event)
    await repositories.events.create(event)

    for (const [circleIndex, itemCount] of itemCounts.entries()) {
      const circleId = `circle-${seed}-${eventIndex}-${circleIndex}`
      const circle: Circle = {
        id: circleId,
        eventId,
        name: `サークル${eventIndex}-${circleIndex}`,
        spaceNumber: `A-${circleIndex + 1}`,
        priority: PRIORITIES[circleIndex % PRIORITIES.length],
        manualOrder: circleIndex,
        memo: `サークルメモ${circleIndex}`,
        referenceUrl: `https://example.com/${eventIndex}/${circleIndex}`,
        thumbnailImageId: null,
        imageId: null,
      }
      circles.push(circle)
      await repositories.circles.create(circle)

      for (let itemIndex = 0; itemIndex < itemCount; itemIndex += 1) {
        const item: Item = {
          id: `item-${seed}-${eventIndex}-${circleIndex}-${itemIndex}`,
          circleId,
          name: `頒布物${eventIndex}-${circleIndex}-${itemIndex}`,
          plannedUnitPrice: (itemIndex + 1) * 100,
          desiredQuantity: itemIndex + 1,
          memo: `頒布物メモ${itemIndex}`,
          imageId: null,
          status: 'unprocessed',
          actualUnitPrice: null,
          purchasedQuantity: null,
        }
        items.push(item)
        await repositories.items.create(item)
      }
    }
  }

  return { events, circles, items }
}

/**
 * Property 2: 対象更新の分離
 * **Validates: Requirements 1.2, 2.4, 5.5**
 */
describe('Property 2: 対象更新の分離', () => {
  it('イベント、サークル、頒布物の対象だけを更新し、他の全データを維持する', async () => {
    await fc.assert(
      fc.asyncProperty(scenarioArbitrary, async (scenario) => {
        databaseNumber += 1
        const manager = new DatabaseManager(`targeted-update-property-${databaseNumber}`)
        const repositories = createRepositories(manager)

        try {
          const saved = await saveScenario(
            repositories,
            scenario.topology,
            scenario.seed,
          )
          const eventId = saved.events[scenario.eventTarget % saved.events.length].id
          const circleId = saved.circles[scenario.circleTarget % saved.circles.length].id
          const itemId = saved.items[scenario.itemTarget % saved.items.length].id

          const beforeEventUpdate = await takeSnapshot(repositories)
          const updatedEvent = await repositories.events.update(
            eventId,
            scenario.eventPatch,
          )
          const expectedAfterEventUpdate: Snapshot = {
            ...beforeEventUpdate,
            events: replaceRecord<Event>(
              beforeEventUpdate.events,
              eventId,
              scenario.eventPatch,
            ),
          }
          expect(updatedEvent).toEqual(
            expectedAfterEventUpdate.events.find(({ id }) => id === eventId),
          )
          expect(await takeSnapshot(repositories)).toEqual(expectedAfterEventUpdate)

          const beforeCircleUpdate = await takeSnapshot(repositories)
          const updatedCircle = await repositories.circles.update(
            circleId,
            scenario.circlePatch,
          )
          const expectedAfterCircleUpdate: Snapshot = {
            ...beforeCircleUpdate,
            circles: replaceRecord<Circle>(
              beforeCircleUpdate.circles,
              circleId,
              scenario.circlePatch,
            ),
          }
          expect(updatedCircle).toEqual(
            expectedAfterCircleUpdate.circles.find(({ id }) => id === circleId),
          )
          expect(await takeSnapshot(repositories)).toEqual(expectedAfterCircleUpdate)

          const beforeItemUpdate = await takeSnapshot(repositories)
          const updatedItem = await repositories.items.update(
            itemId,
            scenario.itemPatch,
          )
          const expectedAfterItemUpdate: Snapshot = {
            ...beforeItemUpdate,
            items: replaceRecord<Item>(
              beforeItemUpdate.items,
              itemId,
              scenario.itemPatch,
            ),
          }
          expect(updatedItem).toEqual(
            expectedAfterItemUpdate.items.find(({ id }) => id === itemId),
          )
          expect(await takeSnapshot(repositories)).toEqual(expectedAfterItemUpdate)
        } finally {
          await manager.close()
          await deleteDB(manager.name)
        }
      }),
      { numRuns: 100 },
    )
  })
})
