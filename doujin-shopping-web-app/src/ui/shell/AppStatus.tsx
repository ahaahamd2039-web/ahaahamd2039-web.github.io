import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

type AppStatus =
  | { phase: 'idle'; message: '' }
  | { phase: 'processing' | 'saved' | 'error'; message: string }

interface AppStatusActions {
  begin: (message?: string) => void
  saved: (message?: string) => void
  failed: (message?: string) => void
  clear: () => void
}

interface AppStatusContextValue extends AppStatusActions {
  status: AppStatus
}

/** 成功・失敗通知を自動的に消すまでの時間（ミリ秒）。 */
export const STATUS_AUTO_DISMISS_MS = 10_000

const AppStatusContext = createContext<AppStatusContextValue | null>(null)

export function AppStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AppStatus>({ phase: 'idle', message: '' })

  // 成功・失敗通知は10秒で消す。処理中は終わるまで表示し続ける。
  // 新しい通知ごとにstatusオブジェクトが変わるため、タイマーは自動的にリセットされる。
  useEffect(() => {
    if (status.phase !== 'saved' && status.phase !== 'error') {
      return undefined
    }
    const timerId = setTimeout(() => {
      setStatus({ phase: 'idle', message: '' })
    }, STATUS_AUTO_DISMISS_MS)
    // 通知の入れ替え・アンマウント時にタイマーを解除する
    return () => clearTimeout(timerId)
  }, [status])

  const begin = useCallback((message = '処理中です。') => {
    setStatus({ phase: 'processing', message })
  }, [])
  const saved = useCallback((message = '保存しました。') => {
    setStatus({ phase: 'saved', message })
  }, [])
  const failed = useCallback(
    (message = '保存されていません。内容を確認して再試行してください。') => {
      setStatus({ phase: 'error', message })
    },
    [],
  )
  const clear = useCallback(() => {
    setStatus({ phase: 'idle', message: '' })
  }, [])

  const value = useMemo(
    () => ({ status, begin, saved, failed, clear }),
    [status, begin, saved, failed, clear],
  )

  return (
    <AppStatusContext.Provider value={value}>
      {children}
    </AppStatusContext.Provider>
  )
}

export function useAppStatus(): AppStatusContextValue {
  const context = useContext(AppStatusContext)
  if (!context) {
    throw new Error('useAppStatusはAppStatusProvider内で使用してください。')
  }
  return context
}

export function AppStatusRegion() {
  const { status } = useAppStatus()

  if (status.phase === 'idle') {
    return null
  }

  return (
    <div
      className={`app-status app-status--${status.phase}`}
      role={status.phase === 'error' ? 'alert' : 'status'}
      aria-live={status.phase === 'error' ? 'assertive' : 'polite'}
    >
      {status.phase === 'processing' && (
        <span className="app-status__spinner" aria-hidden="true" />
      )}
      <span>{status.message}</span>
    </div>
  )
}
