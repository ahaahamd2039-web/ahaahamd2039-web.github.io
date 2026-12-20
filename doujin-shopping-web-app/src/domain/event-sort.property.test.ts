import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Event } from './models'
import { sortEvents } from './services'

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000
const FIRST_EVENT_DAY = Date.UTC(2000, 0, 1)
const LAST_EVENT_DAY = Date.UTC(2100, 11, 31)
const EVENT_DAY_COUNT = Math.floor(
  (LAST_EVENT_DAY - FIRST_EVENT_DAY) / DAY_IN_MILLISECONDS,
)

const eventDateArbitrary = fc
  .integer({ min: 0, max: EVENT_DAY_COUNT })
  .map((dayOffset) =>
    new Date(FIRST_EVENT_DAY + dayOffset * DAY_IN_MILLISECONDS)
      .toISOString()
      .slice(0, 10),
  )

function createEvents(eventDates: readonly string[]): Event[] {
  return eventDates.map((eventDate, index) => ({
    id: `event-${index}`,
    name: `イベント${index}`,
    eventDate,
    venueName: '',
    memo: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }))
}

const eventsArbitrary = fc
  .array(eventDateArbitrary, { maxLength: 100 })
  .map(createEvents)

const eventsWithDuplicateDateArbitrary = fc
  .tuple(eventDateArbitrary, fc.array(eventDateArbitrary, { maxLength: 98 }))
  .map(([duplicateDate, otherDates]) =>
    createEvents([duplicateDate, ...otherDates, duplicateDate]),
  )

function expectMonotonicDates(
  events: readonly Event[],
  direction: 'ascending' | 'descending',
): void {
  for (let index = 1; index < events.length; index += 1) {
    const previousDate = events[index - 1].eventDate
    const currentDate = events[index].eventDate

    if (direction === 'ascending') {
      expect(previousDate <= currentDate).toBe(true)
    } else {
      expect(previousDate >= currentDate).toBe(true)
    }
  }
}

function sortedIds(events: readonly Event[]): string[] {
  return events.map(({ id }) => id).sort()
}

/**
 * Property 4: イベント日付順の単調性
 * **Validates: Requirements 1.6**
 */
describe('Property 4: イベント日付順の単調性', () => {
  it('昇順結果は単調非減少、降順結果は単調非増加になる', () => {
    fc.assert(
      fc.property(eventsArbitrary, (events) => {
        expectMonotonicDates(sortEvents(events, 'date-asc'), 'ascending')
        expectMonotonicDates(sortEvents(events, 'date-desc'), 'descending')
      }),
      { numRuns: 100 },
    )
  })

  it('昇順・降順とも入力イベントを重複や欠落なく保存する', () => {
    fc.assert(
      fc.property(eventsArbitrary, (events) => {
        const expectedIds = sortedIds(events)

        expect(sortedIds(sortEvents(events, 'date-asc'))).toEqual(expectedIds)
        expect(sortedIds(sortEvents(events, 'date-desc'))).toEqual(expectedIds)
      }),
      { numRuns: 100 },
    )
  })

  it('重複日付を含んでも同日のイベントをすべて保持し元の順序を維持する', () => {
    fc.assert(
      fc.property(eventsWithDuplicateDateArbitrary, (events) => {
        for (const sorted of [
          sortEvents(events, 'date-asc'),
          sortEvents(events, 'date-desc'),
        ]) {
          for (const eventDate of new Set(events.map((event) => event.eventDate))) {
            const originalIds = events
              .filter((event) => event.eventDate === eventDate)
              .map(({ id }) => id)
            const sortedDateIds = sorted
              .filter((event) => event.eventDate === eventDate)
              .map(({ id }) => id)

            expect(sortedDateIds).toEqual(originalIds)
          }
        }
      }),
      { numRuns: 100 },
    )
  })
})
