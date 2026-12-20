import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  PURCHASE_STATUSES,
  type ItemRecord,
  type PurchaseStatus,
} from './models'
import { filterByStatus } from './services'

const purchaseStatusArbitrary = fc.constantFrom(...PURCHASE_STATUSES)

const itemsArbitrary = fc
  .array(purchaseStatusArbitrary, { maxLength: 100 })
  .map((statuses): ItemRecord[] =>
    statuses.map((status, index) => ({
      id: `item-${index}`,
      circleId: `circle-${index % 5}`,
      name: `頒布物${index}`,
      plannedUnitPrice: index * 100,
      desiredQuantity: 1,
      memo: '',
      imageId: null,
      status,
      actualUnitPrice: status === 'purchased' ? index * 100 : null,
      purchasedQuantity: status === 'purchased' ? 1 : null,
    })),
  )

function expectedIdsForStatus(
  items: readonly ItemRecord[],
  status: PurchaseStatus,
): string[] {
  const expectedIds: string[] = []

  for (const item of items) {
    if (item.status === status) {
      expectedIds.push(item.id)
    }
  }

  return expectedIds
}

/**
 * Property 13: 購入状態フィルターの完全性
 * **Validates: Requirements 4.5**
 */
describe('Property 13: 購入状態フィルターの完全性', () => {
  it('結果は指定状態だけを含み、該当する全頒布物を過不足なく保持する', () => {
    fc.assert(
      fc.property(
        itemsArbitrary,
        purchaseStatusArbitrary,
        (items, targetStatus) => {
          const result = filterByStatus(items, targetStatus)

          expect(result.every((item) => item.status === targetStatus)).toBe(true)
          expect(result.map(({ id }) => id)).toEqual(
            expectedIdsForStatus(items, targetStatus),
          )
        },
      ),
      { numRuns: 100 },
    )
  })
})
