import type { IDBPTransaction } from 'idb'

import {
  NotFoundError,
  StorageQuotaError,
  StorageTransactionError,
  type Circle,
  type CirclePatch,
  type Event,
  type EventPatch,
  type Image,
  type ImagePatch,
  type Item,
  type ItemPatch,
  type Marker,
  type MarkerPatch,
  type PurchaseStatusCommand,
  type VenueMap,
  type VenueMapPatch,
  transitionPurchaseStatus,
  validatePurchaseStatusCommand,
} from '../domain'
import {
  DatabaseManager,
  type DatabaseStoreName,
  type ShoppingDatabaseSchema,
} from './database'

export interface DatabaseProvider {
  open(): ReturnType<DatabaseManager['open']>
}

type WriteTransaction = IDBPTransaction<
  ShoppingDatabaseSchema,
  DatabaseStoreName[],
  'readwrite'
>

const ENTITY_NAMES = {
  event: 'イベント',
  circle: 'サークル',
  item: '頒布物',
  map: '会場マップ',
  marker: 'マーカー',
  image: '画像',
} as const

function isQuotaError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
  )
}

/** IndexedDB固有の例外を、利用者へ提示できる保存エラーへ変換する。 */
export function toRepositoryError(error: unknown): Error {
  if (
    error instanceof NotFoundError ||
    error instanceof StorageQuotaError ||
    error instanceof StorageTransactionError
  ) {
    return error
  }
  if (isQuotaError(error)) {
    return new StorageQuotaError(undefined, error)
  }
  return new StorageTransactionError(undefined, error)
}

async function runWrite<T>(
  provider: DatabaseProvider,
  storeNames: DatabaseStoreName[],
  operation: (transaction: WriteTransaction) => Promise<T>,
): Promise<T> {
  let transaction: WriteTransaction | undefined

  try {
    const database = await provider.open()
    transaction = database.transaction(storeNames, 'readwrite')
    const result = await operation(transaction)
    await transaction.done
    return result
  } catch (error) {
    if (transaction) {
      try {
        transaction.abort()
      } catch {
        // 要求失敗により既にabort済みの場合は何もしない。
      }
      try {
        await transaction.done
      } catch {
        // 呼び出し元には最初の失敗原因を変換して返す。
      }
    }
    throw toRepositoryError(error)
  }
}

async function runRead<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    throw toRepositoryError(error)
  }
}

async function required<T>(
  value: T | undefined,
  entityName: string,
  id: string,
): Promise<T> {
  if (value === undefined) {
    throw new NotFoundError(entityName, id)
  }
  return value
}

export class EventRepository {
  private readonly provider: DatabaseProvider

  constructor(provider: DatabaseProvider) {
    this.provider = provider
  }

  async create(event: Event): Promise<Event> {
    return runWrite(this.provider, ['events'], async (transaction) => {
      await transaction.objectStore('events').add(event)
      return event
    })
  }

  async get(id: string): Promise<Event | undefined> {
    return runRead(async () => (await this.provider.open()).get('events', id))
  }

  async list(): Promise<Event[]> {
    return runRead(async () => (await this.provider.open()).getAll('events'))
  }

  async update(
    id: string,
    patch: EventPatch & Partial<Pick<Event, 'updatedAt'>>,
  ): Promise<Event> {
    return runWrite(this.provider, ['events'], async (transaction) => {
      const store = transaction.objectStore('events')
      const current = await required(await store.get(id), ENTITY_NAMES.event, id)
      const updated = { ...current, ...patch }
      await store.put(updated)
      return updated
    })
  }

