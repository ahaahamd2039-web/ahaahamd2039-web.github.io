import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'

import { BackupFormatError, type BackupData } from '../domain'
import { DatabaseManager, IndexedDbBackupStore } from '../repository'
import { createFixedClock } from '../test/dependencies'
import { BackupService, buildCircleListCsv, parseBackup } from './backup-service'

const sample = (): BackupData => ({
  events: [
    { id: 'e2', name: 'C109', eventDate: '2026-12-29', venueName: '東京ビッグサイト', memo: '', createdAt: '', updatedAt: '' },
    { id: 'e1', name: 'C107', eventDate: '2025-12-30', venueName: '', memo: '', createdAt: '', updatedAt: '' },
  ],
  circles: [
    { id: 'c1', eventId: 'e2', name: 'サークルB', spaceNumber: '東A-01a', priority: 'high', manualOrder: 1, memo: '', referenceUrl: '', imageId: 'img1', thumbnailImageId: null },
    { id: 'c2', eventId: 'e1', name: '=危険な名前', spaceNumber: '西1', priority: 'low', manualOrder: 0, memo: '改行\nあり', referenceUrl: '', imageId: null, thumbnailImageId: null },
  ],
  items: [
    { id: 'i1', circleId: 'c1', name: '新刊', plannedUnitPrice: 500, desiredQuantity: 2, memo: '', imageId: null, status: 'unprocessed', actualUnitPrice: null, purchasedQuantity: null },
  ],
  maps: [{ id: 'm1', eventId: 'e2', name: '東館', imageId: 'img1', order: 0 }],
  markers: [{ id: 'k1', mapId: 'm1', circleId: 'c1', xRatio: 0.5, yRatio: 0.25 }],
  images: [{ id: 'img1', data: new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/png' }), mimeType: 'image/png', width: 10, height: 20 }],
})

const memoryStore = (initial: BackupData) => {
  let current = initial
  return {
    readAll: async () => current,
    mergeAll: async (data: BackupData) => { current = data },
    get: () => current,
  }
}

describe('BackupService', () => {
  it('書き出したファイルを読み込むと、画像を含めて同じ内容に戻る', async () => {
    const service = new BackupService(memoryStore(sample()), createFixedClock('2026-12-26T10:20:00Z'))
    const file = await service.exportBackup()

    expect(file.filename).toMatch(/^sokubaikai-note-backup-\d{8}-\d{4}\.json$/)
    expect(file.summary).toEqual({ events: 2, circles: 2, items: 1, maps: 1, markers: 1, images: 1 })

    const parsed = parseBackup(file.text)
    expect(parsed.data.circles).toEqual(sample().circles)
    expect(parsed.data.markers).toEqual(sample().markers)
    const bytes = new Uint8Array(await parsed.data.images[0].data.arrayBuffer())
    expect(Array.from(bytes)).toEqual([1, 2, 3, 250])
    expect(parsed.data.images[0].data.type).toBe('image/png')
  })

  it('別のアプリのJSONや壊れたファイルは取り込まない', () => {
    expect(() => parseBackup('not json')).toThrow(BackupFormatError)
    expect(() => parseBackup('{"format":"other"}')).toThrow(BackupFormatError)
    expect(() => parseBackup(JSON.stringify({ format: 'sokubaikai-note-backup', version: 99, data: {} }))).toThrow(/新しい版/)
    expect(() =>
      parseBackup(JSON.stringify({ format: 'sokubaikai-note-backup', version: 1, data: { events: [{ id: 'x' }], circles: [], items: [], maps: [], markers: [], images: [] } })),
    ).toThrow(/name/)
  })

  it('旧形式のサークルは thumbnailImageId を null に補う', () => {
    const text = JSON.stringify({
      format: 'sokubaikai-note-backup', version: 1, exportedAt: '',
      data: { events: [], circles: [{ id: 'c', eventId: 'e', name: 'n' }], items: [], maps: [], markers: [], images: [] },
    })
    expect(parseBackup(text).data.circles[0]).toMatchObject({ imageId: null, thumbnailImageId: null })
  })
})

describe('buildCircleListCsv', () => {
  it('開催日順に並び、数式インジェクションと改行をエスケープする', () => {
    const csv = buildCircleListCsv(sample())
    expect(csv.startsWith('\uFEFF開催日,イベント名')).toBe(true)
    const lines = csv.slice(1).split('\r\n')
    expect(lines[1]).toMatch(/^2025-12-30,C107,,西1,'=危険な名前,低,,0,"改行\nあり",$/)
    expect(lines[2]).toBe('2026-12-29,C109,東京ビッグサイト,東A-01a,サークルB,高,新刊×2(¥500),1000,,')
  })
})

describe('IndexedDbBackupStore', () => {
  it('取り込みは既存データを消さず、同じIDだけ上書きする', async () => {
    const manager = new DatabaseManager(`backup-test-${Math.random()}`)
    const store = new IndexedDbBackupStore(() => manager.open())
    const database = await manager.open()
    await database.put('events', { id: 'keep', name: '残る', eventDate: '2026-01-01', venueName: '', memo: '', createdAt: '', updatedAt: '' })
    await database.put('events', { id: 'e1', name: '古い名前', eventDate: '2025-12-30', venueName: '', memo: '', createdAt: '', updatedAt: '' })

    await store.mergeAll(sample())
    const all = await store.readAll()

    expect(all.events.map((event) => event.name).sort()).toEqual(['C107', 'C109', '残る'])
    expect(all.circles).toHaveLength(2)
    expect(all.markers).toHaveLength(1)
    expect(all.images).toHaveLength(1)
    await manager.close()
  })
})
