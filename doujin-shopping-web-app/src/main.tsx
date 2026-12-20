import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import { App } from './ui/App'
import { ErrorBoundary } from './ui/shell/ErrorBoundary'
import { applyStoredTheme } from './ui/theme/theme'

// index.html の theme-init.js が失敗した場合に備え、描画前に保存済みテーマを反映する
applyStoredTheme()

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('アプリの表示先が見つかりません。')
}

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)
