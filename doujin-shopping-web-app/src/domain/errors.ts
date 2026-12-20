export type ValidationIssue = {
  field: string
  message: string
}

export class ValidationError extends Error {
  readonly issues: readonly ValidationIssue[]

  constructor(issue: ValidationIssue | readonly ValidationIssue[]) {
    const issues = Array.isArray(issue) ? issue : [issue]
    super(issues.map(({ message }) => message).join(' '))
    this.name = 'ValidationError'
    this.issues = issues
  }

  get fieldErrors(): Readonly<Record<string, readonly string[]>> {
    const errors: Record<string, string[]> = {}

    for (const { field, message } of this.issues) {
      errors[field] ??= []
      errors[field].push(message)
    }

    return errors
  }
}

export class ImageDecodeError extends Error {
  constructor(message = '画像を読み取れませんでした。対応形式とファイル内容を確認してください。') {
    super(message)
    this.name = 'ImageDecodeError'
  }
}

export class NotFoundError extends Error {
  readonly entityName: string
  readonly entityId: string

  constructor(entityName: string, entityId: string) {
    super(`${entityName}が見つかりません。`)
    this.name = 'NotFoundError'
    this.entityName = entityName
    this.entityId = entityId
  }
}

export class StorageQuotaError extends Error {
  override readonly cause: unknown

  constructor(
    message = '保存容量が不足しています。不要な画像やイベントを削除してから再試行してください。',
    cause?: unknown,
  ) {
    super(message)
    this.name = 'StorageQuotaError'
    this.cause = cause
  }
}

export class StorageTransactionError extends Error {
  override readonly cause: unknown

  constructor(
    message = '保存されていません。時間をおいてもう一度お試しください。',
    cause?: unknown,
  ) {
    super(message)
    this.name = 'StorageTransactionError'
    this.cause = cause
  }
}
