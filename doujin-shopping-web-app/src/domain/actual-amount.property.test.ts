import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ItemRecord, PurchaseStatus } from './models'
import { actualAmount, actualTotal } from './services'

const purchasedFieldsArbitrary = fc.record({
  status: fc.constant('purchased' as const),
  actualUnitPrice: fc.integer({ min: 0, max: 1_000_000 }),
  purchasedQuantity: fc.integer({ min: 1, max: 1_000 }),
})

const nonPurchasedFieldsArbitrary = fc
  .constantFrom<Exclude<PurchaseStatus, 'purchased'>>(
    'unprocessed',
    'sold-out',
    'skipped',
  )
  .map((status) => ({
    status,
    actualUnitPrice: null,
    purchasedQuantity: null,
  }))

const itemsArbitrary = fc
  .array(fc.oneof(purchasedFieldsArbitrary, nonPurchasedFieldsArbitrary), {
    minLength: 0,
    maxLength: 100,
  })
  .map((purchaseFieldsList): ItemRecord[] =>
    purchaseFieldsList.map((purchaseFields, index) => ({
      id: `item-${index}`,
      circleId: 'circle-1',
      name: `頒布物${index}`,
      plannedUnitPrice: 0,
      desiredQuantity: 1,
      memo: '',
      imageId: null,
      ...purchaseFields,
    })),
  )

/**
 * Property 15: 実績金額の参照計算一致
 * **Validates: Requirements 4.7**
 */
describe('Property 15: 実績金額の参照計算一致', () => {
  it('購入済みだけの各実績金額とイベント合計が参照計算に一致する', () => {
    fc.assert(
      fc.property(itemsArbitrary, (items) => {
        const expectedAmounts = items.map((item) => {
          if (item.status !== 'purchased') {
            return 0
          }
          if (
            item.actualUnitPrice === null ||
            item.purchasedQuantity === null
          ) {
            throw new Error('購入済み頒布物には実績値が必要です')
          }
          return item.actualUnitPrice * item.purchasedQuantity
        })
        const expectedTotal = expectedAmounts.reduce(
          (total, amount) => total + amount,
          0,
        )

        expect(items.map(actualAmount)).toEqual(expectedAmounts)
        expect(actualTotal(items)).toBe(expectedTotal)
      }),
      { numRuns: 100 },
    )
  })
})
