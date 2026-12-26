import {
  BackupFormatError,
  SUPPORTED_IMAGE_MIME_TYPES,
  type BackupData,
  type BackupSummary,
  type Image,
  type SupportedImageMimeType,
} from '../domain'
import { systemClock, type Clock } from './dependencies'

export const BACKUP_FORMAT = 'sokubaikai-note-backup'
export const BACKUP_VERSION = 1

export interface BackupStorePort {
  readAll(): Promise<BackupData>
  mergeAll(data: BackupData): Promise<void>
}

type SerializedImage = {
  id: string
  mimeType: SupportedImageMimeType
  width: number
  height: number
  base64: string
}

type BackupFile = {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  data: Omit<BackupData, 'images'> & { images: SerializedImage[] }
}

export type ParsedBackup = {
  data: BackupData
  summary: BackupSummary
  exportedAt: string
}

export type ExportedFile = {
  filename: string
  text: string
  mimeType: string
}

// ─── Blob と Base64 の相互変換 ─────────────────────
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('画像の読み出しに失敗しました。'))
    reader.onload = () => {
      const result = String(reader.result)
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.readAsDataURL(blob)
  })
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new Blob([bytes], { type: mimeType })
}

// ─── 検証 ─────────────────────────────────────────
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function readList(
  source: Record<string, unknown>,
  key: string,
  requiredStrings: readonly string[],
): Record<string, unknown>[] {
  const list = source[key]
  if (!Array.isArray(list)) {
    throw new BackupFormatError(`バックアップファイルに「${key}」のデータがありません。`)
  }
  list.forEach((entry, index) => {
    if (!isRecord(entry)) {
      throw new BackupFormatError(`「${key}」の ${index + 1} 件目が不正です。`)
    }
    for (const field of requiredStrings) {
      if (typeof entry[field] !== 'string') {
        throw new BackupFormatError(
          `「${key}」の ${index + 1} 件目に「${field}」がありません。`,
        )
      }
    }
  })
  return list as Record<string, unknown>[]
}

export function summarize(data: BackupData): BackupSummary {
  return {
    events: data.events.length,
    circles: data.circles.length,
    items: data.items.length,
    maps: data.maps.length,
    markers: data.markers.length,
    images: data.images.length,
  }
}

/** バックアップファイルの本文を検証して読み込む。書き込みはしない。 */
export function parseBackup(text: string): ParsedBackup {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new BackupFormatError('JSONとして読み取れません。即売会ノートのバックアップファイルを選んでください。')
  }
  if (!isRecord(json) || json.format !== BACKUP_FORMAT) {
    throw new BackupFormatError('即売会ノートのバックアップファイルではありません。')
  }
  if (typeof json.version !== 'number' || json.version > BACKUP_VERSION) {
    throw new BackupFormatError(
      'このバックアップは新しい版で作成されています。アプリを最新にしてから読み込んでください。',
    )
  }
  if (!isRecord(json.data)) {
    throw new BackupFormatError('バックアップファイルにデータがありません。')
  }
  const source = json.data

  const events = readList(source, 'events', ['id', 'name', 'eventDate'])
  const circles = readList(source, 'circles', ['id', 'eventId', 'name'])
  const items = readList(source, 'items', ['id', 'circleId', 'name'])
  const maps = readList(source, 'maps', ['id', 'eventId', 'imageId'])
  const markers = readList(source, 'markers', ['id', 'mapId', 'circleId'])
  const imageEntries = readList(source, 'images', ['id', 'mimeType', 'base64'])

  const images: Image[] = imageEntries.map((entry, index) => {
    const mimeType = entry.mimeType as SupportedImageMimeType
    if (!SUPPORTED_IMAGE_MIME_TYPES.includes(mimeType)) {
      throw new BackupFormatError(`画像の ${index + 1} 件目の形式に対応していません。`)
    }
    if (typeof entry.width !== 'number' || typeof entry.height !== 'number') {
      throw new BackupFormatError(`画像の ${index + 1} 件目にサイズがありません。`)
    }
    try {
      return {
        id: entry.id as string,
        mimeType,
        width: entry.width,
        height: entry.height,
        data: base64ToBlob(entry.base64 as string, mimeType),
      }
    } catch {
      throw new BackupFormatError(`画像の ${index + 1} 件目を読み取れません。`)
    }
  })

  const data: BackupData = {
    events: events as unknown as BackupData['events'],
    // 旧データで欠落しうる項目は null に正規化する。
    circles: circles.map((circle) => ({
      ...circle,
      imageId: circle.imageId ?? null,
      thumbnailImageId: circle.thumbnailImageId ?? null,
    })) as unknown as BackupData['circles'],
    items: items.map((item) => ({
      ...item,
      imageId: item.imageId ?? null,
    })) as unknown as BackupData['items'],
    maps: maps as unknown as BackupData['maps'],
    markers: markers as unknown as BackupData['markers'],
    images,
  }
  return {
    data,
    summary: summarize(data),
    exportedAt: typeof json.exportedAt === 'string' ? json.exportedAt : '',
  }
}

