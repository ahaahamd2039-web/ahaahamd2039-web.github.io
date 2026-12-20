import { ValidationError } from './errors'
import {
  type CircleOrder,
  type CircleRecord,
  type DateOrder,
  type EventRecord,
  type ItemRecord,
  type NormalizedPoint,
  type Priority,
  type PurchaseStatus,
  type PurchaseStatusCommand,
  type ScreenPoint,
  type ViewTransform,
} from './models'
import {
  validateMoney,
  validateNormalizedPoint,
  validatePurchaseStatusCommand,
  validateQuantity,
} from './validation'

const PRIORITY_RANK: Readonly<Record<Priority, number>> = {
  high: 0,
  normal: 1,
  low: 2,
}

const spaceNumberCollator = new Intl.Collator('ja', {
  numeric: true,
  sensitivity: 'base',
})

function stableSort<T>(
  values: readonly T[],
  compare: (left: T, right: T) => number,
): T[] {
  return values
    .map((value, index) => ({ value, index }))
    .sort((left, right) => compare(left.value, right.value) || left.index - right.index)
    .map(({ value }) => value)
}

export function sortEvents(
  events: readonly EventRecord[],
  order: DateOrder,
): EventRecord[] {
  const direction = order === 'date-asc' ? 1 : -1

  return stableSort(events, (left, right) => {
    if (left.eventDate === right.eventDate) {
      return 0
    }
    return left.eventDate < right.eventDate ? -direction : direction
  })
}

export function sortCircles(
  circles: readonly CircleRecord[],
  order: CircleOrder,
): CircleRecord[] {
  return stableSort(circles, (left, right) => {
    switch (order) {
      case 'priority':
        return PRIORITY_RANK[left.priority] - PRIORITY_RANK[right.priority]
      case 'space-number':
        return spaceNumberCollator.compare(left.spaceNumber, right.spaceNumber)
      case 'manual':
        return left.manualOrder - right.manualOrder
    }
  })
}

function amountOverflow(field: string): ValidationError {
  return new ValidationError({
    field,
    message: '金額計算結果が安全な整数の範囲を超えています。',
  })
}

function safeMultiply(left: number, right: number, field: string): number {
  const result = left * right
  if (!Number.isSafeInteger(result)) {
    throw amountOverflow(field)
  }
  return result
}

function safeAdd(left: number, right: number, field: string): number {
  const result = left + right
  if (!Number.isSafeInteger(result)) {
    throw amountOverflow(field)
  }
  return result
}

export function plannedAmount(item: Readonly<ItemRecord>): number {
  const unitPrice = validateMoney(
    item.plannedUnitPrice,
    'plannedUnitPrice',
    '予定単価',
  )
  const quantity = validateQuantity(
    item.desiredQuantity,
    'desiredQuantity',
    '希望数',
  )
  return safeMultiply(unitPrice, quantity, 'plannedAmount')
}

export function plannedTotal(items: readonly ItemRecord[]): number {
  return items.reduce(
    (total, item) => safeAdd(total, plannedAmount(item), 'plannedTotal'),
    0,
  )
}

export function actualAmount(item: Readonly<ItemRecord>): number {
  if (item.status !== 'purchased') {
    return 0
  }

  const unitPrice = validateMoney(
    item.actualUnitPrice,
    'actualUnitPrice',
    '実際の単価',
  )
  const quantity = validateQuantity(
    item.purchasedQuantity,
    'purchasedQuantity',
    '購入数',
  )
  return safeMultiply(unitPrice, quantity, 'actualAmount')
}

export function actualTotal(items: readonly ItemRecord[]): number {
  return items.reduce(
    (total, item) => safeAdd(total, actualAmount(item), 'actualTotal'),
    0,
  )
}

export function countByStatus(
  items: readonly ItemRecord[],
): Record<PurchaseStatus, number> {
  const counts: Record<PurchaseStatus, number> = {
    unprocessed: 0,
    purchased: 0,
    'sold-out': 0,
    skipped: 0,
  }

  for (const item of items) {
    counts[item.status] += 1
  }

  return counts
}

export function filterByStatus(
  items: readonly ItemRecord[],
  status: PurchaseStatus,
): ItemRecord[] {
  return items.filter((item) => item.status === status)
}

export function transitionPurchaseStatus(
  item: Readonly<ItemRecord>,
  command: PurchaseStatusCommand,
): ItemRecord {
  const validatedCommand = validatePurchaseStatusCommand(command)

  if (validatedCommand.status === 'purchased') {
    safeMultiply(
      validatedCommand.actualUnitPrice,
      validatedCommand.purchasedQuantity,
      'actualAmount',
    )
    return {
      ...item,
      status: validatedCommand.status,
      actualUnitPrice: validatedCommand.actualUnitPrice,
      purchasedQuantity: validatedCommand.purchasedQuantity,
    }
  }

  return {
    ...item,
    status: validatedCommand.status,
    actualUnitPrice: null,
    purchasedQuantity: null,
  }
}

function validateViewTransform(transform: Readonly<ViewTransform>): void {
  const positiveFields = [
    ['imageWidth', transform.imageWidth],
    ['imageHeight', transform.imageHeight],
    ['scale', transform.scale],
  ] as const

  for (const [field, value] of positiveFields) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new ValidationError({
        field,
        message: `${field}は0より大きい有限の数値で入力してください。`,
      })
    }
  }

  for (const [field, value] of [
    ['translateX', transform.translateX],
    ['translateY', transform.translateY],
  ] as const) {
    if (!Number.isFinite(value)) {
      throw new ValidationError({
        field,
        message: `${field}は有限の数値で入力してください。`,
      })
    }
  }
}

function validateScreenPoint(point: Readonly<ScreenPoint>): void {
  for (const [field, value] of [
    ['x', point.x],
    ['y', point.y],
  ] as const) {
    if (!Number.isFinite(value)) {
      throw new ValidationError({
        field,
        message: '画面座標は有限の数値で入力してください。',
      })
    }
  }
}

export function toScreenPoint(
  point: Readonly<NormalizedPoint>,
  transform: Readonly<ViewTransform>,
): ScreenPoint {
  validateViewTransform(transform)
  const normalizedPoint = validateNormalizedPoint(point)
  const x =
    normalizedPoint.xRatio * transform.imageWidth * transform.scale +
    transform.translateX
  const y =
    normalizedPoint.yRatio * transform.imageHeight * transform.scale +
    transform.translateY

  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new ValidationError({
      field: 'screenPoint',
      message: '画面座標を計算できません。',
    })
  }

  return { x, y }
}

export function toNormalizedPoint(
  point: Readonly<ScreenPoint>,
  transform: Readonly<ViewTransform>,
): NormalizedPoint {
  validateViewTransform(transform)
  validateScreenPoint(point)

  return validateNormalizedPoint({
    xRatio:
      (point.x - transform.translateX) /
      (transform.imageWidth * transform.scale),
    yRatio:
      (point.y - transform.translateY) /
      (transform.imageHeight * transform.scale),
  })
}
