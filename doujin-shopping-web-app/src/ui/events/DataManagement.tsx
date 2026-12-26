import { useRef, useState } from 'react'

import {
  toUserFacingErrorMessage,
  type BackupService,
  type ExportedFile,
  type ParsedBackup,
} from '../../application'
import { BackupFormatError } from '../../domain'
import { ConfirmDialog } from './ConfirmDialog'

export type BackupController = Pick<
  BackupService,
  'exportBackup' | 'exportCircleList' | 'parse' | 'restore'
>

/** ファイルとして端末に保存する。 */
function downloadFile(file: ExportedFile): void {
  const url = URL.createObjectURL(new Blob([file.text], { type: file.mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = file.filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function describeError(error: unknown): string {
  if (error instanceof BackupFormatError) return error.message
  if (error instanceof DOMException && error.name === 'ConstraintError') {
    return '取り込めませんでした。同じサークルに別のマーカーが登録済みのため、データが競合しています。'
  }
  return toUserFacingErrorMessage(error)
}

type Message = { kind: 'info' | 'error'; text: string }

export function DataManagement({
  controller,
  onRestored,
}: {
  controller: BackupController
  onRestored: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)
  const [pending, setPending] = useState<ParsedBackup | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const run = async (operation: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setMessage(null)
    try {
      await operation()
    } catch (error) {
      setMessage({ kind: 'error', text: describeError(error) })
    } finally {
      setBusy(false)
    }
  }

  const exportBackup = () =>
    run(async () => {
      const { summary, ...file } = await controller.exportBackup()
      downloadFile(file)
      setMessage({
        kind: 'info',
        text: `バックアップを書き出しました（イベント${summary.events}件、サークル${summary.circles}件、頒布物${summary.items}件、マップ${summary.maps}件、画像${summary.images}枚）。`,
      })
    })

  const exportCircles = () =>
    run(async () => {
      downloadFile(await controller.exportCircleList())
      setMessage({ kind: 'info', text: 'サークルリスト（CSV）を書き出しました。' })
    })

  const chooseFile = (file: File | undefined) => {
    if (!file) return
    void run(async () => {
      setPending(controller.parse(await file.text()))
    })
  }

  const restore = () => {
    if (!pending) return
    const target = pending
    void run(async () => {
      await controller.restore(target)
      setPending(null)
      setMessage({ kind: 'info', text: 'バックアップを取り込みました。' })
      onRestored()
    })
  }

  const summary = pending?.summary

  return (
    <section className="data-management" aria-labelledby="data-management-title">
      <h2 id="data-management-title">データの保存と復元</h2>
      <p>
        登録したイベント、サークル、頒布物、マップ、画像をファイルに保存できます。端末の変更や削除に備えて、定期的に書き出してください。
      </p>
      <div className="data-management__actions">
        <button className="button button--primary" type="button" disabled={busy} onClick={() => void exportBackup()}>
          バックアップを書き出す
        </button>
        <button className="button button--secondary" type="button" disabled={busy} onClick={() => fileInputRef.current?.click()}>
          バックアップを読み込む
        </button>
        <button className="button button--secondary" type="button" disabled={busy} onClick={() => void exportCircles()}>
          サークルリストを書き出す（CSV）
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="バックアップファイルを選択"
          onChange={(event) => {
            chooseFile(event.target.files?.[0])
            event.target.value = ''
          }}
        />
      </div>
      {message && (
        <p
          className={message.kind === 'error' ? 'inline-message inline-message--error' : 'data-management__note'}
          role={message.kind === 'error' ? 'alert' : 'status'}
        >
          {message.text}
        </p>
      )}
      {pending && summary && (
        <ConfirmDialog
          title="バックアップを取り込みますか？"
          description={`イベント${summary.events}件、サークル${summary.circles}件、頒布物${summary.items}件、マップ${summary.maps}件、画像${summary.images}枚を取り込みます。同じデータは上書きされ、いま登録されている他のデータは削除されません。`}
          confirmLabel="取り込む"
          busy={busy}
          busyLabel="取り込み中です…"
          onCancel={() => setPending(null)}
          onConfirm={restore}
        />
      )}
    </section>
  )
}
