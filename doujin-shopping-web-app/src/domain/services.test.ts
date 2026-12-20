import { describe, expect, it } from 'vitest'
import { ValidationError } from './errors'
import type { Circle, Event, Item, ViewTransform } from './models'
import {
  actualAmount,
  actualTotal,
  countByStatus,
  filterByStatus,
  plannedAmount,
  plannedTotal,
  sortCircles,
  sortEvents,
  toNormalizedPoint,
  toScreenPoint,
  transitionPurchaseStatus,
} from './services'

const createEvent = (id: string, eventDate: string): Event => ({
  id,
  name: id,
  eventDate,
  venueName: '',
  memo: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const createCircle = (
  id: string,
  priority: Circle['priority'],
  spaceNumber: string,
  manualOrder: number,
): Circle => ({
  id,
  eventId: 'event-1',
  name: id,
  spaceNumber,
  priority,
  manualOrder,
  memo: '',
  referenceUrl: '',
  thumbnailImageId: null,
  imageId: null,
})

const createItem = (overrides: Partial<Item> = {}): Item => ({
  id: 'item-1',
  circleId: 'circle-1',
  name: '新刊',
  plannedUnitPrice: 1000,
  desiredQuantity: 2,
  memo: '',
  imageId: null,
  status: 'unprocessed',
  actualUnitPrice: null,
  purchasedQuantity: null,
  ...overrides,
})

describe('イベントの並べ替え', () => {
  it('開催日の昇順・降順に並べ、同日の元の順序を維持する', () => {
    const events = [
      createEvent('later', '2026-12-31'),
      createEvent('same-1', '2026-05-03'),
      createEvent('same-2', '2026-05-03'),
    ]

    expect(sortEvents(events, 'date-asc').map(({ id }) => id)).toEqual([
      'same-1',
      'same-2',
      'later',
    ])
    expect(sortEvents(events, 'date-desc').map(({ id }) => id)).toEqual([
      'later',
      'same-1',
      'same-2',
    ])
    expect(events.map(({ id }) => id)).toEqual(['later', 'same-1', 'same-2'])
  })
})

describe('サークルの並べ替え', () => {
  const circles = [
    createCircle('normal', 'normal', '東A-10b', 2),
    createCircle('high-1', 'high', '東A-2a', 1),
    createCircle('high-2', 'high', '東A-2a', 1),
    createCircle('low', 'low', '東A-1a', 0),
  ]

  it('優先度順で同順位の元の順序を維持する', () => {
    expect(sortCircles(circles, 'priority').map(({ id }) => id)).toEqual([
      'high-1',
      'high-2',
      'normal',
      'low',
    ])
  })

  it('スペース番号を数値を考慮して並べ、同番号の元の順序を維持する', () => {
    expect(sortCircles(circles, 'space-number').map(({ id }) => id)).toEqual([
      'low',
      'high-1',
      'high-2',
      'normal',
    ])
  })

  it('手動順で同順位の元の順序を維持し、入力を変更しない', () => {
    expect(sortCircles(circles, 'manual').map(({ id }) => id)).toEqual([
      'low',
      'high-1',
      'high-2',
      'normal',
    ])
    expect(circles.map(({ id }) => id)).toEqual([
      'normal',
      'high-1',
      'high-2',
      'low',
    ])
  })
})

describe('予定金額と実績金額', () => {
  it('各予定金額と予定合計を計算する', () => {
    const items = [
      createItem({ plannedUnitPrice: 1000, desiredQuantity: 2 }),
      createItem({ id: 'item-2', plannedUnitPrice: 500, desiredQuantity: 3 }),
    ]

    expect(plannedAmount(items[0])).toBe(2000)
    expect(plannedTotal(items)).toBe(3500)
    expect(plannedTotal([])).toBe(0)
  })

  it('購入済みだけの実績金額と実績合計を計算する', () => {
    const purchased = createItem({
      status: 'purchased',
      actualUnitPrice: 800,
      purchasedQuantity: 2,
    })
    const skipped = createItem({
      id: 'item-2',
      status: 'skipped',
      actualUnitPrice: null,
      purchasedQuantity: null,
    })

    expect(actualAmount(purchased)).toBe(1600)
    expect(actualAmount(skipped)).toBe(0)
    expect(actualTotal([purchased, skipped])).toBe(1600)
  })

  it('積または合計が安全な整数範囲を超える場合は検証エラーにする', () => {
    expect(() =>
      plannedAmount(
        createItem({
          plannedUnitPrice: Number.MAX_SAFE_INTEGER,
          desiredQuantity: 2,
        }),
      ),
    ).toThrowError(ValidationError)

    expect(() =>
      plannedTotal([
        createItem({ plannedUnitPrice: Number.MAX_SAFE_INTEGER }),
        createItem({ id: 'item-2', plannedUnitPrice: 1 }),
      ]),
    ).toThrowError(ValidationError)

    expect(() =>
      actualAmount(
        createItem({
          status: 'purchased',
          actualUnitPrice: Number.MAX_SAFE_INTEGER,
          purchasedQuantity: 2,
        }),
      ),
    ).toThrowError(ValidationError)
  })
})

describe('購入状態の集計・絞り込み・遷移', () => {
  const items = [
    createItem({ id: 'unprocessed', status: 'unprocessed' }),
    createItem({
      id: 'purchased-1',
      status: 'purchased',
      actualUnitPrice: 500,
      purchasedQuantity: 1,
    }),
    createItem({
      id: 'purchased-2',
      status: 'purchased',
      actualUnitPrice: 700,
      purchasedQuantity: 1,
    }),
    createItem({ id: 'sold-out', status: 'sold-out' }),
  ]

  it('状態別件数を全状態について返す', () => {
    expect(countByStatus(items)).toEqual({
      unprocessed: 1,
      purchased: 2,
      'sold-out': 1,
      skipped: 0,
    })
  })

  it('指定状態だけを元の順序で返す', () => {
    expect(filterByStatus(items, 'purchased').map(({ id }) => id)).toEqual([
      'purchased-1',
      'purchased-2',
    ])
  })

  it('購入済みへ遷移して実績値を設定し、元データを変更しない', () => {
    const item = createItem()
    const transitioned = transitionPurchaseStatus(item, {
      status: 'purchased',
      actualUnitPrice: 900,
      purchasedQuantity: 2,
    })

    expect(transitioned).toMatchObject({
      status: 'purchased',
      actualUnitPrice: 900,
      purchasedQuantity: 2,
    })
    expect(item).toMatchObject({
      status: 'unprocessed',
      actualUnitPrice: null,
      purchasedQuantity: null,
    })
  })

  it('購入済み以外へ遷移すると実績値を消去する', () => {
    const item = createItem({
      status: 'purchased',
      actualUnitPrice: 900,
      purchasedQuantity: 2,
    })

    expect(transitionPurchaseStatus(item, { status: 'sold-out' })).toMatchObject({
      status: 'sold-out',
      actualUnitPrice: null,
      purchasedQuantity: null,
    })
  })

  it('不正な購入実績または安全でない実績金額では遷移しない', () => {
    const item = createItem()

    expect(() =>
      transitionPurchaseStatus(item, {
        status: 'purchased',
        actualUnitPrice: -1,
        purchasedQuantity: 1,
      }),
    ).toThrowError(ValidationError)
    expect(() =>
      transitionPurchaseStatus(item, {
        status: 'purchased',
        actualUnitPrice: Number.MAX_SAFE_INTEGER,
        purchasedQuantity: 2,
      }),
    ).toThrowError(ValidationError)
    expect(item.status).toBe('unprocessed')
  })
})

describe('マーカー座標変換', () => {
  const transform: ViewTransform = {
    imageWidth: 1000,
    imageHeight: 500,
    scale: 2,
    translateX: 30,
    translateY: -20,
  }

  it('正規化座標を画面座標へ変換し、元の座標へ戻す', () => {
    const screenPoint = toScreenPoint({ xRatio: 0.25, yRatio: 0.6 }, transform)

    expect(screenPoint).toEqual({ x: 530, y: 580 })
    expect(toNormalizedPoint(screenPoint, transform)).toEqual({
      xRatio: 0.25,
      yRatio: 0.6,
    })
  })

  it('画像外の座標を0以上1以下へ制限する', () => {
    expect(toScreenPoint({ xRatio: -1, yRatio: 2 }, transform)).toEqual({
      x: 30,
      y: 980,
    })
    expect(toNormalizedPoint({ x: -100, y: 2000 }, transform)).toEqual({
      xRatio: 0,
      yRatio: 1,
    })
  })

  it('不正な変換情報と有限でない画面座標を拒否する', () => {
    expect(() =>
      toScreenPoint(
        { xRatio: 0.5, yRatio: 0.5 },
        { ...transform, scale: 0 },
      ),
    ).toThrowError(ValidationError)
    expect(() =>
      toNormalizedPoint({ x: Number.NaN, y: 0 }, transform),
    ).toThrowError(ValidationError)
  })
})