  async delete(id: string): Promise<void> {
    return runWrite(
      this.provider,
      ['events', 'circles', 'items', 'maps', 'markers', 'images'],
      async (transaction) => {
        const events = transaction.objectStore('events')
        await required(await events.get(id), ENTITY_NAMES.event, id)

        const circlesStore = transaction.objectStore('circles')
        const itemsStore = transaction.objectStore('items')
        const mapsStore = transaction.objectStore('maps')
        const markersStore = transaction.objectStore('markers')
        const imagesStore = transaction.objectStore('images')
        const circles = await circlesStore.index('eventId').getAll(id)
        const maps = await mapsStore.index('eventId').getAll(id)
        const imageIds = new Set<string>()
        const markerIds = new Set<string>()

        for (const circle of circles) {
          if (circle.imageId) imageIds.add(circle.imageId)
          const items = await itemsStore.index('circleId').getAll(circle.id)
          for (const item of items) {
            if (item.imageId) imageIds.add(item.imageId)
            await itemsStore.delete(item.id)
          }
          const marker = await markersStore.index('circleId').get(circle.id)
          if (marker) markerIds.add(marker.id)
          await circlesStore.delete(circle.id)
        }

        for (const map of maps) {
          imageIds.add(map.imageId)
          const markers = await markersStore.index('mapId').getAll(map.id)
          for (const marker of markers) markerIds.add(marker.id)
          await mapsStore.delete(map.id)
        }

        for (const markerId of markerIds) await markersStore.delete(markerId)
        for (const imageId of imageIds) await imagesStore.delete(imageId)
        await events.delete(id)
      },
    )
  }
}

export class CircleRepository {
  private readonly provider: DatabaseProvider

  constructor(provider: DatabaseProvider) {
    this.provider = provider
  }

  async create(circle: Circle): Promise<Circle> {
    return runWrite(this.provider, ['circles'], async (transaction) => {
      await transaction.objectStore('circles').add(circle)
      return circle
    })
  }

  /** サークルと新しい画像を同じトランザクションで保存する。 */
  async createWithImage(circle: Circle, image: Image): Promise<Circle> {
    if (circle.imageId !== image.id) {
      throw new StorageTransactionError('サークルと画像の関連付けが正しくありません。')
    }
    return runWrite(this.provider, ['circles', 'images'], async (transaction) => {
      await transaction.objectStore('images').add(image)
      await transaction.objectStore('circles').add(circle)
      return circle
    })
  }

  async get(id: string): Promise<Circle | undefined> {
    return runRead(async () => (await this.provider.open()).get('circles', id))
  }

  async list(): Promise<Circle[]> {
    return runRead(async () => (await this.provider.open()).getAll('circles'))
  }

  async listByEvent(eventId: string): Promise<Circle[]> {
    return runRead(async () =>
      (await this.provider.open()).getAllFromIndex('circles', 'eventId', eventId),
    )
  }

  async update(id: string, patch: CirclePatch): Promise<Circle> {
    return runWrite(this.provider, ['circles'], async (transaction) => {
      const store = transaction.objectStore('circles')
      const current = await required(await store.get(id), ENTITY_NAMES.circle, id)
      const updated = { ...current, ...patch }
      await store.put(updated)
      return updated
    })
  }

  /** 画像の差し替えとサークル更新を原子的に行い、以前の画像を削除する。 */
  async updateWithImage(
    id: string,
    patch: CirclePatch,
    image: Image,
  ): Promise<Circle> {
    if (patch.imageId !== image.id) {
      throw new StorageTransactionError('サークルと画像の関連付けが正しくありません。')
    }
    return runWrite(this.provider, ['circles', 'images'], async (transaction) => {
      const circles = transaction.objectStore('circles')
      const images = transaction.objectStore('images')
      const current = await required(await circles.get(id), ENTITY_NAMES.circle, id)
      const updated = { ...current, ...patch }
      await images.add(image)
      await circles.put(updated)
      if (current.imageId && current.imageId !== image.id) {
        await images.delete(current.imageId)
      }
      return updated
    })
  }

