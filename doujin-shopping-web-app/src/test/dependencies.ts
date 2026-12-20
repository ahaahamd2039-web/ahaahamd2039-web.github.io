import {
  createApplicationDependencies,
  type ApplicationDependencies,
  type Clock,
  type UuidGenerator,
} from '../application/dependencies'

/** 常に指定時刻を返すテスト用時計。返却値は呼び出し側で変更できないよう複製する。 */
export function createFixedClock(instant: Date | string): Clock {
  const timestamp = new Date(instant).getTime()

  if (!Number.isFinite(timestamp)) {
    throw new RangeError('テスト用時計には有効な日時を指定してください。')
  }

  return {
    now: () => new Date(timestamp),
  }
}

/** 指定順にUUIDを返す、再現可能なテスト用生成器。 */
export function createSequenceUuidGenerator(
  uuids: readonly string[],
): UuidGenerator {
  let index = 0

  return {
    generate: () => {
      const uuid = uuids[index]
      if (uuid === undefined) {
        throw new RangeError('テスト用UUIDをすべて使用しました。')
      }

      index += 1
      return uuid
    },
  }
}

interface TestDependencyOptions {
  readonly now?: Date | string
  readonly uuids?: readonly string[]
}

const DEFAULT_TEST_NOW = '2000-01-01T00:00:00.000Z'

/** テスト対象へ決定的な時刻・UUIDと差し替えリポジトリをまとめて渡す。 */
export function createTestDependencies<TRepositories>(
  repositories: TRepositories,
  options: TestDependencyOptions = {},
): ApplicationDependencies<TRepositories> {
  return createApplicationDependencies(repositories, {
    clock: createFixedClock(options.now ?? DEFAULT_TEST_NOW),
    uuidGenerator: createSequenceUuidGenerator(options.uuids ?? []),
  })
}
