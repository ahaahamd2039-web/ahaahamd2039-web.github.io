import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  PRIORITIES,
  type CircleOrder,
  type CircleRecord,
  type Priority,
} from './models'
import { sortCircles } from './services'

const priorityRank: Readonly<Record<Priority, number>> = {
  high: 0,
  normal: 1,
  low: 2,
}

const spaceNumberCollator = new Intl.Collator('ja', {
  numeric: true,
  sensitivity: 'base',
})

const circleFieldsArbitrary = fc.record({
  priority: fc.constantFrom(...PRIORITIES),
  spacePrefix: fc.constantFrom('東A', '東B', '西A', '西B'),
  spaceNumber: fc.integer({ min: 1, max: 30 }),
  spaceSuffix: fc.constantFrom('a', 'b'),
  manualOrder: fc.integer({ min: 0, max: 10 }),
})

const circlesArbitrary = fc
  .array(circleFieldsArbitrary, { minLength: 0, maxLength: 40 })
  .map((fieldsList): CircleRecord[] =>
    fieldsList.map((fields, index) => ({
      id: `circle-${index}`,
      eventId: 'event-1',
      name: `サークル${index}`,
      spaceNumber: `${fields.spacePrefix}-${fields.spaceNumber}${fields.spaceSuffix}`,
      priority: fields.priority,
      manualOrder: fields.manualOrder,
      memo: '',
      referenceUrl: '',
      thumbnailImageId: null,
      imageId: null,
    })),
  )

const comparators: Readonly<
  Record<CircleOrder, (left: CircleRecord, right: CircleRecord) => number>
> = {
  priority: (left, right) =>
    priorityRank[left.priority] - priorityRank[right.priority],
  'space-number': (left, right) =>
    spaceNumberCollator.compare(left.spaceNumber, right.spaceNumber),
  manual: (left, right) => left.manualOrder - right.manualOrder,
}

const orderCases: ReadonlyArray<{
  order: CircleOrder
  label: string
}> = [
  { order: 'priority', label: '優先度' },
  { order: 'space-number', label: 'スペース番号' },
  { order: 'manual', label: '手動順' },
]

// **Validates: Requirements 2.8**
describe('Property 7: サークル並べ替えの正当性', () => {
  for (const { order, label } of orderCases) {
    it(`${label}順は単調性・安定性・順列を保存する`, () => {
      fc.assert(
        fc.property(circlesArbitrary, (circles) => {
          const compare = comparators[order]
          const sorted = sortCircles(circles, order)

          for (let index = 1; index < sorted.length; index += 1) {
            expect(compare(sorted[index - 1], sorted[index])).toBeLessThanOrEqual(
              0,
            )
          }

          const sortedPositions = new Map(
            sorted.map((circle, index) => [circle.id, index]),
          )
          for (let leftIndex = 0; leftIndex < circles.length; leftIndex += 1) {
            for (
              let rightIndex = leftIndex + 1;
              rightIndex < circles.length;
              rightIndex += 1
            ) {
              const left = circles[leftIndex]
              const right = circles[rightIndex]
              if (compare(left, right) === 0) {
                expect(sortedPositions.get(left.id)).toBeLessThan(
                  sortedPositions.get(right.id) as number,
                )
              }
            }
          }

          expect(sorted.map(({ id }) => id).sort()).toEqual(
            circles.map(({ id }) => id).sort(),
          )
        }),
        { numRuns: 100 },
      )
    })
  }
})
