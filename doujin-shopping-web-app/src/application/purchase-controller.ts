import {
  NotFoundError,
  actualAmount,
  actualTotal,
  countByStatus,
  filterByStatus,
  validatePurchaseStatus,
  validatePurchaseStatusCommand,
  type CircleRecord,
  type EventRecord,
  type Image,
  type ItemRecord,
  type PurchaseStatus,
  type PurchaseStatusCommand,
} from '../domain'
import {
  loadCircleImage,
  loadCircleThumbnails,
  type CircleImageReader,
  type CircleThumbnails,
} from './circle-images'
import type { ApplicationDependencies } from './dependencies'

/** PurchaseControllerが利用するイベント読み取り境界。 */
export interface PurchaseEventRepository {
  get(eventId: string): Promise<EventRecord | undefined>
}

/** PurchaseControllerが利用するサークル読み取り境界。 */
export interface PurchaseCircleRepository {
  get(circleId: string): Promise<CircleRecord | undefined>
  listByEvent(eventId: string): Promise<CircleRecord[]>
}

/** PurchaseControllerが利用する頒布物の読み書き境界。 */
export interface PurchaseItemRepository {
  listByEvent(eventId: string): Promise<ItemRecord[]>
  updatePurchaseStatus(
    itemId: string,
    command: PurchaseStatusCommand,
  ): Promise<ItemRecord>
}

export interface PurchaseRepositories {
  readonly events: PurchaseEventRepository
  readonly circles: PurchaseCircleRepository
  readonly items: PurchaseItemRepository
  readonly images: CircleImageReader
}

export type PurchaseFilter = PurchaseStatus | 'all'

/** 買い物モードに表示する頒布物と所属サークル、実績金額。 */
export interface PurchaseItemView {
  readonly circle: CircleRecord
  readonly item: ItemRecord
  readonly actualAmount: number
}

/** 買い物モードの一覧・件数・実績合計をまとめた表示用データ。 */
export interface PurchaseView {
  readonly eventId: string
  readonly filter: PurchaseFilter
  readonly items: PurchaseItemView[]
  readonly counts: Readonly<Record<PurchaseStatus, number>>
  readonly actualTotal: number
  /** 表示中の頒布物を持つサークルのサムネイル。サークルIDをキーにする。 */
  readonly thumbnails: CircleThumbnails
}

/**
 * 購入状態の更新と、買い物モードの絞り込み・集計を調整する。
 * 入力検証を完了してからリポジトリへ書き込みを依頼する。
 */
export class PurchaseController {
  private readonly dependencies: ApplicationDependencies<PurchaseRepositories>

  constructor(dependencies: ApplicationDependencies<PurchaseRepositories>) {
    this.dependencies = dependencies
  }

  async getSummary(
    eventId: string,
    filter: PurchaseFilter,
  ): Promise<PurchaseView> {
    const validatedFilter = this.validateFilter(filter)
    await this.requireEvent(eventId)

    const [circles, allItems] = await Promise.all([
      this.dependencies.repositories.circles.listByEvent(eventId),
      this.dependencies.repositories.items.listByEvent(eventId),
    ])
    const circleById = new Map(circles.map((circle) => [circle.id, circle]))
    const displayedItems =
      validatedFilter === 'all'
        ? allItems
        : filterByStatus(allItems, validatedFilter)

    const visibleCircles = [
      ...new Set(displayedItems.map(({ circleId }) => circleId)),
    ].flatMap((circleId) => {
      const circle = circleById.get(circleId)
      return circle ? [circle] : []
    })
    const thumbnails = await loadCircleThumbnails(
      visibleCircles,
      this.dependencies.repositories.images,
    )

    return {
      eventId,
      filter: validatedFilter,
      items: displayedItems.map((item) => {
        const circle = circleById.get(item.circleId)
        if (!circle) {
          throw new NotFoundError('サークル', item.circleId)
        }

        return {
          circle,
          item,
          actualAmount: actualAmount(item),
        }
      }),
      counts: countByStatus(allItems),
      actualTotal: actualTotal(allItems),
      thumbnails,
    }
  }

  /** 拡大表示用のサークル画像を読み込む。未登録の場合は undefined を返す。 */
  async getCircleImage(circleId: string): Promise<Image | undefined> {
    const circle = await this.dependencies.repositories.circles.get(circleId)
    if (!circle) {
      throw new NotFoundError('サークル', circleId)
    }
    return loadCircleImage(circle, this.dependencies.repositories.images)
  }

  async changeStatus(
    itemId: string,
    command: PurchaseStatusCommand,
  ): Promise<ItemRecord> {
    const validatedCommand = validatePurchaseStatusCommand(command)
    return this.dependencies.repositories.items.updatePurchaseStatus(
      itemId,
      validatedCommand,
    )
  }

  private validateFilter(filter: PurchaseFilter): PurchaseFilter {
    return filter === 'all' ? filter : validatePurchaseStatus(filter)
  }

  private async requireEvent(eventId: string): Promise<EventRecord> {
    const event = await this.dependencies.repositories.events.get(eventId)
    if (!event) {
      throw new NotFoundError('イベント', eventId)
    }
    return event
  }
}
