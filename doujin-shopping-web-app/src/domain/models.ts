export type Id = string

export const PRIORITIES = ['high', 'normal', 'low'] as const
export type Priority = (typeof PRIORITIES)[number]

export const PURCHASE_STATUSES = [
  'unprocessed',
  'purchased',
  'sold-out',
  'skipped',
] as const
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number]

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const
export type SupportedImageMimeType =
  (typeof SUPPORTED_IMAGE_MIME_TYPES)[number]

export type NormalizedPoint = {
  xRatio: number
  yRatio: number
}

export type ScreenPoint = {
  x: number
  y: number
}

export type ViewTransform = {
  imageWidth: number
  imageHeight: number
  scale: number
  translateX: number
  translateY: number
}

export type DateOrder = 'date-asc' | 'date-desc'
export type CircleOrder = 'priority' | 'space-number' | 'manual'

export type Event = {
  id: Id
  name: string
  eventDate: string
  venueName: string
  memo: string
  createdAt: string
  updatedAt: string
}

export type EventInput = Pick<
  Event,
  'name' | 'eventDate' | 'venueName' | 'memo'
>
export type EventPatch = Partial<EventInput>

export type Circle = {
  id: Id
  eventId: Id
  name: string
  spaceNumber: string
  priority: Priority
  manualOrder: number
  memo: string
  referenceUrl: string
  /** 拡大表示用の画像。未登録は null。 */
  imageId: Id | null
  /** 一覧表示用のサムネイル画像。旧データでは欠落しうるため、読み出し時に null へ正規化する。 */
  thumbnailImageId: Id | null
}

export type CircleInput = Pick<
  Circle,
  | 'name'
  | 'spaceNumber'
  | 'priority'
  | 'manualOrder'
  | 'memo'
  | 'referenceUrl'
  | 'imageId'
  | 'thumbnailImageId'
>
export type CirclePatch = Partial<CircleInput>

export type Item = {
  id: Id
  circleId: Id
  name: string
  plannedUnitPrice: number
  desiredQuantity: number
  memo: string
  /** 旧データ互換のために残す。新規の取り込み経路はなく、常に null で作成する。 */
  imageId: Id | null
  status: PurchaseStatus
  actualUnitPrice: number | null
  purchasedQuantity: number | null
}

export type ItemInput = Pick<
  Item,
  'name' | 'plannedUnitPrice' | 'desiredQuantity' | 'memo'
>
export type ItemPatch = Partial<ItemInput>

export type PurchaseStatusCommand =
  | {
      status: 'purchased'
      actualUnitPrice: number
      purchasedQuantity: number
    }
  | {
      status: Exclude<PurchaseStatus, 'purchased'>
    }

export type VenueMap = {
  id: Id
  eventId: Id
  name: string
  imageId: Id
  order: number
}

export type VenueMapInput = Pick<VenueMap, 'name' | 'imageId' | 'order'>
export type VenueMapPatch = Partial<VenueMapInput>

export type Marker = {
  id: Id
  mapId: Id
  circleId: Id
  xRatio: number
  yRatio: number
}

export type MarkerInput = Omit<Marker, 'id'>
export type MarkerPatch = Partial<Pick<Marker, 'xRatio' | 'yRatio'>>

export type Image = {
  id: Id
  data: Blob
  mimeType: SupportedImageMimeType
  width: number
  height: number
}

export type ImageInput = Omit<Image, 'id'>
export type ImagePatch = Partial<ImageInput>

// 設計書のControllerインターフェースで使う名称も公開する。
export type EventRecord = Event
export type CircleRecord = Circle
export type ItemRecord = Item
export type VenueMapRecord = VenueMap
export type MarkerRecord = Marker
export type ImageRecord = Image
