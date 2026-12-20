import { useRegisterSW } from 'virtual:pwa-register/react'

interface PwaUpdatePromptViewProps {
  offlineReady: boolean
  needRefresh: boolean
  onCloseOfflineReady: () => void
  onDismissUpdate: () => void
  onUpdate: () => void
}

export function PwaUpdatePromptView({
  offlineReady,
  needRefresh,
  onCloseOfflineReady,
  onDismissUpdate,
  onUpdate,
}: PwaUpdatePromptViewProps) {
  if (!needRefresh && !offlineReady) {
    return null
  }

  if (offlineReady) {
    return (
      <aside className="update-prompt" role="status" aria-live="polite">
        <p>オフラインで使う準備ができました。</p>
        <button type="button" onClick={onCloseOfflineReady}>
          閉じる
        </button>
      </aside>
    )
  }

  return (
    <aside className="update-prompt" role="status" aria-live="polite">
      <p>新しいバージョンを利用できます。</p>
      <div className="update-prompt__actions">
        <button type="button" onClick={onUpdate}>
          更新して再読み込み
        </button>
        <button type="button" onClick={onDismissUpdate}>
          後で
        </button>
      </div>
    </aside>
  )
}

export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW()

  return (
    <PwaUpdatePromptView
      offlineReady={offlineReady}
      needRefresh={needRefresh}
      onCloseOfflineReady={() => setOfflineReady(false)}
      onDismissUpdate={() => setNeedRefresh(false)}
      onUpdate={() => void updateServiceWorker(true)}
    />
  )
}
