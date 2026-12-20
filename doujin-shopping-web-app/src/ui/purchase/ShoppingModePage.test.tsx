import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import {
  EventRouteController,
  type PurchaseFilter,
  type PurchaseView,
} from '../../application'
import {
  StorageTransactionError,
  type CircleRecord,
  type Event,
  type ItemRecord,
} from '../../domain'
import { App } from '../App'
import type { ShoppingModeController } from './ShoppingModePage'

const event: Event = {
  id: 'event-1',
  name: '夏の即売会',
  eventDate: '2027-08-15',
  venueName: '展示場',
  memo: '',
  createdAt: '2027-01-01T00:00:00.000Z',
  updatedAt: '2027-01-01T00:00:00.000Z',
}

const circle: CircleRecord = {
  id: 'circle-1',
  eventId: event.id,
  name: '第一サークル',
  spaceNumber: 'A-01',
  priority: 'high',
  manualOrder: 0,
  memo: '',
  referenceUrl: '',
  imageId: null,
  thumbnailImageId: null,
}

const unprocessedItem: ItemRecord = {
  id: 'item-1',
  circleId: circle.id,
  name: '新刊セット',
  plannedUnitPrice: 500,
  desiredQuantity: 2,
  memo: '',
  imageId: null,
  status: 'unprocessed',
  actualUnitPrice: null,
  purchasedQuantity: null,
}

const purchasedItem: ItemRecord = {
  id: 'item-2',
  circleId: circle.id,
  name: '既刊',
  plannedUnitPrice: 600,
  desiredQuantity: 2,
  memo: '',
  imageId: null,
  status: 'purchased',
  actualUnitPrice: 600,
  purchasedQuantity: 2,
}

const view: PurchaseView = {
  eventId: event.id,
  filter: 'all',
  items: [
    { circle, item: unprocessedItem, actualAmount: 0 },
    { circle, item: purchasedItem, actualAmount: 1_200 },
  ],
  counts: {
    unprocessed: 1,
    purchased: 1,
    'sold-out': 0,
    skipped: 0,
  },
  actualTotal: 1_200,
  thumbnails: {},
}

function createSummary(filter: PurchaseFilter): PurchaseView {
  return {
    ...view,
    filter,
    items:
      filter === 'all'
        ? view.items
        : view.items.filter(({ item }) => item.status === filter),
  }
}

function renderPage(controller: ShoppingModeController) {
  const eventRouteController = new EventRouteController({
    get: vi.fn().mockResolvedValue(event),
  })

  return render(
    <MemoryRouter initialEntries={[`/events/${event.id}/shop`]}>
      <App
        eventRouteController={eventRouteController}
        purchaseController={controller}
      />
    </MemoryRouter>,
  )
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })

  return { promise, resolve, reject }
}

