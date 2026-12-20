import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, _errorInfo: ErrorInfo) {
    // 利用者の入力内容を含めず、例外の種類だけを記録する。
    console.error('画面表示エラー', error.name)
  }

  private reload = () => {
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="fatal-error" role="alert">
          <h1>画面を表示できませんでした</h1>
          <p>アプリを再読み込みしてください。保存済みのデータは削除されません。</p>
          <div className="fatal-error__actions">
            <button type="button" onClick={this.reload}>
              再読み込み
            </button>
            <a href="/events">イベント一覧へ戻る</a>
          </div>
        </main>
      )
    }

    return this.props.children
  }
}
