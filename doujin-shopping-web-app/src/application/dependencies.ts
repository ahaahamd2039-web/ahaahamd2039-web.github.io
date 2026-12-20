/** 現在時刻を供給し、テストから時刻を差し替え可能にする。 */
export interface Clock {
  now(): Date
}

/** UUIDを供給し、テストから識別子生成を差し替え可能にする。 */
export interface UuidGenerator {
  generate(): string
}

/**
 * Application Controllerが利用する外部依存をまとめる。
 * リポジトリ集合を型引数にすることで、本番とテストの実装を同じ境界から注入できる。
 */
export interface ApplicationDependencies<TRepositories> {
  readonly repositories: TRepositories
  readonly clock: Clock
  readonly uuidGenerator: UuidGenerator
}

export const systemClock: Clock = {
  now: () => new Date(),
}

/**
 * RFC4122 v4のUUIDを生成する。
 * `crypto.randomUUID`はセキュアコンテキスト（HTTPS/localhost）限定のため、
 * HTTPのLAN経由で開いた場合は`crypto.getRandomValues`で生成する。
 */
export function generateUuidV4(
  cryptoSource: Pick<Crypto, 'getRandomValues'> & {
    randomUUID?: () => string
  } = globalThis.crypto,
): string {
  if (typeof cryptoSource.randomUUID === 'function') {
    return cryptoSource.randomUUID()
  }

  const bytes = cryptoSource.getRandomValues(new Uint8Array(16))
  // バージョン(4)とバリアント(10xx)のビットを設定する
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'))
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-')
}

export const cryptoUuidGenerator: UuidGenerator = {
  generate: () => generateUuidV4(),
}

type DependencyOverrides = Partial<
  Pick<ApplicationDependencies<never>, 'clock' | 'uuidGenerator'>
>

/** 本番用の既定値を使いながら、必要な依存だけを差し替える。 */
export function createApplicationDependencies<TRepositories>(
  repositories: TRepositories,
  overrides: DependencyOverrides = {},
): ApplicationDependencies<TRepositories> {
  return {
    repositories,
    clock: overrides.clock ?? systemClock,
    uuidGenerator: overrides.uuidGenerator ?? cryptoUuidGenerator,
  }
}