  /** イベント内の手動順を単一トランザクションで振り直す。 */
  async reorder(
    eventId: string,
    orderedCircleIds: readonly string[],
  ): Promise<Circle[]> {
    return runWrite(this.provider, ['circles'], async (transaction) => {
      const store = transaction.objectStore('circles')
      const current = await store.index('eventId').getAll(eventId)
      const circlesById = new Map(current.map((circle) => [circle.id, circle]))

      if (
        current.length !== orderedCircleIds.length ||
        new Set(orderedCircleIds).size !== orderedCircleIds.length ||
        orderedCircleIds.some((id) => !circlesById.has(id))
      ) {
        throw new StorageTransactionError(
          '手動順の保存中に買い物リストが変更されました。再読み込みしてから再試行してください。',
        )
      }

      const reordered = orderedCircleIds.map((id, manualOrder) => ({
        ...(circlesById.get(id) as Circle),
        manualOrder,
      }))
      for (const circle of reordered) await store.put(circle)
      return reordered
    })
  }

  async delete(id: string): Promise<void> {
    return runWrite(
      this.provider,
      ['circles', 'items', 'markers', 'images'],
      async (transaction) => {
        const circles = transaction.objectStore('circles')
        const circle = await required(await circles.get(id), ENTITY_NAMES.circle, id)
        const itemsStore = transaction.objectStore('items')
        const markersStore = transaction.objectStore('markers')
        const imagesStore = transaction.objectStore('images')
        const imageIds = new Set<string>()
        if (circle.imageId) imageIds.add(circle.imageId)

        const items = await itemsStore.index('circleId').getAll(id)
        for (const item of items) {
          if (item.imageId) imageIds.add(item.imageId)
          await itemsStore.delete(item.id)
        }
        const marker = await markersStore.index('circleId').get(id)
        if (marker) await markersStore.delete(marker.id)
        for (const imageId of imageIds) await imagesStore.delete(imageId)
        await circles.delete(id)
      },
    )
  }
}

export class ItemRepository {
  private readonly provider: DatabaseProvider

  constructor(provider: DatabaseProvider) {
    this.provider = provider
  }

  async create(item: Item): Promise<Item> {
    return runWrite(this.provider, ['items'], async (transaction) => {
      await transaction.objectStore('items').add(item)
      return item
    })
  }

  /** 頒布物と新しい画像を同じトランザクションで保存する。 */
  async createWithImage(item: Item, image: Image): Promise<Item> {
    if (item.imageId !== image.id) {
      throw new StorageTransactionError('頒布物と画像の関連付けが正しくありません。')
    }
    return runWrite(this.provider, ['items', 'images'], async (transaction) => {
      await transaction.objectStore('images').add(image)
      await transaction.objectStore('items').add(item)
      return item
    })
  }

  async get(id: string): Promise<Item | undefined> {
    return runRead(async () => (await this.provider.open()).get('items', id))
  }

  async list(): Promise<Item[]> {
    return runRead(async () => (await this.provider.open()).getAll('items'))
  }

  async listByCircle(circleId: string): Promise<Item[]> {
    return runRead(async () =>
      (await this.provider.open()).getAllFromIndex('items', 'circleId', circleId),
    )
  }

  async listByEvent(eventId: string): Promise<Item[]> {
    return runRead(async () => {
      const database = await this.provider.open()
      const transaction = database.transaction(['circles', 'items'], 'readonly')
      const circles = await transaction.objectStore('circles').index('eventId').getAll(eventId)
      const itemsStore = transaction.objectStore('items')
      const results: Item[] = []
      for (const circle of circles) {
        results.push(...(await itemsStore.index('circleId').getAll(circle.id)))
      }
      await transaction.done
      return results
    })
  }

  async update(id: string, patch: ItemPatch): Promise<Item> {
    return runWrite(this.provider, ['items'], async (transaction) => {
      const store = transaction.objectStore('items')
      const current = await required(await store.get(id), ENTITY_NAMES.item, id)
      const updated = { ...current, ...patch }
      await store.put(updated)
      return updated
    })
  }

