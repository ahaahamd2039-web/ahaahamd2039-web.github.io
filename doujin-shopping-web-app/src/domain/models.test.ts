import { describe, expect, expectTypeOf, it } from 'vitest'
import {
  PRIORITIES,
  PURCHASE_STATUSES,
  SUPPORTED_IMAGE_MIME_TYPES,
  type Circle,
  type CircleInput,
  type Event,
  type EventInput,
  type Image,
  type ImageInput,
  type Item,
  type ItemInput,
  type Marker,
  type MarkerInput,
  type VenueMap,
  type VenueMapInput,
} from './models'

describe('ドメインモデル', () => {
  it('列挙値は設計書で定めた値だけを公開する', () => {
    expect(PRIORITIES).toEqual(['high', 'normal', 'low'])
    expect(PURCHASE_STATUSES).toEqual([
      'unprocessed',
      'purchased',
      'sold-out',
      'skipped',
    ])
    expect(SUPPORTED_IMAGE_MIME_TYPES).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ])
  })

  it('作成入力型は永続化後に付与される識別子と所属を要求しない', () => {
    expectTypeOf<EventInput>().not.toHaveProperty('id')
    expectTypeOf<CircleInput>().not.toHaveProperty('eventId')
    expectTypeOf<ItemInput>().not.toHaveProperty('circleId')
    expectTypeOf<VenueMapInput>().not.toHaveProperty('eventId')
    expectTypeOf<ImageInput>().not.toHaveProperty('id')
    expectTypeOf<MarkerInput>().not.toHaveProperty('id')
  })

  it('各レコード型は識別子と所属関係を保持する', () => {
    expectTypeOf<Event>().toHaveProperty('id').toEqualTypeOf<string>()
    expectTypeOf<Circle>().toHaveProperty('eventId').toEqualTypeOf<string>()
    expectTypeOf<Item>().toHaveProperty('circleId').toEqualTypeOf<string>()
    expectTypeOf<VenueMap>()
      .toHaveProperty('eventId')
      .toEqualTypeOf<string>()
    expectTypeOf<Marker>().toHaveProperty('mapId').toEqualTypeOf<string>()
    expectTypeOf<Image>().toHaveProperty('data').toEqualTypeOf<Blob>()
  })
})
