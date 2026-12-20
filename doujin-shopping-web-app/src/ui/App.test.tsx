import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { EventRouteController } from '../application'
import {
  StorageTransactionError,
  type DateOrder,
  type Event,
  type EventInput,
} from '../domain'
import { App } from './App'

const event: Event = {
  id: 'event-1',
  name: 'テストイベント',
  eventDate: '2026-08-01',
  venueName: '展示場',
  memo: '持ち物を確認',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const laterEvent: Event = {
  ...event,
  id: 'event-2',
  name: '冬イベント',
  eventDate: '2026-12-31',
}

function createEventRouteController(loadedEvent: Event | undefined) {
  return new EventRouteController({
    get: vi.fn().mockResolvedValue(loadedEvent),
  })
}

function createEventController(events: Event[] = [event, laterEvent]) {
  return {
    listEvents: vi.fn(async (order: DateOrder) =>
      order === 'date-asc' ? events : [...events].reverse(),
    ),
    createEvent: vi.fn(async (input: EventInput) => ({
      ...event,
      ...input,
    })),
    updateEvent: vi.fn(async (_eventId: string, input: EventInput) => ({
      ...event,
      ...input,
    })),
    deleteEvent: vi.fn(async () => undefined),
  }
}

function renderApp(
  initialEntry: string,
  options: {
    loadedEvent?: Event
    events?: Event[]
    controllerOverrides?: Partial<ReturnType<typeof createEventController>>
  } = {},
) {
  const eventController = Object.assign(
    createEventController(options.events),
    options.controllerOverrides,
  )
  const shoppingController = {
    getCircleImage: vi.fn(),
    getShoppingList: vi.fn(async (eventId: string) => ({
      eventId,
      circles: [],
      plannedTotal: 0,
      thumbnails: {},
    })),
    createCircle: vi.fn(),
    updateCircle: vi.fn(),
    createItem: vi.fn(),
    updateItem: vi.fn(),
    deleteCircle: vi.fn(),
    deleteItem: vi.fn(),
    reorderCircles: vi.fn(async () => []),
  }

  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <App
        eventController={eventController}
        eventRouteController={createEventRouteController(options.loadedEvent)}
        shoppingController={shoppingController}
      />
    </MemoryRouter>,
  )
  return eventController
}

function listedEventNames(): string[] {
  return within(screen.getByRole('list'))
    .getAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent ?? '')
}

