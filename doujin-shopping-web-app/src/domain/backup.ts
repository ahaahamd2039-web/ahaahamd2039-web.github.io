import type { Circle, Event, Image, Item, Marker, VenueMap } from './models'

/** バックアップ・復元の対象となる全データ。 */
export type BackupData = {
  events: Event[]
  circles: Circle[]
  items: Item[]
  maps: VenueMap[]
  markers: Marker[]
  images: Image[]
}

/** 件数の要約。確認ダイアログや完了メッセージに使う。 */
export type BackupSummary = {
  events: number
  circles: number
  items: number
  maps: number
  markers: number
  images: number
}

/** バックアップファイルが読み取れない、または対応外のときに投げる。 */
export class BackupFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BackupFormatError'
  }
}
