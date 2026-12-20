import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  PURCHASE_STATUSES,
  type ItemRecord,
  type PurchaseStatus,
} from './models'
import { countByStatus } from './services'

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

function referenceCounts(
  items: readonly ItemRecord[],
): Record<PurchaseStatus, number> {
  return {
    unprocessed: items.filter(({ status }) => status === 'unprocessed').length,
    purchased: items.filter(({ status }) => status === 'purchased').length,
    'sold-out': items.filter(({ status }) => status === 'sold-out').length,
    skipped: items.filter(({ status }) => status === 'skipped').length,
  }
}

/**
 * Property 14: 購入状態別件数の保存則
 * **Validates: Requirements 4.6**
 */
describe('Property 14: 購入状態別件数の保存則', () => {
  it('各状態の件数が参照集計と一致し、件数合計が頒布物総数に一致する', () => {
    fc.assert(
      fc.property(itemsArbitrary, (items) => {
        const counts = countByStatus(items)
        const total = PURCHASE_STATUSES.reduce(
          (sum, status) => sum + counts[status],
          0,
        )

        expect(counts).toEqual(referenceCounts(items))
        expect(total).toBe(items.length)
      }),
      { numRuns: 100 },
    )
  })
})
