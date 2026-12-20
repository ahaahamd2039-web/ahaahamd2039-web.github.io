import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom'

import {
  EventRouteController,
  toUserFacingErrorMessage,
} from '../../application'
import { NotFoundError, type Event } from '../../domain'
import { ThemeSelect } from '../theme/ThemeSelect'

export function AppShell({
  children,
  footer,
}: {
  children: ReactNode
  footer?: ReactNode
}) {
  const location = useLocation()
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        本文へ移動
      </a>
      <header className="app-header">
        <Link
          className="app-header__home"
          to="/events"
          aria-label="即売会ノート イベント一覧へ"
          aria-current={location.pathname === '/events' ? 'page' : undefined}
        >
          <span className="app-header__mark" aria-hidden="true">
            ✓
          </span>
          <span className="app-header__title" aria-hidden="true">
            即売会ノート
          </span>
        </Link>
        <ThemeSelect />
      </header>
      <main id="main-content" className="app-main">
        {children}
      </main>
      {footer}
    </div>
  )
}

const navigationItems = [
  { path: 'list', label: 'リスト', symbol: '☷' },
  { path: 'maps', label: 'マップ', symbol: '⌖' },
  { path: 'shop', label: '買い物', symbol: '✓' },
] as const

type EventRouteState =
  | { phase: 'loading'; eventId: string }
  | { phase: 'ready'; eventId: string; event: Event }
  | { phase: 'not-found'; eventId: string }
  | { phase: 'error'; eventId: string; message: string }

function RouteMessage({ children }: { children: ReactNode }) {
  return (
    <AppShell>
      <section className="route-message">{children}</section>
    </AppShell>
  )
}

export function EventLayout({
  controller,
}: {
  controller: EventRouteController
}) {
  const { eventId = '' } = useParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [routeState, setRouteState] = useState<EventRouteState>({
    phase: 'loading',
    eventId,
  })

  useEffect(() => {
    let active = true
    setRouteState({ phase: 'loading', eventId })

    void controller.loadEvent(eventId).then(
      (event) => {
        if (active) setRouteState({ phase: 'ready', eventId, event })
      },
      (error: unknown) => {
        if (!active) return
        if (error instanceof NotFoundError) {
          setRouteState({ phase: 'not-found', eventId })
          return
        }
        setRouteState({
          phase: 'error',
          eventId,
          message: toUserFacingErrorMessage(error),
        })
      },
    )

    return () => {
      active = false
    }
  }, [controller, eventId, reloadCount])

  const retry = useCallback(() => setReloadCount((count) => count + 1), [])
  const currentState: EventRouteState =
    routeState.eventId === eventId
      ? routeState
      : { phase: 'loading', eventId }

  if (currentState.phase === 'loading') {
    return (
      <RouteMessage>
        <h1>イベントを読み込んでいます</h1>
        <p role="status">処理中です。</p>
      </RouteMessage>
    )
  }

  if (currentState.phase === 'not-found') {
    return (
      <RouteMessage>
        <h1>イベントが見つかりません</h1>
        <p>削除されたか、URLが正しくない可能性があります。</p>
        <Link className="route-message__action" to="/events">
          イベント一覧へ戻る
        </Link>
      </RouteMessage>
    )
  }

  if (currentState.phase === 'error') {
    return (
      <RouteMessage>
        <h1>イベントを読み込めませんでした</h1>
        <p role="alert">{currentState.message}</p>
        <div className="route-message__actions">
          <button type="button" onClick={retry}>
            再試行
          </button>
          <Link className="route-message__action" to="/events">
            イベント一覧へ戻る
          </Link>
        </div>
      </RouteMessage>
    )
  }

  const eventBase = `/events/${encodeURIComponent(eventId)}`

  return (
    <AppShell
      footer={
        <nav className="bottom-navigation" aria-label="イベントメニュー">
          {navigationItems.map((item) => (
            <NavLink
              key={item.path}
              to={`${eventBase}/${item.path}`}
              className={({ isActive }) =>
                `bottom-navigation__link${isActive ? ' bottom-navigation__link--active' : ''}`
              }
            >
              <span className="bottom-navigation__symbol" aria-hidden="true">
                {item.symbol}
              </span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      }
    >
      <Outlet context={{ event: currentState.event }} />
    </AppShell>
  )
}
