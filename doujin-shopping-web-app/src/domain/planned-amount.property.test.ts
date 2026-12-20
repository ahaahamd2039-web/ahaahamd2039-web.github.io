import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ItemRecord } from './models'
import { plannedAmount, plannedTotal } from './services'

const itemAmountFieldsArbitrary = fc.record({
  plannedUnitPrice: fc.integer({ min: 0, max: 1_000_000 }),
  desiredQuantity: fc.integer({ min: 1, max: 1_000 }),
})

const itemsArbitrary = fc
  .array(itemAmountFieldsArbitrary, { minLength: 0, maxLength: 100 })
  .map((amountFieldsList): ItemRecord[] =>
    amountFieldsList.map((amountFields, index) => ({
      id: `item-${index}`,
      circleId: 'circle-1',
      name: `頒布物${index}`,
      plannedUnitPrice: amountFields.plannedUnitPrice,
      desiredQuantity: amountFields.desiredQuantity,
      memo: '',
      imageId: null,
      status: 'unprocessed',
      actualUnitPrice: null,
      purchasedQuantity: null,
    })),
  )

/**
 * Property 8: 予定金額の参照計算一致
 * **Validates: Requirements 2.9**
 */
describe('Property 8: 予定金額の参照計算一致', () => {
  it('各予定金額とイベント合計が単価と希望数による参照計算に一致する', () => {
    fc.assert(
      fc.property(itemsArbitrary, (items) => {
        const expectedAmounts = items.map(
          (item) => item.plannedUnitPrice * item.desiredQuantity,
        )
        const expectedTotal = expectedAmounts.reduce(
          (total, amount) => total + amount,
          0,
        )

        expect(items.map(plannedAmount)).toEqual(expectedAmounts)
        expect(plannedTotal(items)).toBe(expectedTotal)
      }),
      { numRuns: 100 },
    )
  })
})
