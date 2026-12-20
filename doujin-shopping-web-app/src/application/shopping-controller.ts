import {
  NotFoundError,
  ValidationError,
  plannedAmount,
  plannedTotal,
  sortCircles,
  validateCircleInput,
  validateCirclePatch,
  validateItemInput,
  validateItemPatch,
  type CircleInput,
  type CircleOrder,
  type CirclePatch,
  type CircleRecord,
  type EventRecord,
  type Image,
  type ImageInput,
  type ItemInput,
  type ItemPatch,
  type ItemRecord,
} from '../domain'
import {
  loadCircleImage,
  loadCircleThumbnails,
  type CircleImageReader,
  type CircleThumbnails,
} from './circle-images'
import type { ApplicationDependencies } from './dependencies'
import { BrowserImageService, type ImageService } from './image-service'

/** ShoppingControllerが利用するイベント読み取り境界。 */
export interface ShoppingEventRepository {
  get(eventId: string): Promise<EventRecord | undefined>
}

/** ShoppingControllerが利用するサークル永続化境界。 */
export interface ShoppingCircleRepository {
  get(circleId: string): Promise<CircleRecord | undefined>
  listByEvent(eventId: string): Promise<CircleRecord[]>
  create(circle: CircleRecord): Promise<CircleRecord>
  createWithImages(
    circle: CircleRecord,
    images: readonly Image[],
  ): Promise<CircleRecord>
  update(
    circleId: string,
    patch: CirclePatch,
    newImages?: readonly Image[],
  ): Promise<CircleRecord>
  reorder(eventId: string, orderedCircleIds: readonly string[]): Promise<CircleRecord[]>
  delete(circleId: string): Promise<void>
}

/** ShoppingControllerが利用する頒布物永続化境界。 */
export interface ShoppingItemRepository {
  listByCircle(circleId: string): Promise<ItemRecord[]>
  create(item: ItemRecord): Promise<ItemRecord>
  update(itemId: string, patch: ItemPatch): Promise<ItemRecord>
  delete(itemId: string): Promise<void>
}

export interface ShoppingRepositories {
  readonly events: ShoppingEventRepository
  readonly circles: ShoppingCircleRepository
  readonly items: ShoppingItemRepository
  readonly images: CircleImageReader
}

/** サークル保存時に選択された画像ファイル。未指定の画像は既存のまま維持する。 */
export interface CircleImageFiles {
  /** 拡大表示用の画像。 */
  readonly image?: File
  /** 一覧表示用のサムネイル画像。 */
  readonly thumbnail?: File
}

/** 頒布物と、その予定金額をまとめた表示用データ。 */
export interface ShoppingItemView {
  readonly item: ItemRecord
  readonly plannedAmount: number
}

/** サークル配下の頒布物と小計をまとめた表示用データ。 */
export interface ShoppingCircleView {
  readonly circle: CircleRecord
  readonly items: ShoppingItemView[]
  readonly plannedTotal: number
}

/** イベントの買い物リスト表示に必要なデータ。 */
export interface ShoppingListView {
  readonly eventId: string
  readonly circles: ShoppingCircleView[]
  readonly plannedTotal: number
  /** サークルIDごとのサムネイル。未登録のサークルは含まれない。 */
  readonly thumbnails: CircleThumbnails
}

/**
 * サークルと頒布物の作成・編集・削除、および買い物リスト取得を調整する。
 * 入力検証と親データ確認を完了してから書き込みを開始する。
 */
export class ShoppingController {
  private readonly dependencies: ApplicationDependencies<ShoppingRepositories>
  private readonly imageService: ImageService

  constructor(
    dependencies: ApplicationDependencies<ShoppingRepositories>,
    imageService: ImageService = new BrowserImageService(),
  ) {
    this.dependencies = dependencies
    this.imageService = imageService
  }

  async getShoppingList(
    eventId: string,
    order: CircleOrder,
  ): Promise<ShoppingListView> {
    await this.requireEvent(eventId)

    const circles = sortCircles(
      await this.dependencies.repositories.circles.listByEvent(eventId),
      order,
    )
    const circleViews = await Promise.all(
      circles.map(async (circle): Promise<ShoppingCircleView> => {
        const items = await this.dependencies.repositories.items.listByCircle(
          circle.id,
        )

        return {
          circle,
          items: items.map((item) => ({
            item,
            plannedAmount: plannedAmount(item),
          })),
          plannedTotal: plannedTotal(items),
        }
      }),
    )
    const allItems = circleViews.flatMap((circle) =>
      circle.items.map(({ item }) => item),
    )

    return {
      eventId,
      circles: circleViews,
      plannedTotal: plannedTotal(allItems),
      thumbnails: await loadCircleThumbnails(
        circles,
        this.dependencies.repositories.images,
      ),
    }
  }

  /** 拡大表示用のサークル画像を読み込む。未登録の場合は undefined を返す。 */
  async getCircleImage(circleId: string): Promise<Image | undefined> {
    const circle = await this.requireCircle(circleId)
    return loadCircleImage(circle, this.dependencies.repositories.images)
  }