describe('イベント管理画面', () => {
  it('イベント一覧を開催日の昇順・降順へ切り替えて表示する', async () => {
    const eventController = renderApp('/events')
    const user = userEvent.setup()

    expect(
      await screen.findByRole('heading', { name: 'イベント一覧' }),
    ).toBeInTheDocument()
    await screen.findByRole('heading', { name: 'テストイベント' })
    expect(listedEventNames()).toEqual(['テストイベント', '冬イベント'])
    expect(eventController.listEvents).toHaveBeenCalledWith('date-asc')

    await user.selectOptions(
      screen.getByLabelText('開催日の並び順'),
      'date-desc',
    )

    await waitFor(() => {
      expect(eventController.listEvents).toHaveBeenLastCalledWith('date-desc')
      expect(listedEventNames()).toEqual(['冬イベント', 'テストイベント'])
    })
  })

  it('全項目を入力してイベントを作成し、保存成功を文字で通知する', async () => {
    const user = userEvent.setup()
    const createdEvent: Event = {
      ...event,
      name: '春イベント',
      eventDate: '2027-05-04',
      venueName: '新展示場',
      memo: '入場券を確認',
    }
    const eventController = renderApp('/events/new', {
      loadedEvent: createdEvent,
    })

    await user.type(screen.getByLabelText('イベント名 *'), createdEvent.name)
    fireEvent.change(screen.getByLabelText('開催日 *'), {
      target: { value: createdEvent.eventDate },
    })
    await user.type(screen.getByLabelText('会場名'), createdEvent.venueName)
    await user.type(screen.getByLabelText('メモ'), createdEvent.memo)
    await user.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => {
      expect(eventController.createEvent).toHaveBeenCalledWith({
        name: '春イベント',
        eventDate: '2027-05-04',
        venueName: '新展示場',
        memo: '入場券を確認',
      })
    })
    expect(
      await screen.findByRole('heading', { name: '買い物リスト' }),
    ).toBeInTheDocument()
    expect(screen.getByText('イベントを保存しました。')).toBeInTheDocument()
  })

  it('新規作成画面で必須項目が空なら保存せず両方のエラーを表示する', async () => {
    const eventController = renderApp('/events/new')

    expect(
      screen.getByRole('heading', { name: 'イベントを作成' }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(screen.getByText('イベント名を入力してください。')).toBeInTheDocument()
    expect(screen.getByText('開催日を入力してください。')).toBeInTheDocument()
    expect(eventController.createEvent).not.toHaveBeenCalled()
    expect(screen.getByLabelText('イベント名 *')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(screen.getByLabelText('開催日 *')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('編集画面へ既存値を表示し、4項目の変更を対象イベントへ保存する', async () => {
    const eventController = renderApp('/events/event-1/edit', {
      loadedEvent: event,
    })

    expect(
      await screen.findByRole('heading', { name: 'イベントを編集' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('イベント名 *')).toHaveValue('テストイベント')
    expect(screen.getByLabelText('開催日 *')).toHaveValue('2026-08-01')
    expect(screen.getByLabelText('会場名')).toHaveValue('展示場')
    expect(screen.getByLabelText('メモ')).toHaveValue('持ち物を確認')

    fireEvent.change(screen.getByLabelText('イベント名 *'), {
      target: { value: '更新イベント' },
    })
    fireEvent.change(screen.getByLabelText('開催日 *'), {
      target: { value: '2026-09-02' },
    })
    fireEvent.change(screen.getByLabelText('会場名'), {
      target: { value: '新会場' },
    })
    fireEvent.change(screen.getByLabelText('メモ'), {
      target: { value: '更新メモ' },
    })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => {
      expect(eventController.updateEvent).toHaveBeenCalledWith('event-1', {
        name: '更新イベント',
        eventDate: '2026-09-02',
        venueName: '新会場',
        memo: '更新メモ',
      })
    })
    expect(
      await screen.findByRole('heading', { name: 'イベント一覧' }),
    ).toBeInTheDocument()
    expect(screen.getByText('イベントを保存しました。')).toBeInTheDocument()
  })

  it('削除対象名を示し、確認前は削除せず、確認後は一覧へ戻って成功を通知する', async () => {
    const eventController = renderApp('/events', { events: [event] })
    const user = userEvent.setup()

    await screen.findByRole('heading', { name: 'テストイベント' })
    await user.click(screen.getByRole('button', { name: '削除' }))

    const dialog = screen.getByRole('alertdialog', {
      name: 'イベントを削除しますか？',
    })
    expect(dialog).toHaveTextContent('「テストイベント」')
    expect(eventController.deleteEvent).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(eventController.deleteEvent).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '削除' }))
    await user.click(screen.getByRole('button', { name: 'イベントを削除' }))

    await waitFor(() => {
      expect(eventController.deleteEvent).toHaveBeenCalledTimes(1)
    })
    expect(
      screen.getByRole('heading', { name: 'イベント一覧' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'テストイベント' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('イベントを削除しました。')).toBeInTheDocument()
  })

  it('削除の保存に失敗した場合はイベントを残し、未保存を文字で通知する', async () => {
    const deleteEvent = vi
      .fn()
      .mockRejectedValue(new StorageTransactionError())
    renderApp('/events', {
      events: [event],
      controllerOverrides: { deleteEvent },
    })
    const user = userEvent.setup()

    await screen.findByRole('heading', { name: 'テストイベント' })
    await user.click(screen.getByRole('button', { name: '削除' }))
    await user.click(screen.getByRole('button', { name: 'イベントを削除' }))

    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent('保存されていません。時間をおいてもう一度お試しください。')
    expect(
      screen.getByRole('heading', { name: 'テストイベント' }),
    ).toBeInTheDocument()
  })
})

describe('Appの既存ルート', () => {
  it('未知のパスからイベント一覧へ移動する', async () => {
    renderApp('/unknown', { events: [] })

    expect(
      await screen.findByRole('heading', { name: 'イベント一覧' }),
    ).toBeInTheDocument()
  })

  it('イベント配下に3つの下部ナビゲーションを表示する', async () => {
    renderApp('/events/event-1/maps', { loadedEvent: event })

    const navigation = await screen.findByRole('navigation', {
      name: 'イベントメニュー',
    })
    expect(navigation).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'リスト' })).toHaveAttribute(
      'href',
      '/events/event-1/list',
    )
    expect(screen.getByRole('link', { name: 'マップ' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: '買い物' })).toHaveAttribute(
      'href',
      '/events/event-1/shop',
    )
  })

  it('存在しないイベントではイベント一覧へ戻る導線を表示する', async () => {
    renderApp('/events/missing/list')

    expect(
      await screen.findByRole('heading', { name: 'イベントが見つかりません' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'イベント一覧へ戻る' })).toHaveAttribute(
      'href',
      '/events',
    )
  })
})
