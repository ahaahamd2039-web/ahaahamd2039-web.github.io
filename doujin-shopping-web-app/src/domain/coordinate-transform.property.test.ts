import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { NormalizedPoint, ViewTransform } from './models'
import { toNormalizedPoint, toScreenPoint } from './services'

const normalizedCoordinateArbitrary = fc.oneof(
  fc.constant(0),
  fc.constant(1),
  fc.double({
    min: 0,
    max: 1,
    noNaN: true,
    noDefaultInfinity: true,
  }),
)

const normalizedPointArbitrary = fc.record<NormalizedPoint>({
  xRatio: normalizedCoordinateArbitrary,
  yRatio: normalizedCoordinateArbitrary,
})

const transformArbitrary = fc.record<ViewTransform>({
  imageWidth: fc.integer({ min: 1, max: 20_000 }),
  imageHeight: fc.integer({ min: 1, max: 20_000 }),
  scale: fc.double({
    min: 0.25,
    max: 20,
    noNaN: true,
    noDefaultInfinity: true,
  }),
  translateX: fc.double({
    min: -100_000,
    max: 100_000,
    noNaN: true,
    noDefaultInfinity: true,
  }),
  translateY: fc.double({
    min: -100_000,
    max: 100_000,
    noNaN: true,
    noDefaultInfinity: true,
  }),
})

const ROUND_TRIP_TOLERANCE = 1e-9

/**
 * Property 10: マーカー座標変換の往復性
 * **Validates: Requirements 3.6**
 */
describe('Property 10: マーカー座標変換の往復性', () => {
  it('任意の画像寸法・正規化座標・拡大率・移動量で元の座標へ戻る', () => {
    fc.assert(
      fc.property(
        normalizedPointArbitrary,
        transformArbitrary,
        (point, transform) => {
          const screenPoint = toScreenPoint(point, transform)
          const restoredPoint = toNormalizedPoint(screenPoint, transform)

          expect(
            Math.abs(restoredPoint.xRatio - point.xRatio),
          ).toBeLessThanOrEqual(ROUND_TRIP_TOLERANCE)
          expect(
            Math.abs(restoredPoint.yRatio - point.yRatio),
          ).toBeLessThanOrEqual(ROUND_TRIP_TOLERANCE)
        },
      ),
      { numRuns: 200 },
    )
  })
})