describe('ShoppingModePage', () => {
  it('サークル、頒布物、文字と記号付き状態、状態別件数、実績合計を表示して絞り込む', async () => {
    const user = userEvent.setup()
    const getSummary = vi.fn(async (_eventId: string, filter: PurchaseFilter) =>
      createSummary(filter),
    )
    const controller: ShoppingModeController = {
      getCircleImage: vi.fn(),
      getSummary,
      changeStatus: vi.fn(),
    }
    renderPage(controller)

    expect(
      await screen.findByRole('heading', { name: '第一サークル' }),
    ).toBeInTheDocument()
    expect(screen.getByText('夏の即売会')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: '新刊セット' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('現在の状態: 未処理')).toHaveTextContent(
      '○未処理',
    )
    expect(screen.getByLabelText('現在の状態: 購入済み')).toHaveTextContent(
      '✓購入済み',
    )
    expect(screen.getByLabelText('すべて 2件')).toBeInTheDocument()
    expect(screen.getByLabelText('未処理 1件')).toBeInTheDocument()
    expect(screen.getByLabelText('購入済み 1件')).toBeInTheDocument()
    expect(screen.getAllByText('1,200円')).toHaveLength(2)

    const statusActions = screen.getByRole('group', {
      name: '新刊セットの購入状態',
    })
    expect(within(statusActions).getAllByRole('button')).toHaveLength(4)
    expect(
      within(statusActions).getByRole('button', {
        name: '新刊セットを未処理に変更',
      }),
    ).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: /購入済み 1件/ }))

    await waitFor(() => {
      expect(getSummary).toHaveBeenLastCalledWith(event.id, 'purchased')
    })
    expect(
      screen.queryByRole('heading', { name: '新刊セット' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '既刊' })).toBeInTheDocument()
  })

  it('購入済み選択時に実績確認ダイアログを開き、入力値を保存して画面へ反映する', async () => {
    const user = userEvent.setup()
    const changeStatus = vi.fn().mockImplementation(
      async (
        _itemId: string,
        command: {
          status: 'purchased'
          actualUnitPrice: number
          purchasedQuantity: number
        },
      ): Promise<ItemRecord> => ({ ...unprocessedItem, ...command }),
    )
    const controller: ShoppingModeController = {
      getCircleImage: vi.fn(),
      getSummary: vi.fn().mockResolvedValue(view),
      changeStatus,
    }
    renderPage(controller)

    await screen.findByRole('heading', { name: '新刊セット' })
    await user.click(
      screen.getByRole('button', {
        name: '新刊セットを購入済みに変更',
      }),
    )

    const dialog = screen.getByRole('dialog', {
      name: '「新刊セット」の購入結果',
    })
    const unitPrice = within(dialog).getByRole('spinbutton', {
      name: '実際の単価（円）',
    })
    const quantity = within(dialog).getByRole('spinbutton', { name: '購入数' })
    expect(unitPrice).toHaveValue(500)
    expect(quantity).toHaveValue(2)

    await user.clear(unitPrice)
    await user.type(unitPrice, '650')
    await user.click(
      within(dialog).getByRole('button', { name: '購入済みとして保存' }),
    )

    await waitFor(() => {
      expect(changeStatus).toHaveBeenCalledWith(unprocessedItem.id, {
        status: 'purchased',
        actualUnitPrice: 650,
        purchasedQuantity: 2,
      })
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      '購入状態を保存しました。',
    )
    const updatedCard = screen.getByRole('article', { name: '新刊セット' })
    expect(
      within(updatedCard).getByLabelText('現在の状態: 購入済み'),
    ).toHaveTextContent('購入済み')
    expect(within(updatedCard).getByText('実績 650円 × 2点')).toBeInTheDocument()
    expect(screen.getByText('2,500円')).toBeInTheDocument()
  })

  it('購入実績が入力可能範囲外なら各項目へエラーを示して保存しない', async () => {
    const user = userEvent.setup()
    const changeStatus = vi.fn()
    const controller: ShoppingModeController = {
      getCircleImage: vi.fn(),
      getSummary: vi.fn().mockResolvedValue(view),
      changeStatus,
    }
    renderPage(controller)

    await screen.findByRole('heading', { name: '新刊セット' })
    await user.click(
      screen.getByRole('button', {
        name: '新刊セットを購入済みに変更',
      }),
    )
    const dialog = screen.getByRole('dialog')
    const unitPrice = within(dialog).getByRole('spinbutton', {
      name: '実際の単価（円）',
    })
    const quantity = within(dialog).getByRole('spinbutton', { name: '購入数' })
    await user.clear(unitPrice)
    await user.type(unitPrice, '-1')
    await user.clear(quantity)
    await user.type(quantity, '0')
    await user.click(
      within(dialog).getByRole('button', { name: '購入済みとして保存' }),
    )

    expect(
      screen.getByText('実際の単価は0以上の整数で入力してください。'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('購入数は1以上の整数で入力してください。'),
    ).toBeInTheDocument()
    expect(unitPrice).toHaveAttribute('aria-invalid', 'true')
    expect(quantity).toHaveAttribute('aria-invalid', 'true')
    expect(changeStatus).not.toHaveBeenCalled()
  })

  it('購入状態を変更後に再変更し、最終状態と状態別件数へ反映する', async () => {
    const user = userEvent.setup()
    const changeStatus = vi.fn(
      async (_itemId: string, command: { status: ItemRecord['status'] }) => ({
        ...unprocessedItem,
        ...command,
      }),
    )
    const controller: ShoppingModeController = {
      getCircleImage: vi.fn(),
      getSummary: vi.fn().mockResolvedValue(view),
      changeStatus,
    }
    renderPage(controller)

    const itemCard = await screen.findByRole('article', { name: '新刊セット' })
    await user.click(
      within(itemCard).getByRole('button', {
        name: '新刊セットを売り切れに変更',
      }),
    )

    await waitFor(() => {
      expect(
        within(itemCard).getByLabelText('現在の状態: 売り切れ'),
      ).toBeInTheDocument()
    })
    expect(screen.getByLabelText('未処理 0件')).toBeInTheDocument()
    expect(screen.getByLabelText('売り切れ 1件')).toBeInTheDocument()

    await user.click(
      within(itemCard).getByRole('button', {
        name: '新刊セットを見送りに変更',
      }),
    )

    await waitFor(() => {
      expect(
        within(itemCard).getByLabelText('現在の状態: 見送り'),
      ).toBeInTheDocument()
    })
    expect(changeStatus).toHaveBeenNthCalledWith(1, unprocessedItem.id, {
      status: 'sold-out',
    })
    expect(changeStatus).toHaveBeenNthCalledWith(2, unprocessedItem.id, {
      status: 'skipped',
    })
    expect(screen.getByLabelText('売り切れ 0件')).toBeInTheDocument()
    expect(screen.getByLabelText('見送り 1件')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      '購入状態を保存しました。',
    )
  })

  it('保存完了まで処理中を文字で通知し、成功後にだけ状態を確定する', async () => {
    const user = userEvent.setup()
    const saving = createDeferred<ItemRecord>()
    const changeStatus = vi.fn().mockReturnValue(saving.promise)
    const controller: ShoppingModeController = {
      getCircleImage: vi.fn(),
      getSummary: vi.fn().mockResolvedValue(view),
      changeStatus,
    }
    renderPage(controller)

    const itemCard = await screen.findByRole('article', { name: '新刊セット' })
    await user.click(
      within(itemCard).getByRole('button', {
        name: '新刊セットを売り切れに変更',
      }),
    )

    expect(screen.getByRole('status')).toHaveTextContent(
      '購入状態を保存しています。',
    )
    expect(
      within(itemCard).getByLabelText('現在の状態: 未処理'),
    ).toBeInTheDocument()
    expect(
      within(itemCard).getByRole('button', {
        name: '新刊セットを売り切れに変更',
      }),
    ).toBeDisabled()

    saving.resolve({ ...unprocessedItem, status: 'sold-out' })

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        '購入状態を保存しました。',
      )
    })
    expect(
      within(itemCard).getByLabelText('現在の状態: 売り切れ'),
    ).toBeInTheDocument()
  })

  it('保存失敗を文字で通知し、画面の以前の購入状態と集計を維持する', async () => {
    const user = userEvent.setup()
    const changeStatus = vi
      .fn()
      .mockRejectedValue(new StorageTransactionError())
    const controller: ShoppingModeController = {
      getCircleImage: vi.fn(),
      getSummary: vi.fn().mockResolvedValue(view),
      changeStatus,
    }
    renderPage(controller)

    const itemCard = await screen.findByRole('article', { name: '新刊セット' })
    await user.click(
      within(itemCard).getByRole('button', {
        name: '新刊セットを売り切れに変更',
      }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '保存されていません。時間をおいてもう一度お試しください。',
    )
    expect(
      within(itemCard).getByLabelText('現在の状態: 未処理'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('未処理 1件')).toBeInTheDocument()
    expect(screen.getByLabelText('売り切れ 0件')).toBeInTheDocument()
    expect(screen.getByText('実績合計')).toHaveTextContent(
      /実績合計\s+1,200円/,
    )
    expect(
      within(itemCard).getByRole('button', {
        name: '新刊セットを売り切れに変更',
      }),
    ).toBeEnabled()
  })
})
