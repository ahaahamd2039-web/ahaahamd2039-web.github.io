import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type {
  ItemRecord,
  PurchaseStatus,
  PurchaseStatusCommand,
} from './models'
import { transitionPurchaseStatus } from './services'

const nonPurchasedStatusArbitrary = fc.constantFrom<
  Exclude<PurchaseStatus, 'purchased'>
>('unprocessed', 'sold-out', 'skipped')

const purchasedCommandArbitrary: fc.Arbitrary<PurchaseStatusCommand> = fc.record({
  status: fc.constant('purchased' as const),
  actualUnitPrice: fc.integer({ min: 0, max: 1_000_000 }),
  purchasedQuantity: fc.integer({ min: 1, max: 1_000 }),
})

const nonPurchasedCommandArbitrary: fc.Arbitrary<PurchaseStatusCommand> =
  nonPurchasedStatusArbitrary.map((status) => ({ status }))

const commandArbitrary = fc.oneof(
  purchasedCommandArbitrary,
  nonPurchasedCommandArbitrary,
)

const commandSequenceArbitrary = fc.array(commandArbitrary, {
  minLength: 1,
  maxLength: 100,
})

const itemArbitrary: fc.Arbitrary<ItemRecord> = fc
  .tuple(
    fc.uuid(),
    fc.uuid(),
    fc.string({ minLength: 1, maxLength: 50 }),
    commandArbitrary,
  )
  .map(([id, circleId, name, initialCommand]) =>
    transitionPurchaseStatus(
      {
        id,
        circleId,
        name,
        plannedUnitPrice: 500,
        desiredQuantity: 1,
        memo: '',
        imageId: null,
        status: 'unprocessed',
        actualUnitPrice: null,
        purchasedQuantity: null,
      },
      initialCommand,
    ),
  )

/**
 * Property 12: 購入状態更新の最終値
 * **Validates: Requirements 4.4**
 */
describe('Property 12: 購入状態更新の最終値', () => {
  it('状態変更列の適用後は最後の状態になり、非購入時の実績値が消去される', () => {
    fc.assert(
      fc.property(itemArbitrary, commandSequenceArbitrary, (item, commands) => {
        const result = commands.reduce(
          (current, command) => transitionPurchaseStatus(current, command),
          item,
        )
        const lastCommand = commands.at(-1)

        expect(lastCommand).toBeDefined()
        expect(result.status).toBe(lastCommand?.status)

        if (lastCommand?.status !== 'purchased') {
          expect(result.actualUnitPrice).toBeNull()
          expect(result.purchasedQuantity).toBeNull()
        }
      }),
      { numRuns: 100 },
    )
  })
})
