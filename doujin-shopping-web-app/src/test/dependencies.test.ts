import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  createApplicationDependencies,
  cryptoUuidGenerator,
  generateUuidV4,
  systemClock,
} from '../application/dependencies'
import {
  createFixedClock,
  createSequenceUuidGenerator,
  createTestDependencies,
} from './dependencies'

describe('Application依存境界', () => {
  it('指定したリポジトリ集合と差し替え依存をそのまま公開する', () => {
    const repositories = { events: new Map<string, string>() }
    const clock = createFixedClock('2026-01-02T03:04:05.000Z')
    const uuidGenerator = createSequenceUuidGenerator(['event-1'])

    const dependencies = createApplicationDependencies(repositories, {
      clock,
      uuidGenerator,
    })

    expect(dependencies.repositories).toBe(repositories)
    expect(dependencies.clock).toBe(clock)
    expect(dependencies.uuidGenerator).toBe(uuidGenerator)
  })

  it('差し替えを省略した場合は実環境の時計とUUID生成器を使う', () => {
    const before = Date.now()
    const dependencies = createApplicationDependencies({})
    const now = dependencies.clock.now().getTime()
    const uuid = dependencies.uuidGenerator.generate()
    const after = Date.now()

    expect(now).toBeGreaterThanOrEqual(before)
    expect(now).toBeLessThanOrEqual(after)
    expect(uuid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    )
    expect(dependencies.clock).toBe(systemClock)
    expect(dependencies.uuidGenerator).toBe(cryptoUuidGenerator)
  })
})

describe('UUID v4生成', () => {
  const uuidV4Pattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

  it('randomUUIDが使える場合はその結果を返す', () => {
    const uuid = generateUuidV4({
      randomUUID: () => 'native-uuid',
      getRandomValues: () => {
        throw new Error('呼ばれてはいけません')
      },
    } as unknown as Crypto)

    expect(uuid).toBe('native-uuid')
  })

  it('randomUUIDが未定義（非セキュアコンテキスト）でもgetRandomValuesで生成する', () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ minLength: 16, maxLength: 16 }),
        (source) => {
          const uuid = generateUuidV4({
            getRandomValues: <T extends ArrayBufferView | null>(array: T) => {
              ;(array as unknown as Uint8Array).set(source)
              return array
            },
          })

          expect(uuid).toMatch(uuidV4Pattern)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('フォールバックは実際の乱数で重複しない値を返す', () => {
    const fallback = { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) }
    const values = new Set(Array.from({ length: 50 }, () => generateUuidV4(fallback)))

    expect(values.size).toBe(50)
  })
})

describe('テスト用依存', () => {
  it('固定時計は呼び出すたびに同じ時刻の別オブジェクトを返す', () => {
    const clock = createFixedClock('2025-05-06T07:08:09.000Z')

    const first = clock.now()
    first.setUTCFullYear(2030)

    expect(clock.now().toISOString()).toBe('2025-05-06T07:08:09.000Z')
    expect(clock.now()).not.toBe(clock.now())
  })

  it('固定時計は不正な日時を拒否する', () => {
    expect(() => createFixedClock('日時ではない値')).toThrow(RangeError)
  })

  it('UUID生成器は任意の列を順序と件数を保って返す', () => {
    fc.assert(
      fc.property(
        fc.array(fc.uuid(), { minLength: 1, maxLength: 20 }),
        (uuids) => {
          const generator = createSequenceUuidGenerator(uuids)
          const generated = uuids.map(() => generator.generate())

          expect(generated).toEqual(uuids)
          expect(() => generator.generate()).toThrow(RangeError)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('時計、UUID生成器、リポジトリ差し替えを一度に構成する', () => {
    const repositories = { events: new Map([['event-1', 'イベント']]) }
    const dependencies = createTestDependencies(repositories, {
      now: '2024-02-03T04:05:06.000Z',
      uuids: ['event-2'],
    })

    expect(dependencies.repositories).toBe(repositories)
    expect(dependencies.clock.now().toISOString()).toBe(
      '2024-02-03T04:05:06.000Z',
    )
    expect(dependencies.uuidGenerator.generate()).toBe('event-2')
  })
})
