import { expect, test } from '@playwright/test'
import * as fc from 'fast-check'

type SerializedImage = {
  id: string
  bytes: number[]
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  width: number
  height: number
}

type SerializedState = {
  events: Array<Record<string, unknown> & { id: string }>
  circles: Array<Record<string, unknown> & { id: string }>
  items: Array<Record<string, unknown> & { id: string }>
  maps: Array<Record<string, unknown> & { id: string }>
  markers: Array<Record<string, unknown> & { id: string }>
  images: SerializedImage[]
}

type GraphSpec = {
  nameSuffix: string
  imageBytes: number[]
  imageMimeType: SerializedImage['mimeType']
  events: Array<{
    circles: Array<{
      hasImage: boolean
      hasThumbnail: boolean
      items: Array<{
        hasImage: boolean
        status:
          | { kind: 'unprocessed' | 'sold-out' | 'skipped' }
          | { kind: 'purchased'; actualUnitPrice: number; purchasedQuantity: number }
      }>
    }>
  }>
}

const nonEmptyTextArbitrary = fc
  .array(fc.constantFrom('あ', '本', 'A', '9', ' ', '・'), {
    minLength: 1,
    maxLength: 12,
  })
  .map((characters) => characters.join(''))
  .filter((value) => value.trim().length > 0)

const statusArbitrary: fc.Arbitrary<GraphSpec['events'][number]['circles'][number]['items'][number]['status']> =
  fc.oneof(
    fc.record({
      kind: fc.constantFrom('unprocessed', 'sold-out', 'skipped'),
    }),
    fc.record({
      kind: fc.constant('purchased'),
      actualUnitPrice: fc.integer({ min: 0, max: 100_000 }),
      purchasedQuantity: fc.integer({ min: 1, max: 20 }),
    }),
  )

const graphSpecArbitrary: fc.Arbitrary<GraphSpec> = fc.record({
  nameSuffix: nonEmptyTextArbitrary,
  imageBytes: fc
    .uint8Array({ minLength: 0, maxLength: 64 })
    .map((bytes) => Array.from(bytes)),
  imageMimeType: fc.constantFrom('image/jpeg', 'image/png', 'image/webp'),
  events: fc.array(
    fc.record({
      circles: fc.array(
        fc.record({
          hasImage: fc.boolean(),
          hasThumbnail: fc.boolean(),
          items: fc.array(
            fc.record({
              hasImage: fc.boolean(),
              status: statusArbitrary,
            }),
            { minLength: 1, maxLength: 2 },
          ),
        }),
        { minLength: 1, maxLength: 2 },
      ),
    }),
    { minLength: 1, maxLength: 2 },
  ),
})

function createImage(
  id: string,
  spec: GraphSpec,
  ordinal: number,
): SerializedImage {
  return {
    id,
    bytes: [...spec.imageBytes, ordinal % 256],
    mimeType: spec.imageMimeType,
    width: 1 + (ordinal % 2_048),
    height: 1 + ((ordinal * 7) % 2_048),
  }
}

