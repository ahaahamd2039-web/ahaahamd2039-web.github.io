import type { CircleRecord, Image } from '../domain'

/** サークル画像の読み取りに必要な最小の画像リポジトリ境界。 */
export interface CircleImageReader {
  get(imageId: string): Promise<Image | undefined>
}

/** サークルIDをキーにした、サムネイル画像の一覧。 */
export type CircleThumbnails = Readonly<Record<string, Image>>

/**
 * 一覧表示に使うサムネイルだけをまとめて読み込む。
 * 拡大画像は大きいため、ここでは読み込まない。
 * 参照先が見つからない場合は未登録として扱い、画面全体を失敗させない。
 */
export async function loadCircleThumbnails(
  circles: readonly CircleRecord[],
  images: CircleImageReader,
): Promise<CircleThumbnails> {
  const entries = await Promise.all(
    circles.map(async (circle) => {
      const imageId = circle.thumbnailImageId
      const image = imageId ? await images.get(imageId) : undefined
      return [circle.id, image] as const
    }),
  )
  const thumbnails: Record<string, Image> = {}
  for (const [circleId, image] of entries) {
    if (image) thumbnails[circleId] = image
  }
  return thumbnails
}

/** 拡大表示用の画像を読み込む。未登録または参照先がない場合は undefined を返す。 */
export async function loadCircleImage(
  circle: CircleRecord,
  images: CircleImageReader,
): Promise<Image | undefined> {
  return circle.imageId ? images.get(circle.imageId) : undefined
}
