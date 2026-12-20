import { ValidationError } from './errors'
import {
  PRIORITIES,
  PURCHASE_STATUSES,
  SUPPORTED_IMAGE_MIME_TYPES,
  type CircleInput,
  type CirclePatch,
  type EventInput,
  type EventPatch,
  type ImageInput,
  type ImagePatch,
  type ItemInput,
  type ItemPatch,
  type MarkerInput,
  type MarkerPatch,
  type NormalizedPoint,
  type Priority,
  type PurchaseStatus,
  type PurchaseStatusCommand,
  type SupportedImageMimeType,
  type VenueMapInput,
  type VenueMapPatch,
} from './models'

const invalidRequiredMessage = (label: string) => `${label}を入力してください。`

export function validateRequiredString(
  value: unknown,
  field: string,
  label: string,
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError({
      field,
      message: invalidRequiredMessage(label),
    })
  }

  return value.trim()
}

export function validateHttpUrl(
  value: unknown,
  field = 'referenceUrl',
  label = '参照URL',
): string {
  if (typeof value !== 'string') {
    throw new ValidationError({
      field,
      message: `${label}はHTTPまたはHTTPSのURLを入力してください。`,
    })
  }

  const trimmedValue = value.trim()
  if (trimmedValue.length === 0) {
    return ''
  }

  try {
    const url = new URL(trimmedValue)
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return trimmedValue
    }
  } catch {
    // URLとして解析できない場合は、共通の検証エラーを返す。
  }

  throw new ValidationError({
    field,
    message: `${label}はHTTPまたはHTTPSのURLを入力してください。`,
  })
}

export function validateMoney(
  value: unknown,
  field: string,
  label: string,
): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new ValidationError({
      field,
      message: `${label}は0以上の整数で入力してください。`,
    })
  }

  return value as number
}

export function validateQuantity(
  value: unknown,
  field: string,
  label: string,
): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1) {
    throw new ValidationError({
      field,
      message: `${label}は1以上の整数で入力してください。`,
    })
  }

  return value as number
}

export function validatePurchaseStatus(value: unknown): PurchaseStatus {
  if (
    typeof value !== 'string' ||
    !PURCHASE_STATUSES.some((status) => status === value)
  ) {
    throw new ValidationError({
      field: 'status',
      message: '購入状態が正しくありません。',
    })
  }

  return value as PurchaseStatus
}

export function validatePriority(value: unknown): Priority {
  if (
    typeof value !== 'string' ||
    !PRIORITIES.some((priority) => priority === value)
  ) {
    throw new ValidationError({
      field: 'priority',
      message: '優先度が正しくありません。',
    })
  }

  return value as Priority
}

export function normalizeCoordinate(
  value: unknown,
  field: 'xRatio' | 'yRatio',
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ValidationError({
      field,
      message: 'マーカー座標は有限の数値で入力してください。',
    })
  }

  return Math.min(1, Math.max(0, value))
}

export function validateNormalizedPoint(
  point: Readonly<NormalizedPoint>,
): NormalizedPoint {
  return {
    xRatio: normalizeCoordinate(point.xRatio, 'xRatio'),
    yRatio: normalizeCoordinate(point.yRatio, 'yRatio'),
  }
}

export function validateImageMimeType(value: unknown): SupportedImageMimeType {
  const normalizedValue = typeof value === 'string' ? value.toLowerCase() : ''

  if (
    !SUPPORTED_IMAGE_MIME_TYPES.some(
      (mimeType) => mimeType === normalizedValue,
    )
  ) {
    throw new ValidationError({
      field: 'mimeType',
      message: '画像はJPEG、PNG、WebP形式を選択してください。',
    })
  }

  return normalizedValue as SupportedImageMimeType
}

function validateNonNegativeInteger(
  value: unknown,
  field: string,
  label: string,
): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new ValidationError({
      field,
      message: `${label}は0以上の整数で入力してください。`,
    })
  }

  return value as number
}

function validatePositiveDimension(
  value: unknown,
  field: 'width' | 'height',
  label: string,
): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1) {
    throw new ValidationError({
      field,
      message: `${label}は1以上の整数で入力してください。`,
    })
  }

  return value as number
}

export function validateEventInput(input: EventInput): EventInput {
  return {
    ...input,
    name: validateRequiredString(input.name, 'name', 'イベント名'),
    eventDate: validateRequiredString(input.eventDate, 'eventDate', '開催日'),
  }
}

export function validateEventPatch(patch: EventPatch): EventPatch {
  return {
    ...patch,
    ...(patch.name === undefined
      ? {}
      : { name: validateRequiredString(patch.name, 'name', 'イベント名') }),
    ...(patch.eventDate === undefined
      ? {}
      : {
          eventDate: validateRequiredString(
            patch.eventDate,
            'eventDate',
            '開催日',
          ),
        }),
  }
}

export function validateCircleInput(input: CircleInput): CircleInput {
  return {
    ...input,
    name: validateRequiredString(input.name, 'name', 'サークル名'),
    priority: validatePriority(input.priority),
    manualOrder: validateNonNegativeInteger(
      input.manualOrder,
      'manualOrder',
      '手動順',
    ),
    referenceUrl: validateHttpUrl(input.referenceUrl),
    // 旧データや呼び出し元の省略は「サムネイルなし」として扱う。
    thumbnailImageId: input.thumbnailImageId ?? null,
  }
}

