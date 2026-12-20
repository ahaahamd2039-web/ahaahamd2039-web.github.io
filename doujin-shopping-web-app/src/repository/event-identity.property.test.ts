// @vitest-environment node

import 'fake-indexeddb/auto'

import * as fc from 'fast-check'
import { deleteDB } from 'idb'
import { describe, expect, it } from 'vitest'

import { EventController } from '../application/event-controller'
import type { EventInput } from '../domain'
import { createTestDependencies } from '../test/dependencies'
import { DatabaseManager } from './database'
import { createRepositories } from './repositories'

const FIRST_EVENT_DAY = Date.UTC(2020, 0, 1)
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000
let databaseNumber = 0

const eventInputArbitrary: fc.Arbitrary<EventInput> = fc.record({
  name: fc
    .string({ minLength: 1, maxLength: 40 })
    .filter((name) => name.trim().length > 0),
  eventDate: fc.integer({ min: 0, max: 36525 }).map((dayOffset) =>
    new Date(FIRST_EVENT_DAY + dayOffset * DAY_IN_MILLISECONDS)
      .toISOString()
      .slice(0, 10),
  ),
  venueName: fc.string({ maxLength: 40 }),
  memo: fc.string({ maxLength: 100 }),
})

function createUuid(index: number): string {
  return `00000000-0000-4000-8000-${index.toString().padStart(12, '0')}`
}

/**
 * Property 1: イベント識別子の一意性
 * **Validates: Requirements 1.1**
 */
describe('Property 1: イベント識別子の一意性', () => {
  it('任意件数のイベント作成後も識別子が一意で、作成回数と保存件数が一致する', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(eventInputArbitrary, { maxLength: 30 }),
        async (eventInputs) => {
          databaseNumber += 1
          const manager = new DatabaseManager(
            `event-identity-property-${databaseNumber}`,
          )
          const repositories = createRepositories(manager)
          const uuids = eventInputs.map((_, index) => createUuid(index))
          const controller = new EventController(
            createTestDependencies(repositories, { uuids }),
          )

          try {
            const createdEvents = []
            for (const input of eventInputs) {
              createdEvents.push(await controller.createEvent(input))
            }

            const storedEvents = await repositories.events.list()
            const createdIds = createdEvents.map(({ id }) => id)
            const storedIds = storedEvents.map(({ id }) => id)

            expect(new Set(createdIds).size).toBe(eventInputs.length)
            expect(storedEvents).toHaveLength(eventInputs.length)
            expect(new Set(storedIds).size).toBe(eventInputs.length)
            expect(storedIds.toSorted()).toEqual(createdIds.toSorted())
          } finally {
            await manager.close()
            await deleteDB(manager.name)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
