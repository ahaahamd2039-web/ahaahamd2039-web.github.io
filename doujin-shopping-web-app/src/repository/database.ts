import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPTransaction,
  type StoreNames,
} from 'idb'

import type {
  Circle,
  Event,
  Image,
  Item,
  Marker,
  VenueMap,
} from '../domain'

export const DATABASE_NAME = 'doujin-shopping-db'
export const DATABASE_VERSION = 2

export type MetadataRecord = {
  key: string
  value: unknown
}

export interface ShoppingDatabaseSchema extends DBSchema {
  events: {
    key: string
    value: Event
    indexes: {
      eventDate: string
    }
  }
  circles: {
    key: string
    value: Circle
    indexes: {
      eventId: string
      'eventId-manualOrder': [string, number]
    }
  }
  items: {
    key: string
    value: Item
    indexes: {
      circleId: string
      status: string
    }
  }
  maps: {
    key: string
    value: VenueMap
    indexes: {
      eventId: string
      'eventId-order': [string, number]
    }
  }
  markers: {
    key: string
    value: Marker
    indexes: {
      mapId: string
      circleId: string
    }
  }
  images: {
    key: string
    value: Image
  }
  metadata: {
    key: string
    value: MetadataRecord
  }
}

export type ShoppingDatabase = IDBPDatabase<ShoppingDatabaseSchema>
export type DatabaseStoreName = StoreNames<ShoppingDatabaseSchema>
type UpgradeTransaction = IDBPTransaction<
  ShoppingDatabaseSchema,
  DatabaseStoreName[],
  'versionchange'
>

/**
 * 既存ストアを削除せず、不足しているストアとインデックスだけを追加する。
 * 新しい版を追加するときも、この方針を維持して前方移行する。
 */
function ensureSchema(
  database: ShoppingDatabase,
  transaction: UpgradeTransaction,
): void {
  const events = database.objectStoreNames.contains('events')
    ? transaction.objectStore('events')
    : database.createObjectStore('events', { keyPath: 'id' })
  if (!events.indexNames.contains('eventDate')) {
    events.createIndex('eventDate', 'eventDate')
  }

  const circles = database.objectStoreNames.contains('circles')
    ? transaction.objectStore('circles')
    : database.createObjectStore('circles', { keyPath: 'id' })
  if (!circles.indexNames.contains('eventId')) {
    circles.createIndex('eventId', 'eventId')
  }
  if (!circles.indexNames.contains('eventId-manualOrder')) {
    circles.createIndex('eventId-manualOrder', ['eventId', 'manualOrder'])
  }

  const items = database.objectStoreNames.contains('items')
    ? transaction.objectStore('items')
    : database.createObjectStore('items', { keyPath: 'id' })
  if (!items.indexNames.contains('circleId')) {
    items.createIndex('circleId', 'circleId')
  }
  if (!items.indexNames.contains('status')) {
    items.createIndex('status', 'status')
  }

  const maps = database.objectStoreNames.contains('maps')
    ? transaction.objectStore('maps')
    : database.createObjectStore('maps', { keyPath: 'id' })
  if (!maps.indexNames.contains('eventId')) {
    maps.createIndex('eventId', 'eventId')
  }
  if (!maps.indexNames.contains('eventId-order')) {
    maps.createIndex('eventId-order', ['eventId', 'order'])
  }

  const markers = database.objectStoreNames.contains('markers')
    ? transaction.objectStore('markers')
    : database.createObjectStore('markers', { keyPath: 'id' })
  if (!markers.indexNames.contains('mapId')) {
    markers.createIndex('mapId', 'mapId')
  }
  if (!markers.indexNames.contains('circleId')) {
    markers.createIndex('circleId', 'circleId', { unique: true })
  }

  if (!database.objectStoreNames.contains('images')) {
    database.createObjectStore('images', { keyPath: 'id' })
  }
  if (!database.objectStoreNames.contains('metadata')) {
    database.createObjectStore('metadata', { keyPath: 'key' })
  }
}

function upgradeDatabase(
  database: ShoppingDatabase,
  oldVersion: number,
  transaction: UpgradeTransaction,
): void {
  // 各移行は追加だけを行う。既存ストアやレコードは削除しない。
  if (oldVersion < 1) {
    ensureSchema(database, transaction)
  }
  if (oldVersion < 2) {
    ensureSchema(database, transaction)
  }

  void transaction.objectStore('metadata').put({
    key: 'schemaVersion',
    value: DATABASE_VERSION,
  })
  void transaction.objectStore('metadata').put({
    key: `migration:${DATABASE_VERSION}`,
    value: 'completed',
  })
}

/** IndexedDB接続の開始、終了、再接続を一か所で管理する。 */
export class DatabaseManager {
  readonly name: string
  private connection: ShoppingDatabase | null = null
  private opening: Promise<ShoppingDatabase> | null = null

  constructor(name = DATABASE_NAME) {
    this.name = name
  }

  async open(): Promise<ShoppingDatabase> {
    if (this.connection) {
      return this.connection
    }
    if (this.opening) {
      return this.opening
    }

    let openedDatabase: ShoppingDatabase | null = null
    const opening = openDB<ShoppingDatabaseSchema>(
      this.name,
      DATABASE_VERSION,
      {
        upgrade: (database, oldVersion, _newVersion, transaction) => {
          upgradeDatabase(database, oldVersion, transaction)
        },
        blocking: () => {
          openedDatabase?.close()
          if (this.connection === openedDatabase) {
            this.connection = null
          }
        },
        terminated: () => {
          if (this.connection === openedDatabase) {
            this.connection = null
          }
        },
      },
    )
      .then((database) => {
        openedDatabase = database
        this.connection = database
        return database
      })
      .finally(() => {
        if (this.opening === opening) {
          this.opening = null
        }
      })

    this.opening = opening
    return opening
  }

  async close(): Promise<void> {
    const database = this.connection ?? (await this.opening)
    database?.close()
    if (this.connection === database) {
      this.connection = null
    }
  }

  async reopen(): Promise<ShoppingDatabase> {
    await this.close()
    return this.open()
  }
}

const defaultManager = new DatabaseManager()

export function openDatabase(): Promise<ShoppingDatabase> {
  return defaultManager.open()
}

export function closeDatabase(): Promise<void> {
  return defaultManager.close()
}

export function reopenDatabase(): Promise<ShoppingDatabase> {
  return defaultManager.reopen()
}
