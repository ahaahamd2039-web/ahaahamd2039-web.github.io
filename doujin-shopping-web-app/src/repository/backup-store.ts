import type { BackupData } from '../domain'
import { openDatabase, type ShoppingDatabase } from './database'

/** バックアップ用に、全ストアを一括で読み書きする。 */
export class IndexedDbBackupStore {
  private readonly open: () => Promise<ShoppingDatabase>

  constructor(open: () => Promise<ShoppingDatabase> = openDatabase) {
    this.open = open
  }

  async readAll(): Promise<BackupData> {
    const database = await this.open()
    const transaction = database.transaction(
      ['events', 'circles', 'items', 'maps', 'markers', 'images'],
      'readonly',
    )
    const [events, circles, items, maps, markers, images] = await Promise.all([
      transaction.objectStore('events').getAll(),
      transaction.objectStore('circles').getAll(),
      transaction.objectStore('items').getAll(),
      transaction.objectStore('maps').getAll(),
      transaction.objectStore('markers').getAll(),
      transaction.objectStore('images').getAll(),
    ])
    await transaction.done
    return { events, circles, items, maps, markers, images }
  }

  /**
   * 同じIDのデータは上書きし、ファイルに無い既存データは削除しない。
   * 1つのトランザクションで行うため、途中で失敗した場合は何も変更されない。
   */
  async mergeAll(data: BackupData): Promise<void> {
    const database = await this.open()
    const transaction = database.transaction(
      ['events', 'circles', 'items', 'maps', 'markers', 'images'],
      'readwrite',
    )
    const writes: Promise<unknown>[] = []
    for (const record of data.events) writes.push(transaction.objectStore('events').put(record))
    for (const record of data.images) writes.push(transaction.objectStore('images').put(record))
    for (const record of data.circles) writes.push(transaction.objectStore('circles').put(record))
    for (const record of data.items) writes.push(transaction.objectStore('items').put(record))
    for (const record of data.maps) writes.push(transaction.objectStore('maps').put(record))
    for (const record of data.markers) writes.push(transaction.objectStore('markers').put(record))
    await Promise.all([...writes, transaction.done])
  }
}