function buildState(spec: GraphSpec): SerializedState {
  const state: SerializedState = {
    events: [],
    circles: [],
    items: [],
    maps: [],
    markers: [],
    images: [],
  }
  let imageOrdinal = 0

  spec.events.forEach((eventSpec, eventIndex) => {
    const eventId = `event-${eventIndex}`
    const mapId = `map-${eventIndex}`
    const mapImageId = `image-${mapId}`
    const timestamp = `2027-01-${String(eventIndex + 1).padStart(2, '0')}T00:00:00.000Z`

    state.events.push({
      id: eventId,
      name: `イベント${spec.nameSuffix}${eventIndex}`,
      eventDate: `2027-02-${String(eventIndex + 1).padStart(2, '0')}`,
      venueName: `会場${spec.nameSuffix}`,
      memo: `イベントメモ${eventIndex}`,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    state.maps.push({
      id: mapId,
      eventId,
      name: `会場マップ${eventIndex}`,
      imageId: mapImageId,
      order: eventIndex,
    })
    state.images.push(createImage(mapImageId, spec, imageOrdinal++))

    eventSpec.circles.forEach((circleSpec, circleIndex) => {
      const circleId = `circle-${eventIndex}-${circleIndex}`
      const circleImageId = circleSpec.hasImage
        ? `image-${circleId}`
        : null
      const circleThumbnailId = circleSpec.hasThumbnail
        ? `thumbnail-${circleId}`
        : null
      state.circles.push({
        id: circleId,
        eventId,
        name: `サークル${spec.nameSuffix}${circleIndex}`,
        spaceNumber: `A-${String(circleIndex + 1).padStart(2, '0')}`,
        priority: (['high', 'normal', 'low'] as const)[circleIndex % 3],
        manualOrder: circleIndex,
        memo: `サークルメモ${eventIndex}-${circleIndex}`,
        referenceUrl: `https://example.com/${eventIndex}/${circleIndex}`,
        imageId: circleImageId,
        thumbnailImageId: circleThumbnailId,
      })
      if (circleImageId) {
        state.images.push(createImage(circleImageId, spec, imageOrdinal++))
      }
      if (circleThumbnailId) {
        state.images.push(createImage(circleThumbnailId, spec, imageOrdinal++))
      }

      circleSpec.items.forEach((itemSpec, itemIndex) => {
        const itemId = `item-${eventIndex}-${circleIndex}-${itemIndex}`
        const itemImageId = itemSpec.hasImage ? `image-${itemId}` : null
        const purchased = itemSpec.status.kind === 'purchased'
        state.items.push({
          id: itemId,
          circleId,
          name: `頒布物${spec.nameSuffix}${itemIndex}`,
          plannedUnitPrice: (eventIndex + circleIndex + itemIndex) * 500,
          desiredQuantity: itemIndex + 1,
          memo: `頒布物メモ${eventIndex}-${circleIndex}-${itemIndex}`,
          imageId: itemImageId,
          status: itemSpec.status.kind,
          actualUnitPrice: purchased ? itemSpec.status.actualUnitPrice : null,
          purchasedQuantity: purchased
            ? itemSpec.status.purchasedQuantity
            : null,
        })
        if (itemImageId) {
          state.images.push(createImage(itemImageId, spec, imageOrdinal++))
        }
      })

      state.markers.push({
        id: `marker-${eventIndex}-${circleIndex}`,
        mapId,
        circleId,
        xRatio: (circleIndex + 1) / (eventSpec.circles.length + 1),
        yRatio: (eventIndex + 1) / (spec.events.length + 1),
      })
    })
  })

  return state
}

function sortById<T extends { id: string }>(records: readonly T[]): T[] {
  return [...records].sort((left, right) => left.id.localeCompare(right.id))
}

function comparableExpected(state: SerializedState) {
  return {
    events: sortById(state.events),
    circles: sortById(state.circles),
    items: sortById(state.items),
    maps: sortById(state.maps),
    markers: sortById(state.markers),
    images: sortById(state.images).map((image) => ({
      ...image,
      dataType: image.mimeType,
    })),
  }
}

let databaseNumber = 0

/**
 * Property 16: 端末内保存の往復性
 * **Validates: Requirements 5.2**
 */
test('保存後に接続とリポジトリを再生成してもBlobを含む全データが意味的に同値である', async ({
  page,
}) => {
  await page.goto('/')

  await fc.assert(
    fc.asyncProperty(graphSpecArbitrary, async (spec) => {
      databaseNumber += 1
      const state = buildState(spec)
      const databaseName = `persistence-roundtrip-property-${databaseNumber}`

      const restored = await page.evaluate(
        async ({ databaseName, state }) => {
          const databaseModulePath = '/src/repository/database.ts'
          const repositoriesModulePath = '/src/repository/repositories.ts'
          const { DatabaseManager } = await import(databaseModulePath)
          const { createRepositories } = await import(repositoriesModulePath)

          const imagesById = new Map(
            state.images.map((image) => [
              image.id,
              {
                id: image.id,
                data: new Blob([new Uint8Array(image.bytes)], {
                  type: image.mimeType,
                }),
                mimeType: image.mimeType,
                width: image.width,
                height: image.height,
              },
            ]),
          )
          const firstManager = new DatabaseManager(databaseName)
          const firstRepositories = createRepositories(firstManager)

          try {
            for (const event of state.events) {
              await firstRepositories.events.create(event)
            }
            for (const circle of state.circles) {
              const circleImages = [circle.imageId, circle.thumbnailImageId]
                .filter((id) => id !== null)
                .map((id) => imagesById.get(id))
              await firstRepositories.circles.createWithImages(
                circle,
                circleImages,
              )
            }
            // 頒布物の画像は旧データ互換のため、画像を先に保存してから参照させる。
            for (const item of state.items) {
              if (item.imageId) {
                await firstRepositories.images.create(imagesById.get(item.imageId))
              }
              await firstRepositories.items.create(item)
            }
            for (const map of state.maps) {
              await firstRepositories.maps.createWithImage(
                map,
                imagesById.get(map.imageId),
              )
            }
            for (const marker of state.markers) {
              await firstRepositories.markers.create(marker)
            }

            // アプリ再起動相当として接続とリポジトリ実体の両方を破棄する。
            await firstManager.close()
            const secondManager = new DatabaseManager(databaseName)
            const secondRepositories = createRepositories(secondManager)

            try {
              const [events, circles, items, maps, markers, images] =
                await Promise.all([
                  secondRepositories.events.list(),
                  secondRepositories.circles.list(),
                  secondRepositories.items.list(),
                  secondRepositories.maps.list(),
                  secondRepositories.markers.list(),
                  secondRepositories.images.list(),
                ])
              const comparableImages = await Promise.all(
                images.map(async ({ data, ...image }) => ({
                  ...image,
                  bytes: Array.from(new Uint8Array(await data.arrayBuffer())),
                  dataType: data.type,
                })),
              )

              return {
                events: events.sort((left, right) =>
                  left.id.localeCompare(right.id),
                ),
                circles: circles.sort((left, right) =>
                  left.id.localeCompare(right.id),
                ),
                items: items.sort((left, right) =>
                  left.id.localeCompare(right.id),
                ),
                maps: maps.sort((left, right) =>
                  left.id.localeCompare(right.id),
                ),
                markers: markers.sort((left, right) =>
                  left.id.localeCompare(right.id),
                ),
                images: comparableImages.sort((left, right) =>
                  left.id.localeCompare(right.id),
                ),
              }
            } finally {
              await secondManager.close()
            }
          } finally {
            await firstManager.close()
            await new Promise<void>((resolve, reject) => {
              const request = indexedDB.deleteDatabase(databaseName)
              request.onsuccess = () => resolve()
              request.onerror = () => reject(request.error)
              request.onblocked = () => reject(new Error('データベース削除がブロックされました'))
            })
          }
        },
        { databaseName, state },
      )

      expect(restored).toEqual(comparableExpected(state))
    }),
    { numRuns: 100 },
  )
})
