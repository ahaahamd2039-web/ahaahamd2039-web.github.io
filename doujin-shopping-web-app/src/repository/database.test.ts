// @vitest-environment node

import 'fake-indexeddb/auto'

import { deleteDB } from 'idb'
import { afterEach, describe, expect, it } from 'vitest'

import type { Event, Image } from '../domain'
import {
  DATABASE_VERSION,
  DatabaseManager,
  type DatabaseStoreName,
  type ShoppingDatabase,
} from './database'

let testNumber = 0
const openedDatabases: Array<{
  name: string
  manager: DatabaseManager
}> = []

function createManager(): DatabaseManager {
  testNumber += 1
  const name = `doujin-shopping-test-${testNumber}`
  const manager = new DatabaseManager(name)
  openedDatabases.push({ name, manager })
  return manager
}

async function createVersionOneDatabase(
  name: string,
  event: Event,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = () => {
      const events = request.result.createObjectStore('events', {
        keyPath: 'id',
      })
      events.add(event)
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      request.result.close()
      resolve()
    }
  })
}

/** サムネイル導入前（版2）のサークルレコードを持つDBを作る。 */
async function createVersionTwoDatabase(
  name: string,
  circles: Array<Record<string, unknown>>,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, 2)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('circles', { keyPath: 'id' })
      store.createIndex('eventId', 'eventId')
      store.createIndex('eventId-manualOrder', ['eventId', 'manualOrder'])
      for (const circle of circles) store.add(circle)
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      request.result.close()
      resolve()
    }
  })
}

function indexNames(
  database: ShoppingDatabase,
  storeName: DatabaseStoreName,
): string[] {
  const transaction = database.transaction(storeName)
  return [...transaction.objectStore(storeName).indexNames]
}

afterEach(async () => {
  await Promise.all(
    openedDatabases.map(async ({ name, manager }) => {
      await manager.close()
      await deleteDB(name)
    }),
  )
  openedDatabases.length = 0
})

describe('DatabaseManager', () => {
  it('全ストアと必要なインデックスを作成する', async () => {
    const database = await createManager().open()

    expect([...database.objectStoreNames]).toEqual([
      'circles',
      'events',
      'images',
      'items',
      'maps',
      'markers',
      'metadata',
    ])
    expect(indexNames(database, 'events')).toEqual(['eventDate'])
    expect(indexNames(database, 'circles')).toEqual([
      'eventId',
      'eventId-manualOrder',
    ])
    expect(indexNames(database, 'items')).toEqual(['circleId', 'status'])
    expect(indexNames(database, 'maps')).toEqual([
      'eventId',
      'eventId-order',
    ])
    expect(indexNames(database, 'markers')).toEqual(['circleId', 'mapId'])

    const circleIndex = database
      .transaction('markers')
      .objectStore('markers')
      .index('circleId')
    expect(circleIndex.unique).toBe(true)

    await expect(database.get('metadata', 'schemaVersion')).resolves.toEqual({
      key: 'schemaVersion',
      value: DATABASE_VERSION,
    })
  })

  it('旧版の既存データを残して不足するスキーマを前方移行する', async () => {
    const manager = createManager()
    const existingEvent: Event = {
      id: 'event-existing',
      name: '既存イベント',
      eventDate: '2027-01-10',
      venueName: '会場',
      memo: '移行前データ',
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    }
    await createVersionOneDatabase(manager.name, existingEvent)

    const database = await manager.open()

    expect(database.version).toBe(DATABASE_VERSION)
    await expect(database.get('events', existingEvent.id)).resolves.toEqual(
      existingEvent,
    )
    expect([...database.objectStoreNames]).toContain('images')
    expect(indexNames(database, 'events')).toContain('eventDate')
    await expect(
      database.get('metadata', `migration:${DATABASE_VERSION}`),
    ).resolves.toEqual({
      key: `migration:${DATABASE_VERSION}`,
      value: 'completed',
    })
  })

  it('版2のサークルを削除せず、thumbnailImageIdをnullとして前方移行する', async () => {
    const manager = createManager()
    const legacyCircle = {
      id: 'circle-legacy',
      eventId: 'event-1',
      name: '旧サークル',
      spaceNumber: 'A-01',
      priority: 'normal',
      manualOrder: 0,
      memo: '移行前',
      referenceUrl: '',
      imageId: 'image-legacy',
    }
    await createVersionTwoDatabase(manager.name, [legacyCircle])

    const database = await manager.open()

    expect(database.version).toBe(DATABASE_VERSION)
    await expect(database.get('circles', legacyCircle.id)).resolves.toEqual({
      ...legacyCircle,
      thumbnailImageId: null,
    })
    await expect(database.get('metadata', 'schemaVersion')).resolves.toEqual({
      key: 'schemaVersion',
      value: DATABASE_VERSION,
    })
  })

  it('接続を閉じて再度開いても保存データを復元する', async () => {
    const manager = createManager()
    const firstConnection = await manager.open()
    const event: Event = {
      id: 'event-reopen',
      name: '再接続イベント',
      eventDate: '2027-02-01',
      venueName: '',
      memo: '',
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    }
    await firstConnection.put('events', event)

    const reopenedConnection = await manager.reopen()

    expect(reopenedConnection).not.toBe(firstConnection)
    await expect(reopenedConnection.get('events', event.id)).resolves.toEqual(
      event,
    )
  })

  it('画像Blobと寸法をそのまま保存して復元する', async () => {
    const database = await createManager().open()
    const image: Image = {
      id: 'image-1',
      data: new Blob(['画像データ'], { type: 'image/png' }),
      mimeType: 'image/png',
      width: 640,
      height: 480,
    }

    await database.put('images', image)
    const restored = await database.get('images', image.id)

    expect(restored).toBeDefined()
    expect(restored?.mimeType).toBe('image/png')
    expect(restored?.width).toBe(640)
    expect(restored?.height).toBe(480)
    await expect(restored!.data.text()).resolves.toBe('画像データ')
  })
})
