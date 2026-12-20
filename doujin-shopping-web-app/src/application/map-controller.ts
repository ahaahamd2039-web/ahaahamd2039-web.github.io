import {
  NotFoundError,
  ValidationError,
  validateNormalizedPoint,
  validateRequiredString,
  validateVenueMapInput,
  type Circle,
  type Event,
  type Id,
  type Image,
  type Item,
  type Marker,
  type NormalizedPoint,
  type VenueMap,
} from '../domain'
import type { ApplicationDependencies } from './dependencies'
import type { ImageService } from './image-service'

export interface MapEventReader {
  get(eventId: Id): Promise<Event | undefined>
}

export interface VenueMapStore {
  createWithImage(map: VenueMap, image: Image): Promise<VenueMap>
  get(mapId: Id): Promise<VenueMap | undefined>
  listByEvent(eventId: Id): Promise<VenueMap[]>
  delete(mapId: Id): Promise<void>
}

export interface MapCircleReader {
  get(circleId: Id): Promise<Circle | undefined>
  listByEvent(eventId: Id): Promise<Circle[]>
}

export interface MapItemReader {
  listByCircle(circleId: Id): Promise<Item[]>
}

export interface MapImageReader {
  get(imageId: Id): Promise<Image | undefined>
}

export interface MarkerStore {
  place(marker: Marker): Promise<Marker>
  update(
    markerId: Id,
    patch: Pick<Marker, 'xRatio' | 'yRatio'>,
  ): Promise<Marker>
  listByMap(mapId: Id): Promise<Marker[]>
}

export interface MapMarkerView {
  marker: Marker
  circle: Circle
  items: Item[]
}

export interface VenueMapView {
  map: VenueMap
  image: Image
  markers: MapMarkerView[]
}

export interface MapPageView {
  maps: VenueMapView[]
  unplacedCircles: Circle[]
}

export interface MapControllerRepositories {
  readonly events: MapEventReader
  readonly circles: MapCircleReader
  readonly items: MapItemReader
  readonly images: MapImageReader
  readonly maps: VenueMapStore
  readonly markers: MarkerStore
}

function nextMapOrder(maps: readonly VenueMap[]): number {
  const highestOrder = maps.reduce(
    (highest, map) => Math.max(highest, map.order),
    -1,
  )
  const nextOrder = highestOrder + 1
  if (!Number.isSafeInteger(nextOrder)) {
    throw new ValidationError({
      field: 'order',
      message: '会場マップの表示順を追加できません。',
    })
  }
  return nextOrder
}

/** 会場マップの登録、イベント別取得、連鎖削除を扱うController。 */
export class MapController {
  private readonly dependencies: ApplicationDependencies<MapControllerRepositories>
  private readonly imageService: ImageService

  constructor(
    dependencies: ApplicationDependencies<MapControllerRepositories>,
    imageService: ImageService,
  ) {
    this.dependencies = dependencies
    this.imageService = imageService
  }

  async addMap(eventId: Id, file: File, name: string): Promise<VenueMap> {
    const normalizedName = validateRequiredString(name, 'name', '会場マップ名')
    await this.requireEvent(eventId)

    // デコードに成功するまで書き込みを開始せず、既存マップを維持する。
    const imageInput = await this.imageService.decode(file)
    const existingMaps = await this.dependencies.repositories.maps.listByEvent(
      eventId,
    )
    const mapId = this.dependencies.uuidGenerator.generate()
    const imageId = this.dependencies.uuidGenerator.generate()
    const mapInput = validateVenueMapInput({
      name: normalizedName,
      imageId,
      order: nextMapOrder(existingMaps),
    })
    const image: Image = { id: imageId, ...imageInput }
    const map: VenueMap = { id: mapId, eventId, ...mapInput }

    return this.dependencies.repositories.maps.createWithImage(map, image)
  }

  async listMaps(eventId: Id): Promise<VenueMap[]> {
    await this.requireEvent(eventId)
    const maps = await this.dependencies.repositories.maps.listByEvent(eventId)
    return this.sortMaps(maps)
  }

