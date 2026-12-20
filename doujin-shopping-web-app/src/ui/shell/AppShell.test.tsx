import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { EventRouteController } from '../../application'
import type { Event } from '../../domain'
import { AppShell, EventLayout } from './AppShell'

function event(id: string): Event {
  return {
    id,
    name: `イベント${id}`,
    eventDate: '2026-08-01',
    venueName: '展示場',
    memo: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function RouteChanger() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate('/events/event-2/list')}>
      別イベントへ移動
    </button>
  )
}

describe('EventLayout', () => {
  it('イベントIDを含むルート変更ごとに対象イベントを取得する', async () => {
    const get = vi.fn(async (eventId: string) => event(eventId))
    const controller = new EventRouteController({ get })

    render(
      <MemoryRouter initialEntries={['/events/event-1/list']}>
        <Routes>
          <Route
            path="/events/:eventId"
            element={<EventLayout controller={controller} />}
          >
            <Route path="list" element={<RouteChanger />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: '別イベントへ移動' }))

    await waitFor(() => {
      expect(get).toHaveBeenCalledTimes(2)
    })
    expect(get).toHaveBeenNthCalledWith(1, 'event-1')
    expect(get).toHaveBeenNthCalledWith(2, 'event-2')
    expect(await screen.findByRole('link', { name: 'リスト' })).toHaveAttribute(
      'href',
      '/events/event-2/list',
    )
  })
})

describe('ヘッダーのアプリ名リンク', () => {
  it('アプリ名リンクでイベント一覧へ戻れる', () => {
    render(
      <MemoryRouter initialEntries={['/other']}>
        <Routes>
          <Route
            path="/other"
            element={<AppShell>別画面</AppShell>}
          />
          <Route path="/events" element={<AppShell>イベント一覧画面</AppShell>} />
        </Routes>
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', {
      name: '即売会ノート イベント一覧へ',
    })
    expect(link).toHaveAttribute('href', '/events')
    expect(link).not.toHaveAttribute('aria-current')
    fireEvent.click(link)
    expect(screen.getByText('イベント一覧画面')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: '即売会ノート イベント一覧へ' }),
    ).toHaveAttribute('aria-current', 'page')
  })
})