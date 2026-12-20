import { describe, expect, it } from 'vitest'
import { ValidationError } from './errors'
import type {
  CircleInput,
  EventInput,
  ImageInput,
  ItemInput,
  MarkerInput,
  VenueMapInput,
} from './models'
import {
  normalizeCoordinate,
  validateCircleInput,
  validateCirclePatch,
  validateEventInput,
  validateEventPatch,
  validateHttpUrl,
  validateImageInput,
  validateImageMimeType,
  validateImagePatch,
  validateItemInput,
  validateItemPatch,
  validateMarkerInput,
  validateMarkerPatch,
  validateMoney,
  validateNormalizedPoint,
  validatePriority,
  validatePurchaseStatus,
  validatePurchaseStatusCommand,
  validateQuantity,
  validateRequiredString,
  validateVenueMapInput,
  validateVenueMapPatch,
} from './validation'

describe('基本入力の検証', () => {
  it('必須文字列は前後の空白を除いて返す', () => {
    expect(validateRequiredString('  コミック祭  ', 'name', '名前')).toBe(
      'コミック祭',
    )
  })

  it.each([[''], ['   '], [null], [undefined], [42]])(
    '必須文字列として不正な値 %j を拒否する',
    (value) => {
      expect(() =>
        validateRequiredString(value, 'name', 'イベント名'),
      ).toThrowError(ValidationError)
    },
  )

  it.each([
    ['https://example.com/path', 'https://example.com/path'],
    ['http://localhost:3000', 'http://localhost:3000'],
    ['   ', ''],
  ])('HTTP(S) URLまたは空値 %s を受け付ける', (value, expected) => {
    expect(validateHttpUrl(value)).toBe(expected)
  })

  it.each(['ftp://example.com', 'example.com', 'URLではない値']) (
    'HTTP(S)以外または不正なURL %s を拒否する',
    (value) => {
      expect(() => validateHttpUrl(value)).toThrowError(ValidationError)
    },
  )

  it.each([0, 1, Number.MAX_SAFE_INTEGER])(
    '金額として安全な非負整数 %d を受け付ける',
    (value) => {
      expect(validateMoney(value, 'price', '金額')).toBe(value)
    },
  )

  it.each([-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, '100']) (
    '不正な金額 %j を拒否する',
    (value) => {
      expect(() => validateMoney(value, 'price', '金額')).toThrowError(
        ValidationError,
      )
    },
  )

  it.each([1, 2, Number.MAX_SAFE_INTEGER])(
    '数量として安全な正整数 %d を受け付ける',
    (value) => {
      expect(validateQuantity(value, 'quantity', '数量')).toBe(value)
    },
  )

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1']) (
    '不正な数量 %j を拒否する',
    (value) => {
      expect(() => validateQuantity(value, 'quantity', '数量')).toThrowError(
        ValidationError,
      )
    },
  )
})

describe('列挙値と画像形式の検証', () => {
  it.each(['unprocessed', 'purchased', 'sold-out', 'skipped'] as const)(
    '購入状態 %s を受け付ける',
    (status) => {
      expect(validatePurchaseStatus(status)).toBe(status)
    },
  )

  it('未定義の購入状態を拒否する', () => {
    expect(() => validatePurchaseStatus('reserved')).toThrowError(
      ValidationError,
    )
  })

  it.each(['high', 'normal', 'low'] as const)(
    '優先度 %s を受け付ける',
    (priority) => {
      expect(validatePriority(priority)).toBe(priority)
    },
  )

  it('未定義の優先度を拒否する', () => {
    expect(() => validatePriority('urgent')).toThrowError(ValidationError)
  })

  it.each([
    ['image/jpeg', 'image/jpeg'],
    ['IMAGE/PNG', 'image/png'],
    ['image/webp', 'image/webp'],
  ])('対応画像形式 %s を受け付ける', (mimeType, expected) => {
    expect(validateImageMimeType(mimeType)).toBe(expected)
  })

  it.each(['image/gif', 'image/svg+xml', 'application/octet-stream', '']) (
    '非対応画像形式 %s を拒否する',
    (mimeType) => {
      expect(() => validateImageMimeType(mimeType)).toThrowError(
        ValidationError,
      )
    },
  )
})

describe('正規化座標の検証', () => {
  it.each([
    [-0.5, 0],
    [0, 0],
    [0.4, 0.4],
    [1, 1],
    [1.5, 1],
  ])('座標 %d を0以上1以下へ制限する', (value, expected) => {
    expect(normalizeCoordinate(value, 'xRatio')).toBe(expected)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, '0.5']) (
    '有限数でない座標 %j を拒否する',
    (value) => {
      expect(() => normalizeCoordinate(value, 'xRatio')).toThrowError(
        ValidationError,
      )
    },
  )

  it('正規化座標の両軸を一度に検証する', () => {
    expect(validateNormalizedPoint({ xRatio: -1, yRatio: 2 })).toEqual({
      xRatio: 0,
      yRatio: 1,
    })
  })
})

