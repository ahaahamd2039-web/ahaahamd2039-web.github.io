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
  type ItemInput,
  type ItemPatch,
  type ItemRecord,
} from '../domain'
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
  createWithImage(circle: CircleRecord, image: Image): Promise<CircleRecord>
  update(circleId: string, patch: CirclePatch): Promise<CircleRecord>
  updateWithImage(
    circleId: string,
    patch: CirclePatch,
    image: Image,
  ): Promise<CircleRecord>
  reorder(eventId: string, orderedCircleIds: readonly string[]): Promise<CircleRecord[]>
  delete(circleId: string): Promise<void>
}

/** ShoppingControllerが利用する頒布物永続化境界。 */
export interface ShoppingItemRepository {
  listByCircle(circleId: string): Promise<ItemRecord[]>
  create(item: ItemRecord): Promise<ItemRecord>
  createWithImage(item: ItemRecord, image: Image): Promise<ItemRecord>
  update(itemId: string, patch: ItemPatch): Promise<ItemRecord>
  updateWithImage(
    itemId: string,
    patch: ItemPatch,
    image: Image,
  ): Promise<ItemRecord>
  delete(itemId: string): Promise<void>
}

export interface ShoppingRepositories {
  readonly events: ShoppingEventRepository
  readonly circles: ShoppingCircleRepository
  readonly items: ShoppingItemRepository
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
    }
  }

  async createCircle(
    eventId: string,
    input: CircleInput,
    imageFile?: File,
  ): Promise<CircleRecord> {
    const validatedInput = validateCircleInput(input)
    await this.requireEvent(eventId)

    // 実デコードに成功するまで永続化を開始しない。
    const decodedImage = imageFile
      ? await this.imageService.decode(imageFile)
      : undefined
    const imageId = decodedImage
      ? this.dependencies.uuidGenerator.generate()
      : validatedInput.imageId
    const circle: CircleRecord = {
      id: this.dependencies.uuidGenerator.generate(),
      eventId,
      ...validatedInput,
      imageId,
    }
    if (!decodedImage || !imageId) {
      return this.dependencies.repositories.circles.create(circle)
    }

    return this.dependencies.repositories.circles.createWithImage(circle, {
      id: imageId,
      ...decodedImage,
    })
  }

  async updateCircle(
    circleId: string,
    patch: CirclePatch,
    imageFile?: File,
  ): Promise<CircleRecord> {
    const validatedPatch = validateCirclePatch(patch)
    if (!imageFile) {
      return this.dependencies.repositories.circles.update(
        circleId,
        validatedPatch,
      )
    }

    // デコード失敗時は更新トランザクションを開始せず、既存画像を維持する。
    const decodedImage = await this.imageService.decode(imageFile)
    const imageId = this.dependencies.uuidGenerator.generate()
    return this.dependencies.repositories.circles.updateWithImage(
      circleId,
      { ...validatedPatch, imageId },
      { id: imageId, ...decodedImage },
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

  async createItem(
    circleId: string,
    input: ItemInput,
    imageFile?: File,
  ): Promise<ItemRecord> {
    const validatedInput = validateItemInput(input)
    await this.requireCircle(circleId)

    // 実デコードに成功するまで永続化を開始しない。
    const decodedImage = imageFile
      ? await this.imageService.decode(imageFile)
      : undefined
    const imageId = decodedImage
      ? this.dependencies.uuidGenerator.generate()
      : validatedInput.imageId
    const item: ItemRecord = {
      id: this.dependencies.uuidGenerator.generate(),
      circleId,
      ...validatedInput,
      imageId,
      status: 'unprocessed',
      actualUnitPrice: null,
      purchasedQuantity: null,
    }
    if (!decodedImage || !imageId) {
      return this.dependencies.repositories.items.create(item)
    }

    return this.dependencies.repositories.items.createWithImage(item, {
      id: imageId,
      ...decodedImage,
    })
  }

  async updateItem(
    itemId: string,
    patch: ItemPatch,
    imageFile?: File,
  ): Promise<ItemRecord> {
    const validatedPatch = validateItemPatch(patch)
    if (!imageFile) {
      return this.dependencies.repositories.items.update(itemId, validatedPatch)
    }

    // デコード失敗時は更新トランザクションを開始せず、既存画像を維持する。
    const decodedImage = await this.imageService.decode(imageFile)
    const imageId = this.dependencies.uuidGenerator.generate()
    return this.dependencies.repositories.items.updateWithImage(
      itemId,
      { ...validatedPatch, imageId },
      { id: imageId, ...decodedImage },
    )
  }

  async deleteItem(itemId: string): Promise<void> {
    await this.dependencies.repositories.items.delete(itemId)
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