  /** 画像の差し替えと頒布物更新を原子的に行い、以前の画像を削除する。 */
  async updateWithImage(
    id: string,
    patch: ItemPatch,
    image: Image,
  ): Promise<Item> {
    if (patch.imageId !== image.id) {
      throw new StorageTransactionError('頒布物と画像の関連付けが正しくありません。')
    }
    return runWrite(this.provider, ['items', 'images'], async (transaction) => {
      const items = transaction.objectStore('items')
      const images = transaction.objectStore('images')
      const current = await required(await items.get(id), ENTITY_NAMES.item, id)
      const updated = { ...current, ...patch }
      await images.add(image)
      await items.put(updated)
      if (current.imageId && current.imageId !== image.id) {
        await images.delete(current.imageId)
      }
      return updated
    })
  }

  async updatePurchaseStatus(
    id: string,
    command: PurchaseStatusCommand,
  ): Promise<Item> {
    // 不正入力ではIndexedDBトランザクションを開始しない。
    const validatedCommand = validatePurchaseStatusCommand(command)
    return runWrite(this.provider, ['items'], async (transaction) => {
      const store = transaction.objectStore('items')
      const current = await required(await store.get(id), ENTITY_NAMES.item, id)
      const updated = transitionPurchaseStatus(current, validatedCommand)
      await store.put(updated)
      return updated
    })
  }

  async delete(id: string): Promise<void> {
    return runWrite(this.provider, ['items', 'images'], async (transaction) => {
      const items = transaction.objectStore('items')
      const item = await required(await items.get(id), ENTITY_NAMES.item, id)
      if (item.imageId) await transaction.objectStore('images').delete(item.imageId)
      await items.delete(id)
    })
  }
}

export class VenueMapRepository {
  private readonly provider: DatabaseProvider

  constructor(provider: DatabaseProvider) {
    this.provider = provider
  }

  async create(map: VenueMap): Promise<VenueMap> {
    return runWrite(this.provider, ['maps'], async (transaction) => {
      await transaction.objectStore('maps').add(map)
      return map
    })
  }

  /** マップ画像とマップ情報を同じトランザクションで保存する。 */
  async createWithImage(map: VenueMap, image: Image): Promise<VenueMap> {
    if (map.imageId !== image.id) {
      throw new StorageTransactionError('会場マップと画像の関連付けが正しくありません。')
    }
    return runWrite(this.provider, ['images', 'maps'], async (transaction) => {
      await transaction.objectStore('images').add(image)
      await transaction.objectStore('maps').add(map)
      return map
    })
  }

  async get(id: string): Promise<VenueMap | undefined> {
    return runRead(async () => (await this.provider.open()).get('maps', id))
  }

  async list(): Promise<VenueMap[]> {
    return runRead(async () => (await this.provider.open()).getAll('maps'))
  }

  async listByEvent(eventId: string): Promise<VenueMap[]> {
    return runRead(async () =>
      (await this.provider.open()).getAllFromIndex('maps', 'eventId', eventId),
    )
  }

  async update(id: string, patch: VenueMapPatch): Promise<VenueMap> {
    return runWrite(this.provider, ['maps'], async (transaction) => {
      const store = transaction.objectStore('maps')
      const current = await required(await store.get(id), ENTITY_NAMES.map, id)
      const updated = { ...current, ...patch }
      await store.put(updated)
      return updated
    })
  }

  async delete(id: string): Promise<void> {
    return runWrite(
      this.provider,
      ['maps', 'markers', 'images'],
      async (transaction) => {
        const maps = transaction.objectStore('maps')
        const map = await required(await maps.get(id), ENTITY_NAMES.map, id)
        const markers = transaction.objectStore('markers')
        const relatedMarkers = await markers.index('mapId').getAll(id)
        for (const marker of relatedMarkers) await markers.delete(marker.id)
        await transaction.objectStore('images').delete(map.imageId)
        await maps.delete(id)
      },
    )
  }
}