  async createCircle(
    eventId: string,
    input: CircleInput,
    files: CircleImageFiles = {},
  ): Promise<CircleRecord> {
    const validatedInput = validateCircleInput(input)
    await this.requireEvent(eventId)

    // 実デコードに成功するまで永続化を開始しない。
    const decoded = await this.decodeCircleImages(files)
    const circle: CircleRecord = {
      ...validatedInput,
      id: '',
      eventId,
      imageId: validatedInput.imageId,
      thumbnailImageId: validatedInput.thumbnailImageId,
    }
    const newImages: Image[] = []
    if (decoded.image) {
      circle.imageId = this.dependencies.uuidGenerator.generate()
      newImages.push({ id: circle.imageId, ...decoded.image })
    }
    if (decoded.thumbnail) {
      circle.thumbnailImageId = this.dependencies.uuidGenerator.generate()
      newImages.push({ id: circle.thumbnailImageId, ...decoded.thumbnail })
    }
    circle.id = this.dependencies.uuidGenerator.generate()

    if (newImages.length === 0) {
      return this.dependencies.repositories.circles.create(circle)
    }
    return this.dependencies.repositories.circles.createWithImages(
      circle,
      newImages,
    )
  }

  /**
   * サークルを更新する。画像ファイルは実デコードに成功した場合だけ保存し、
   * 失敗時は既存データを変更しない。thumbnailImageId に null を渡すとサムネイルを削除する。
   */
  async updateCircle(
    circleId: string,
    patch: CirclePatch,
    files: CircleImageFiles = {},
  ): Promise<CircleRecord> {
    const validatedPatch = validateCirclePatch(patch)
    const decoded = await this.decodeCircleImages(files)
    const finalPatch: CirclePatch = { ...validatedPatch }
    const newImages: Image[] = []
    if (decoded.image) {
      const id = this.dependencies.uuidGenerator.generate()
      finalPatch.imageId = id
      newImages.push({ id, ...decoded.image })
    }
    if (decoded.thumbnail) {
      const id = this.dependencies.uuidGenerator.generate()
      finalPatch.thumbnailImageId = id
      newImages.push({ id, ...decoded.thumbnail })
    }
    return this.dependencies.repositories.circles.update(
      circleId,
      finalPatch,
      newImages,
    )
  }
  /** 指定イベント内の全サークルを、渡された識別子の順で永続化する。 */
  async reorderCircles(
    eventId: string,
    orderedCircleIds: readonly string[],
  ): Promise<CircleRecord[]> {
    await this.requireEvent(eventId)
    const circles = await this.dependencies.repositories.circles.listByEvent(
      eventId,
    )
    const currentIds = new Set(circles.map(({ id }) => id))
    const orderedIds = new Set(orderedCircleIds)

    if (
      orderedCircleIds.length !== circles.length ||
      orderedIds.size !== orderedCircleIds.length ||
      orderedCircleIds.some((id) => !currentIds.has(id))
    ) {
      throw new ValidationError({
        field: 'manualOrder',
        message: '手動順には対象イベントの全サークルを重複なく指定してください。',
      })
    }

    return this.dependencies.repositories.circles.reorder(
      eventId,
      orderedCircleIds,
    )
  }

  async deleteCircle(circleId: string): Promise<void> {
    await this.dependencies.repositories.circles.delete(circleId)
  }

  async createItem(circleId: string, input: ItemInput): Promise<ItemRecord> {
    const validatedInput = validateItemInput(input)
    await this.requireCircle(circleId)

    // 頒布物の画像は取り込まない。旧データ互換のため imageId は null で作成する。
    const item: ItemRecord = {
      ...validatedInput,
      id: this.dependencies.uuidGenerator.generate(),
      circleId,
      imageId: null,
      status: 'unprocessed',
      actualUnitPrice: null,
      purchasedQuantity: null,
    }
    return this.dependencies.repositories.items.create(item)
  }

  async updateItem(itemId: string, patch: ItemPatch): Promise<ItemRecord> {
    return this.dependencies.repositories.items.update(
      itemId,
      validateItemPatch(patch),
    )
  }
  async deleteItem(itemId: string): Promise<void> {
    await this.dependencies.repositories.items.delete(itemId)
  }

  private async decodeCircleImages(files: CircleImageFiles): Promise<{
    image?: ImageInput
    thumbnail?: ImageInput
  }> {
    const image = files.image
      ? await this.imageService.decode(files.image)
      : undefined
    const thumbnail = files.thumbnail
      ? await this.imageService.decode(files.thumbnail)
      : undefined
    return { image, thumbnail }
  }

  private async requireEvent(eventId: string): Promise<EventRecord> {
    const event = await this.dependencies.repositories.events.get(eventId)
    if (!event) {
      throw new NotFoundError('イベント', eventId)
    }
    return event
  }

  private async requireCircle(circleId: string): Promise<CircleRecord> {
    const circle = await this.dependencies.repositories.circles.get(circleId)
    if (!circle) {
      throw new NotFoundError('サークル', circleId)
    }
    return circle
  }
}