export function validateCirclePatch(patch: CirclePatch): CirclePatch {
  return {
    ...patch,
    ...(patch.name === undefined
      ? {}
      : { name: validateRequiredString(patch.name, 'name', 'サークル名') }),
    ...(patch.priority === undefined
      ? {}
      : { priority: validatePriority(patch.priority) }),
    ...(patch.manualOrder === undefined
      ? {}
      : {
          manualOrder: validateNonNegativeInteger(
            patch.manualOrder,
            'manualOrder',
            '手動順',
          ),
        }),
    ...(patch.referenceUrl === undefined
      ? {}
      : { referenceUrl: validateHttpUrl(patch.referenceUrl) }),
  }
}

export function validateItemInput(input: ItemInput): ItemInput {
  return {
    ...input,
    name: validateRequiredString(input.name, 'name', '頒布物名'),
    plannedUnitPrice: validateMoney(
      input.plannedUnitPrice,
      'plannedUnitPrice',
      '予定単価',
    ),
    desiredQuantity: validateQuantity(
      input.desiredQuantity,
      'desiredQuantity',
      '希望数',
    ),
  }
}

export function validateItemPatch(patch: ItemPatch): ItemPatch {
  return {
    ...patch,
    ...(patch.name === undefined
      ? {}
      : { name: validateRequiredString(patch.name, 'name', '頒布物名') }),
    ...(patch.plannedUnitPrice === undefined
      ? {}
      : {
          plannedUnitPrice: validateMoney(
            patch.plannedUnitPrice,
            'plannedUnitPrice',
            '予定単価',
          ),
        }),
    ...(patch.desiredQuantity === undefined
      ? {}
      : {
          desiredQuantity: validateQuantity(
            patch.desiredQuantity,
            'desiredQuantity',
            '希望数',
          ),
        }),
  }
}

export function validatePurchaseStatusCommand(
  command: PurchaseStatusCommand,
): PurchaseStatusCommand {
  const status = validatePurchaseStatus(command.status)

  if (status !== 'purchased') {
    return { status }
  }

  if (!('actualUnitPrice' in command) || !('purchasedQuantity' in command)) {
    throw new ValidationError({
      field: 'status',
      message: '購入済みの場合は実際の単価と購入数を入力してください。',
    })
  }

  const actualUnitPrice = validateMoney(
    command.actualUnitPrice,
    'actualUnitPrice',
    '実際の単価',
  )
  const purchasedQuantity = validateQuantity(
    command.purchasedQuantity,
    'purchasedQuantity',
    '購入数',
  )

  if (!Number.isSafeInteger(actualUnitPrice * purchasedQuantity)) {
    throw new ValidationError({
      field: 'actualAmount',
      message: '実績金額が安全な整数の範囲を超えています。',
    })
  }

  return {
    status,
    actualUnitPrice,
    purchasedQuantity,
  }
}

export function validateVenueMapInput(input: VenueMapInput): VenueMapInput {
  return {
    ...input,
    name: validateRequiredString(input.name, 'name', '会場マップ名'),
    imageId: validateRequiredString(input.imageId, 'imageId', '画像'),
    order: validateNonNegativeInteger(input.order, 'order', '表示順'),
  }
}

export function validateVenueMapPatch(patch: VenueMapPatch): VenueMapPatch {
  return {
    ...patch,
    ...(patch.name === undefined
      ? {}
      : { name: validateRequiredString(patch.name, 'name', '会場マップ名') }),
    ...(patch.imageId === undefined
      ? {}
      : { imageId: validateRequiredString(patch.imageId, 'imageId', '画像') }),
    ...(patch.order === undefined
      ? {}
      : {
          order: validateNonNegativeInteger(patch.order, 'order', '表示順'),
        }),
  }
}

export function validateMarkerInput(input: MarkerInput): MarkerInput {
  return {
    ...input,
    mapId: validateRequiredString(input.mapId, 'mapId', '会場マップ'),
    circleId: validateRequiredString(input.circleId, 'circleId', 'サークル'),
    ...validateNormalizedPoint(input),
  }
}

export function validateMarkerPatch(patch: MarkerPatch): MarkerPatch {
  return {
    ...patch,
    ...(patch.xRatio === undefined
      ? {}
      : { xRatio: normalizeCoordinate(patch.xRatio, 'xRatio') }),
    ...(patch.yRatio === undefined
      ? {}
      : { yRatio: normalizeCoordinate(patch.yRatio, 'yRatio') }),
  }
}

export function validateImageInput(input: ImageInput): ImageInput {
  if (!(input.data instanceof Blob)) {
    throw new ValidationError({
      field: 'data',
      message: '画像データが正しくありません。',
    })
  }

  return {
    ...input,
    mimeType: validateImageMimeType(input.mimeType),
    width: validatePositiveDimension(input.width, 'width', '画像の幅'),
    height: validatePositiveDimension(input.height, 'height', '画像の高さ'),
  }
}

export function validateImagePatch(patch: ImagePatch): ImagePatch {
  if (patch.data !== undefined && !(patch.data instanceof Blob)) {
    throw new ValidationError({
      field: 'data',
      message: '画像データが正しくありません。',
    })
  }

  return {
    ...patch,
    ...(patch.mimeType === undefined
      ? {}
      : { mimeType: validateImageMimeType(patch.mimeType) }),
    ...(patch.width === undefined
      ? {}
      : {
          width: validatePositiveDimension(patch.width, 'width', '画像の幅'),
        }),
    ...(patch.height === undefined
      ? {}
      : {
          height: validatePositiveDimension(
            patch.height,
            'height',
            '画像の高さ',
          ),
        }),
  }
}