export class MarkerRepository {
  private readonly provider: DatabaseProvider

  constructor(provider: DatabaseProvider) {
    this.provider = provider
  }

  async create(marker: Marker): Promise<Marker> {
    return runWrite(this.provider, ['markers'], async (transaction) => {
      await transaction.objectStore('markers').add(marker)
      return marker
    })
  }

  /** サークルが配置済みなら既存マーカーを別マップへ移動する。 */
  async place(marker: Marker): Promise<Marker> {
    return runWrite(this.provider, ['markers'], async (transaction) => {
      const store = transaction.objectStore('markers')
      const existing = await store.index('circleId').get(marker.circleId)
      if (!existing) {
        await store.add(marker)
        return marker
      }
      const moved: Marker = {
        ...existing,
        mapId: marker.mapId,
        xRatio: marker.xRatio,
        yRatio: marker.yRatio,
      }
      await store.put(moved)
      return moved
    })
  }

  async get(id: string): Promise<Marker | undefined> {
    return runRead(async () => (await this.provider.open()).get('markers', id))
  }

  async getByCircle(circleId: string): Promise<Marker | undefined> {
    return runRead(async () =>
      (await this.provider.open()).getFromIndex('markers', 'circleId', circleId),
    )
  }

  async list(): Promise<Marker[]> {
    return runRead(async () => (await this.provider.open()).getAll('markers'))
  }

  async listByMap(mapId: string): Promise<Marker[]> {
    return runRead(async () =>
      (await this.provider.open()).getAllFromIndex('markers', 'mapId', mapId),
    )
  }

  async update(id: string, patch: MarkerPatch): Promise<Marker> {
    return runWrite(this.provider, ['markers'], async (transaction) => {
      const store = transaction.objectStore('markers')
      const current = await required(await store.get(id), ENTITY_NAMES.marker, id)
      const updated = { ...current, ...patch }
      await store.put(updated)
      return updated
    })
  }

  async delete(id: string): Promise<void> {
    return runWrite(this.provider, ['markers'], async (transaction) => {
      const store = transaction.objectStore('markers')
      await required(await store.get(id), ENTITY_NAMES.marker, id)
      await store.delete(id)
    })
  }
}

export class ImageRepository {
  private readonly provider: DatabaseProvider

  constructor(provider: DatabaseProvider) {
    this.provider = provider
  }

  async create(image: Image): Promise<Image> {
    return runWrite(this.provider, ['images'], async (transaction) => {
      await transaction.objectStore('images').add(image)
      return image
    })
  }

  async get(id: string): Promise<Image | undefined> {
    return runRead(async () => (await this.provider.open()).get('images', id))
  }

  async list(): Promise<Image[]> {
    return runRead(async () => (await this.provider.open()).getAll('images'))
  }

  async update(id: string, patch: ImagePatch): Promise<Image> {
    return runWrite(this.provider, ['images'], async (transaction) => {
      const store = transaction.objectStore('images')
      const current = await required(await store.get(id), ENTITY_NAMES.image, id)
      const updated = { ...current, ...patch }
      await store.put(updated)
      return updated
    })
  }

  async delete(id: string): Promise<void> {
    return runWrite(this.provider, ['images'], async (transaction) => {
      const store = transaction.objectStore('images')
      await required(await store.get(id), ENTITY_NAMES.image, id)
      await store.delete(id)
    })
  }
}

export type Repositories = ReturnType<typeof createRepositories>

export function createRepositories(provider: DatabaseProvider = new DatabaseManager()) {
  return {
    events: new EventRepository(provider),
    circles: new CircleRepository(provider),
    items: new ItemRepository(provider),
    maps: new VenueMapRepository(provider),
    markers: new MarkerRepository(provider),
    images: new ImageRepository(provider),
  }
}