  /** 会場マップ画面に必要な画像、マーカー、詳細、未配置サークルをまとめて取得する。 */
  async getMapPage(eventId: Id): Promise<MapPageView> {
    await this.requireEvent(eventId)
    const [maps, circles] = await Promise.all([
      this.dependencies.repositories.maps.listByEvent(eventId),
      this.dependencies.repositories.circles.listByEvent(eventId),
    ])
    const sortedMaps = this.sortMaps(maps)
    const [images, markerGroups, itemGroups] = await Promise.all([
      Promise.all(
        sortedMaps.map(async (map) => {
          const image = await this.dependencies.repositories.images.get(map.imageId)
          if (!image) throw new NotFoundError('画像', map.imageId)
          return image
        }),
      ),
      Promise.all(
        sortedMaps.map((map) =>
          this.dependencies.repositories.markers.listByMap(map.id),
        ),
      ),
      Promise.all(
        circles.map((circle) =>
          this.dependencies.repositories.items.listByCircle(circle.id),
        ),
      ),
    ])
    const circlesById = new Map(circles.map((circle) => [circle.id, circle]))
    const itemsByCircleId = new Map(
      circles.map((circle, index) => [circle.id, itemGroups[index]]),
    )
    const placedCircleIds = new Set(markerGroups.flat().map(({ circleId }) => circleId))

    return {
      maps: sortedMaps.map((map, index) => ({
        map,
        image: images[index],
        markers: markerGroups[index].map((marker) => {
          const circle = circlesById.get(marker.circleId)
          if (!circle) throw new NotFoundError('サークル', marker.circleId)
          return {
            marker,
            circle,
            items: itemsByCircleId.get(circle.id) ?? [],
          }
        }),
      })),
      unplacedCircles: circles.filter(({ id }) => !placedCircleIds.has(id)),
    }
  }

  private sortMaps(maps: readonly VenueMap[]): VenueMap[] {
    return maps
      .map((map, index) => ({ map, index }))
      .sort(
        (left, right) =>
          left.map.order - right.map.order || left.index - right.index,
      )
      .map(({ map }) => map)
  }

  /** リポジトリの単一トランザクションでマップ、画像、配下マーカーを削除する。 */
  async deleteMap(mapId: Id): Promise<void> {
    await this.dependencies.repositories.maps.delete(mapId)
  }

  /** マーカーを指定位置へ配置する。配置済みのサークルはリポジトリで移動される。 */
  async placeMarker(
    mapId: Id,
    circleId: Id,
    position: Readonly<NormalizedPoint>,
  ): Promise<Marker> {
    const normalizedPosition = validateNormalizedPoint(position)
    const [map, circle] = await Promise.all([
      this.dependencies.repositories.maps.get(mapId),
      this.dependencies.repositories.circles.get(circleId),
    ])
    if (!map) {
      throw new NotFoundError('会場マップ', mapId)
    }
    if (!circle) {
      throw new NotFoundError('サークル', circleId)
    }
    if (map.eventId !== circle.eventId) {
      throw new ValidationError({
        field: 'circleId',
        message: '同じイベントのサークルを選択してください。',
      })
    }

    return this.dependencies.repositories.markers.place({
      id: this.dependencies.uuidGenerator.generate(),
      mapId,
      circleId,
      ...normalizedPosition,
    })
  }

  /** ドラッグ後の正規化座標を対象マーカーだけへ保存する。 */
  async moveMarker(
    markerId: Id,
    position: Readonly<NormalizedPoint>,
  ): Promise<Marker> {
    const normalizedPosition = validateNormalizedPoint(position)
    return this.dependencies.repositories.markers.update(
      markerId,
      normalizedPosition,
    )
  }

  private async requireEvent(eventId: Id): Promise<Event> {
    const event = await this.dependencies.repositories.events.get(eventId)
    if (!event) {
      throw new NotFoundError('イベント', eventId)
    }
    return event
  }
}