describe('エンティティ入力と更新入力の検証', () => {
  it('イベント入力と指定された更新項目を検証する', () => {
    const input: EventInput = {
      name: '  春イベント ',
      eventDate: '2026-05-03',
      venueName: '会場',
      memo: '',
    }

    expect(validateEventInput(input).name).toBe('春イベント')
    expect(validateEventPatch({ venueName: '新会場' })).toEqual({
      venueName: '新会場',
    })
    expect(() => validateEventPatch({ eventDate: ' ' })).toThrowError(
      ValidationError,
    )
  })

  it('サークル入力の必須値、優先度、表示順、URLを検証する', () => {
    const input: CircleInput = {
      name: ' サークルA ',
      spaceNumber: '東A-01a',
      priority: 'high',
      manualOrder: 0,
      memo: '',
      referenceUrl: 'https://example.com',
      imageId: null,
      thumbnailImageId: null,
    }

    expect(validateCircleInput(input).name).toBe('サークルA')
    // 旧データ由来でサムネイル参照が欠落していても null として扱う。
    const legacyInput = { ...input } as Partial<CircleInput>
    delete legacyInput.thumbnailImageId
    expect(validateCircleInput(legacyInput as CircleInput).thumbnailImageId).toBeNull()
    expect(validateCirclePatch({ referenceUrl: '' })).toEqual({
      referenceUrl: '',
    })
    expect(() =>
      validateCircleInput({ ...input, referenceUrl: 'javascript:alert(1)' }),
    ).toThrowError(ValidationError)
  })

  it('頒布物入力の必須値、予定単価、希望数を検証する', () => {
    const input: ItemInput = {
      name: '新刊',
      plannedUnitPrice: 1000,
      desiredQuantity: 2,
      memo: '',
    }

    expect(validateItemInput(input)).toEqual(input)
    expect(validateItemPatch({ plannedUnitPrice: 0 })).toEqual({
      plannedUnitPrice: 0,
    })
    expect(() =>
      validateItemInput({ ...input, desiredQuantity: 0 }),
    ).toThrowError(ValidationError)
  })

  it('購入済みの実績値を検証し、他状態は状態だけを返す', () => {
    expect(
      validatePurchaseStatusCommand({
        status: 'purchased',
        actualUnitPrice: 800,
        purchasedQuantity: 1,
      }),
    ).toEqual({
      status: 'purchased',
      actualUnitPrice: 800,
      purchasedQuantity: 1,
    })
    expect(validatePurchaseStatusCommand({ status: 'sold-out' })).toEqual({
      status: 'sold-out',
    })
    expect(() =>
      validatePurchaseStatusCommand({
        status: 'purchased',
        actualUnitPrice: -1,
        purchasedQuantity: 1,
      }),
    ).toThrowError(ValidationError)
  })

  it('会場マップ入力と更新入力を検証する', () => {
    const input: VenueMapInput = {
      name: '東ホール',
      imageId: 'image-1',
      order: 0,
    }

    expect(validateVenueMapInput(input)).toEqual(input)
    expect(validateVenueMapPatch({ order: 1 })).toEqual({ order: 1 })
    expect(() =>
      validateVenueMapPatch({ imageId: ' ' }),
    ).toThrowError(ValidationError)
  })

  it('マーカー入力の所属と座標を検証する', () => {
    const input: MarkerInput = {
      mapId: 'map-1',
      circleId: 'circle-1',
      xRatio: -0.2,
      yRatio: 1.2,
    }

    expect(validateMarkerInput(input)).toEqual({
      ...input,
      xRatio: 0,
      yRatio: 1,
    })
    expect(validateMarkerPatch({ xRatio: 0.3 })).toEqual({ xRatio: 0.3 })
    expect(() =>
      validateMarkerInput({ ...input, mapId: '' }),
    ).toThrowError(ValidationError)
  })

  it('画像入力のBlob、形式、寸法を検証する', () => {
    const input: ImageInput = {
      data: new Blob(['png'], { type: 'image/png' }),
      mimeType: 'image/png',
      width: 100,
      height: 200,
    }

    expect(validateImageInput(input)).toEqual(input)
    expect(validateImagePatch({ width: 300 })).toEqual({ width: 300 })
    expect(() =>
      validateImageInput({ ...input, width: 0 }),
    ).toThrowError(ValidationError)
    expect(() =>
      validateImageInput({ ...input, mimeType: 'image/svg+xml' as 'image/png' }),
    ).toThrowError(ValidationError)
  })
})
