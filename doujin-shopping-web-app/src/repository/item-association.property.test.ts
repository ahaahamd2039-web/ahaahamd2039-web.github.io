// @vitest-environment node

import 'fake-indexeddb/auto'

import * as fc from 'fast-check'
import { deleteDB } from 'idb'
import { describe, expect, it } from 'vitest'

import type { CircleInput, Event, ItemInput } from '../domain'
import { ShoppingController } from '../application/shopping-controller'
import { createTestDependencies } from '../test/dependencies'
import { DatabaseManager } from './database'
import { createRepositories } from './repositories'

const nonBlankStringArbitrary = fc
  .string({ minLength: 1, maxLength: 30 })
  .filter((value) => value.trim().length > 0)

const circleInputArbitrary: fc.Arbitrary<CircleInput> = fc.record({
  name: nonBlankStringArbitrary,
  spaceNumber: fc.string({ maxLength: 12 }),
  priority: fc.constantFrom('high', 'normal', 'low'),
  manualOrder: fc.integer({ min: 0, max: 1_000 }),
  memo: fc.string({ maxLength: 100 }),
  referenceUrl: fc.constantFrom('', 'https://example.com/circle'),
  imageId: fc.constant(null),
  thumbnailImageId: fc.constant(null),
})

const itemInputArbitrary: fc.Arbitrary<ItemInput> = fc.record({
  name: nonBlankStringArbitrary,
  plannedUnitPrice: fc.integer({ min: 0, max: 1_000_000 }),
  desiredQuantity: fc.integer({ min: 1, max: 1_000 }),
  memo: fc.string({ maxLength: 100 }),
})

const associationCaseArbitrary = fc.record({
  circleInputs: fc.array(circleInputArbitrary, { minLength: 2, maxLength: 6 }),
  targetSeed: fc.nat(),
  itemInput: itemInputArbitrary,
})

function event(): Event {
  return {
    id: 'event-1',
    name: 'テストイベント',
    eventDate: '2027-08-15',
    venueName: '',
    memo: '',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
  }
}

let databaseNumber = 0

/**
 * Property 5: 頒布物の所属
 * **Validates: Requirements 2.3**
 */
describe('Property 5: 頒布物の所属', () => {
  it('作成した頒布物は指定サークルだけに属する', async () => {
    await fc.assert(
      fc.asyncProperty(
        associationCaseArbitrary,
        async ({ circleInputs, targetSeed, itemInput }) => {
          databaseNumber += 1
          const manager = new DatabaseManager(
            `item-association-property-${databaseNumber}`,
          )
          const repositories = createRepositories(manager)
          const circleIds = circleInputs.map((_, index) => `circle-${index}`)
          const controller = new ShoppingController(
            createTestDependencies(repositories, {
              uuids: [...circleIds, 'created-item'],
            }),
          )

          try {
            await repositories.events.create(event())
            const circles = await Promise.all(
              circleInputs.map((input) =>
                controller.createCircle('event-1', input),
              ),
            )
            const targetCircle = circles[targetSeed % circles.length]

            const createdItem = await controller.createItem(
              targetCircle.id,
              itemInput,
            )

            expect(createdItem.circleId).toBe(targetCircle.id)
            await expect(
              repositories.items.listByCircle(targetCircle.id),
            ).resolves.toEqual([createdItem])

            for (const circle of circles) {
              if (circle.id === targetCircle.id) continue
              const otherCircleItems = await repositories.items.listByCircle(
                circle.id,
              )
              expect(
                otherCircleItems.some((item) => item.id === createdItem.id),
              ).toBe(false)
            }
          } finally {
            await manager.close()
            await deleteDB(manager.name)
          }
        },
      ),
      { numRuns: 100 },
    )
  }, 30_000)
})