// ─── CSV ─────────────────────────────────────────
const PRIORITY_LABELS: Record<string, string> = {
  high: '高',
  normal: '中',
  low: '低',
}

/** CSV用に値をエスケープする。表計算ソフトで数式として実行されないよう先頭記号を無効化する。 */
function csvCell(value: string | number): string {
  let text = String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** 開催日ごとのサークルリストをCSV（Excel向けBOM付きUTF-8）にする。 */
export function buildCircleListCsv(data: BackupData): string {
  const events = [...data.events].sort(
    (a, b) => a.eventDate.localeCompare(b.eventDate) || a.name.localeCompare(b.name, 'ja'),
  )
  const header = ['開催日', 'イベント名', '会場', 'スペース', 'サークル名', '優先度', '頒布物', '予定金額', 'メモ', 'URL']
  const rows: string[] = [header.map(csvCell).join(',')]

  for (const event of events) {
    const circles = data.circles
      .filter((circle) => circle.eventId === event.id)
      .sort((a, b) => a.manualOrder - b.manualOrder || a.name.localeCompare(b.name, 'ja'))
    for (const circle of circles) {
      const items = data.items.filter((item) => item.circleId === circle.id)
      const itemText = items
        .map((item) => `${item.name}×${item.desiredQuantity}(¥${item.plannedUnitPrice})`)
        .join(' / ')
      const total = items.reduce(
        (sum, item) => sum + item.plannedUnitPrice * item.desiredQuantity,
        0,
      )
      rows.push(
        [
          event.eventDate,
          event.name,
          event.venueName,
          circle.spaceNumber,
          circle.name,
          PRIORITY_LABELS[circle.priority] ?? circle.priority,
          itemText,
          total,
          circle.memo,
          circle.referenceUrl,
        ]
          .map(csvCell)
          .join(','),
      )
    }
  }
  return `\uFEFF${rows.join('\r\n')}\r\n`
}

// ─── サービス ─────────────────────────────────────
export class BackupService {
  private readonly store: BackupStorePort
  private readonly clock: Clock

  constructor(store: BackupStorePort, clock: Clock = systemClock) {
    this.store = store
    this.clock = clock
  }

  private stamp(): string {
    const now = this.clock.now()
    const pad = (value: number) => String(value).padStart(2, '0')
    return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
  }

  /** 全データを画像込みのJSONにする。 */
  async exportBackup(): Promise<ExportedFile & { summary: BackupSummary }> {
    const data = await this.store.readAll()
    const images: SerializedImage[] = await Promise.all(
      data.images.map(async (image) => ({
        id: image.id,
        mimeType: image.mimeType,
        width: image.width,
        height: image.height,
        base64: await blobToBase64(image.data),
      })),
    )
    const file: BackupFile = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: this.clock.now().toISOString(),
      data: { ...data, images },
    }
    return {
      filename: `sokubaikai-note-backup-${this.stamp()}.json`,
      text: JSON.stringify(file),
      mimeType: 'application/json',
      summary: summarize(data),
    }
  }

  /** 日ごとのサークルリストをCSVにする。 */
  async exportCircleList(): Promise<ExportedFile> {
    const data = await this.store.readAll()
    return {
      filename: `sokubaikai-note-circles-${this.stamp()}.csv`,
      text: buildCircleListCsv(data),
      mimeType: 'text/csv;charset=utf-8',
    }
  }

  /** ファイルを検証するだけで、保存はしない。 */
  parse(text: string): ParsedBackup {
    return parseBackup(text)
  }

  /** 同じIDは上書き、既存の他データは残して取り込む。 */
  async restore(parsed: ParsedBackup): Promise<void> {
    await this.store.mergeAll(parsed.data)
  }
}
