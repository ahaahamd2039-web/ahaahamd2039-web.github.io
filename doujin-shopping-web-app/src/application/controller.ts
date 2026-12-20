import {
  ImageDecodeError,
  NotFoundError,
  StorageQuotaError,
  StorageTransactionError,
  type Event,
} from '../domain'

/** 保存操作の進行状況をUIへ通知する境界。 */
export interface SaveOperationNotifier {
  begin(message?: string): void
  saved(message?: string): void
  failed(message?: string): void
}

export interface SavingOperation<T> {
  /** リポジトリへの書き込みを実行する。 */
  execute(): Promise<T>
  /** 書き込み成功後にだけ画面状態を確定する。 */
  updateScreen(result: T): void
  notifier: SaveOperationNotifier
  processingMessage?: string
  savedMessage?: string
}

/**
 * リポジトリの成功を待ってから画面状態を更新し、保存結果を通知する。
 * 失敗時は画面状態を変更せず、呼び出し元が項目エラー等も扱えるよう例外を再送出する。
 */
export async function runSavingOperation<T>({
  execute,
  updateScreen,
  notifier,
  processingMessage,
  savedMessage,
}: SavingOperation<T>): Promise<T> {
  notifier.begin(processingMessage)

  try {
    const result = await execute()
    updateScreen(result)
    notifier.saved(savedMessage)
    return result
  } catch (error) {
    notifier.failed(toUserFacingErrorMessage(error))
    throw error
  }
}

/** Application Controllerのエラーを日本語の利用者向けメッセージへ変換する。 */
export function toUserFacingErrorMessage(error: unknown): string {
  if (error instanceof StorageQuotaError) {
    return '保存容量が不足しています。不要な画像やイベントを削除してから再試行してください。'
  }
  if (error instanceof StorageTransactionError) {
    return '保存されていません。時間をおいてもう一度お試しください。'
  }
  if (error instanceof NotFoundError) {
    return `${error.entityName}が見つかりません。イベント一覧へ戻って選び直してください。`
  }
  if (error instanceof ImageDecodeError) {
    return error.message
  }
  return '保存されていません。内容を確認して再試行してください。'
}

/** イベント配下のルート表示に必要な読み取り専用境界。 */
export interface EventReader {
  get(eventId: string): Promise<Event | undefined>
}

/** ルート変更時に対象イベントの存在を確認するController。 */
export class EventRouteController {
  private readonly events: EventReader

  constructor(events: EventReader) {
    this.events = events
  }

  async loadEvent(eventId: string): Promise<Event> {
    const event = await this.events.get(eventId)
    if (!event) {
      throw new NotFoundError('イベント', eventId)
    }
    return event
  }
}
