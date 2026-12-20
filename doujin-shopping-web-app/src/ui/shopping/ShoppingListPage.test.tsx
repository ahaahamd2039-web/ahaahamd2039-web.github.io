import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { EventRouteController, type ShoppingListView } from '../../application'
import { ImageDecodeError, type CircleRecord, type Event } from '../../domain'
import { App } from '../App'
import type { ShoppingListController } from './ShoppingListPage'

const event: Event = {
  id: 'event-1',
  name: '夏の即売会',
  eventDate: '2027-08-15',
  venueName: '展示場',
  memo: '',
  createdAt: '2027-01-01T00:00:00.000Z',
  updatedAt: '2027-01-01T00:00:00.000Z',
}

const firstCircle: CircleRecord = {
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

const secondCircle: CircleRecord = {
  id: 'circle-2',
  eventId: event.id,
  name: '第二サークル',
  spaceNumber: 'B-02',
  priority: 'normal',
  manualOrder: 0,
  memo: '',
  referenceUrl: '',
  imageId: null,
  thumbnailImageId: null,
}

const view: ShoppingListView = {
  eventId: event.id,
  circles: [
    {
      circle: firstCircle,
      items: [
        {
          item: {
            id: 'item-1',
            circleId: firstCircle.id,
            name: '新刊セット',
            plannedUnitPrice: 600,
            desiredQuantity: 2,
            memo: '',
            imageId: null,
            status: 'unprocessed',
            actualUnitPrice: null,
            purchasedQuantity: null,
          },
          plannedAmount: 1_200,
        },
      ],
      plannedTotal: 1_200,
    },
    {
      circle: secondCircle,
      items: [
        {
          item: {
            id: 'item-2',
            circleId: secondCircle.id,
            name: '既刊',
            plannedUnitPrice: 300,
            desiredQuantity: 1,
            memo: '',
            imageId: null,
            status: 'unprocessed',
            actualUnitPrice: null,
            purchasedQuantity: null,
          },
          plannedAmount: 300,
        },
      ],
      plannedTotal: 300,
    },
  ],
  plannedTotal: 1_500,
  thumbnails: {},
}

function renderPage(controller: ShoppingListController) {
  const eventRouteController = new EventRouteController({
    get: vi.fn().mockResolvedValue(event),
  })

  return render(
    <MemoryRouter initialEntries={[`/events/${event.id}/list`]}>
      <App
        eventRouteController={eventRouteController}
        shoppingController={controller}
      />
    </MemoryRouter>,
  )
}

describe('ShoppingListPage', () => {
  it('サークルカード、頒布物、予定金額とイベント合計を表示して並べ替える', async () => {
    const user = userEvent.setup()
    const getShoppingList = vi.fn().mockResolvedValue(view)
    const controller: ShoppingListController = {
      getCircleImage: vi.fn(),
      getShoppingList,
      createCircle: vi.fn(),
      updateCircle: vi.fn(),
      createItem: vi.fn(),
      updateItem: vi.fn(),
      deleteCircle: vi.fn(),
      deleteItem: vi.fn(),
      reorderCircles: vi.fn(),
    }
    renderPage(controller)

    expect(
      await screen.findByRole('heading', { name: '第一サークル' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: '買い物リスト' }),
    ).toBeInTheDocument()
    expect(screen.getByText('夏の即売会')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '新刊セット' })).toBeInTheDocument()
    expect(screen.getByText('600円 × 2点')).toBeInTheDocument()
    expect(screen.getAllByText('1,200円')).toHaveLength(2)
    expect(screen.getByText('1,500円')).toBeInTheDocument()

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'サークルの並び順' }),
      'space-number',
    )

    await waitFor(() => {
      expect(getShoppingList).toHaveBeenLastCalledWith(event.id, 'space-number')
    })
  })

  it('手動操作で順序を保存し、成功後にカード順と手動順位を更新する', async () => {
    const user = userEvent.setup()
    const getShoppingList = vi.fn().mockResolvedValue(view)
    const reorderCircles = vi.fn().mockResolvedValue([
      { ...secondCircle, manualOrder: 0 },
      { ...firstCircle, manualOrder: 1 },
    ])
    const controller: ShoppingListController = {
      getCircleImage: vi.fn(),
      getShoppingList,
      createCircle: vi.fn(),
      updateCircle: vi.fn(),
      createItem: vi.fn(),
      updateItem: vi.fn(),
      deleteCircle: vi.fn(),
      deleteItem: vi.fn(),
      reorderCircles,
    }
    renderPage(controller)

    await screen.findByRole('heading', { name: '第一サークル' })
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'サークルの並び順' }),
      'manual',
    )
    const firstCard = await screen.findByRole('article', {
      name: '第一サークル',
    })
    await user.click(
      within(firstCard).getByRole('button', { name: '第一サークルを下へ移動' }),
    )

    await waitFor(() => {
      expect(reorderCircles).toHaveBeenCalledWith(event.id, [
        secondCircle.id,
        firstCircle.id,
      ])
    })
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['第二サークル', '第一サークル'])
    expect(screen.getByRole('status')).toHaveTextContent('手動順を保存しました。')
  })

  it('サークルの全項目と画像を保存し、再取得した値を編集フォームへ表示する', async () => {
    const user = userEvent.setup()
    const createdCircle: CircleRecord = {
      ...firstCircle,
      id: 'circle-new',
      name: '新規サークル',
      spaceNumber: '東A-10',
      priority: 'high',
      manualOrder: view.circles.length,
      memo: '立ち寄りメモ',
      referenceUrl: 'https://example.com/circle',
      imageId: 'circle-image-new',
    }
    const reloadedView: ShoppingListView = {
      ...view,
      circles: [
        ...view.circles,
        { circle: createdCircle, items: [], plannedTotal: 0 },
      ],
    }
    const createCircle = vi.fn().mockResolvedValue(createdCircle)
    const controller: ShoppingListController = {
      getCircleImage: vi.fn(),
      getShoppingList: vi.fn()
        .mockResolvedValueOnce(view)
        .mockResolvedValue(reloadedView),
      createCircle,
      updateCircle: vi.fn().mockResolvedValue(createdCircle),
      createItem: vi.fn(),
      updateItem: vi.fn(),
      deleteCircle: vi.fn(),
      deleteItem: vi.fn(),
      reorderCircles: vi.fn(),
    }
    renderPage(controller)

    await screen.findByRole('heading', { name: '第一サークル' })
    await user.click(screen.getByRole('button', { name: 'サークルを追加' }))
    await user.type(screen.getByLabelText('サークル名 *'), '新規サークル')
    await user.type(screen.getByLabelText('スペース番号'), '東A-10')
    await user.selectOptions(screen.getByLabelText('優先度'), 'high')
    await user.type(screen.getByLabelText('参照URL'), 'https://example.com/circle')
    await user.type(screen.getByLabelText('メモ'), '立ち寄りメモ')
    const image = new File(['png'], 'circle.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('拡大表示用の画像'), image)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))

    await waitFor(() => {
      expect(createCircle).toHaveBeenCalledWith(
        event.id,
        {
          name: '新規サークル',
          spaceNumber: '東A-10',
          priority: 'high',
          manualOrder: view.circles.length,
          memo: '立ち寄りメモ',
          referenceUrl: 'https://example.com/circle',
          imageId: null,
          thumbnailImageId: null,
        },
        { image, thumbnail: undefined },
      )
    })
    const createdCard = await screen.findByRole('article', { name: '新規サークル' })
    await user.click(within(createdCard).getByRole('button', { name: '編集' }))

    expect(screen.getByLabelText('サークル名 *')).toHaveValue('新規サークル')
    expect(screen.getByLabelText('スペース番号')).toHaveValue('東A-10')
    expect(screen.getByLabelText('優先度')).toHaveValue('high')
    expect(screen.getByLabelText('参照URL')).toHaveValue('https://example.com/circle')
    expect(screen.getByLabelText('メモ')).toHaveValue('立ち寄りメモ')
    expect(screen.getByText(/現在の画像は新しい画像を選ぶまで維持されます/)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('サークルを保存しました。')
  })

  it('頒布物編集フォームへ既存値を表示し、必須・数値エラー時は保存しない', async () => {
    const user = userEvent.setup()
    const updateItem = vi.fn().mockResolvedValue({
      ...view.circles[0].items[0].item,
      name: '新刊改訂版',
    })
    const controller: ShoppingListController = {
      getCircleImage: vi.fn(),
      getShoppingList: vi.fn().mockResolvedValue(view),
      createCircle: vi.fn(),
      updateCircle: vi.fn(),
      createItem: vi.fn(),
      updateItem,
      deleteCircle: vi.fn(),
      deleteItem: vi.fn(),
      reorderCircles: vi.fn(),
    }
    renderPage(controller)

    const itemHeading = await screen.findByRole('heading', { name: '新刊セット' })
    const itemRow = itemHeading.closest('li')
    expect(itemRow).not.toBeNull()
    await user.click(within(itemRow as HTMLLIElement).getByRole('button', { name: '編集' }))

    const name = screen.getByLabelText('頒布物名 *')
    const price = screen.getByLabelText('予定単価 *')
    await user.clear(name)
    await user.clear(price)
    await user.type(price, '-1')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))

    expect(await screen.findByText('頒布物名を入力してください。')).toBeInTheDocument()
    expect(updateItem).not.toHaveBeenCalled()

    await user.type(name, '新刊改訂版')
    await user.clear(price)
    await user.type(price, '800')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))

    await waitFor(() => {
      expect(updateItem).toHaveBeenCalledWith(
        'item-1',
        expect.objectContaining({
          name: '新刊改訂版',
          plannedUnitPrice: 800,
          desiredQuantity: 2,
        }),
      )
    })
  })

  it('頒布物の全項目を指定サークルへ保存し、画像入力欄を表示しない', async () => {
    const user = userEvent.setup()
    const createdItem = {
      id: 'item-new',
      circleId: firstCircle.id,
      name: '限定本',
      plannedUnitPrice: 900,
      desiredQuantity: 3,
      memo: '新刊と一緒に購入',
      imageId: null,
      status: 'unprocessed' as const,
      actualUnitPrice: null,
      purchasedQuantity: null,
    }
    const reloadedView: ShoppingListView = {
      ...view,
      circles: view.circles.map((circleView) =>
        circleView.circle.id === firstCircle.id
          ? {
              ...circleView,
              items: [
                ...circleView.items,
                { item: createdItem, plannedAmount: 2_700 },
              ],
              plannedTotal: 3_900,
            }
          : circleView,
      ),
      plannedTotal: 4_200,
    }
    const createItem = vi.fn().mockResolvedValue(createdItem)
    const controller: ShoppingListController = {
      getCircleImage: vi.fn(),
      getShoppingList: vi.fn()
        .mockResolvedValueOnce(view)
        .mockResolvedValue(reloadedView),
      createCircle: vi.fn(),
      updateCircle: vi.fn(),
      createItem,
      updateItem: vi.fn().mockResolvedValue(createdItem),
      deleteCircle: vi.fn(),
      deleteItem: vi.fn(),
      reorderCircles: vi.fn(),
    }
    renderPage(controller)

    const firstCard = await screen.findByRole('article', { name: '第一サークル' })
    await user.click(within(firstCard).getByRole('button', { name: '頒布物を追加' }))
    await user.type(screen.getByLabelText('頒布物名 *'), '限定本')
    await user.clear(screen.getByLabelText('予定単価 *'))
    await user.type(screen.getByLabelText('予定単価 *'), '900')
    await user.clear(screen.getByLabelText('希望数 *'))
    await user.type(screen.getByLabelText('希望数 *'), '3')
    await user.type(screen.getByLabelText('メモ'), '新刊と一緒に購入')
    expect(screen.queryByLabelText('画像')).not.toBeInTheDocument()
    expect(screen.queryByText(/JPEG/)).not.toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))

    await waitFor(() => {
      expect(createItem).toHaveBeenCalledWith(
        firstCircle.id,
        {
          name: '限定本',
          plannedUnitPrice: 900,
          desiredQuantity: 3,
          memo: '新刊と一緒に購入',
        },
      )
    })
    const itemHeading = await screen.findByRole('heading', { name: '限定本' })
    const itemRow = itemHeading.closest('li')
    expect(itemRow).not.toBeNull()
    await user.click(within(itemRow as HTMLLIElement).getByRole('button', { name: '編集' }))

    expect(screen.getByLabelText('頒布物名 *')).toHaveValue('限定本')
    expect(screen.getByLabelText('予定単価 *')).toHaveValue(900)
    expect(screen.getByLabelText('希望数 *')).toHaveValue(3)
    expect(screen.getByLabelText('メモ')).toHaveValue('新刊と一緒に購入')
  })

  it('必須・数値・URLの入力エラーを表示し、不正なデータを保存しない', async () => {
    const user = userEvent.setup()
    const createCircle = vi.fn()
    const createItem = vi.fn()
    const controller: ShoppingListController = {
      getCircleImage: vi.fn(),
      getShoppingList: vi.fn().mockResolvedValue(view),
      createCircle,
      updateCircle: vi.fn(),
      createItem,
      updateItem: vi.fn(),
      deleteCircle: vi.fn(),
      deleteItem: vi.fn(),
      reorderCircles: vi.fn(),
    }
    renderPage(controller)

    await screen.findByRole('heading', { name: '第一サークル' })
    await user.click(screen.getByRole('button', { name: 'サークルを追加' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))

    expect(screen.getByText('サークル名を入力してください。')).toBeInTheDocument()
    await user.type(screen.getByLabelText('サークル名 *'), 'URL確認サークル')
    await user.type(screen.getByLabelText('参照URL'), 'ftp://example.com')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))

    expect(screen.getByText('参照URLはHTTPまたはHTTPSのURLを入力してください。')).toBeInTheDocument()
    expect(createCircle).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'キャンセル' }))

    const firstCard = screen.getByRole('article', { name: '第一サークル' })
    await user.click(within(firstCard).getByRole('button', { name: '頒布物を追加' }))
    await user.clear(screen.getByLabelText('予定単価 *'))
    await user.type(screen.getByLabelText('予定単価 *'), '-1')
    await user.clear(screen.getByLabelText('希望数 *'))
    await user.type(screen.getByLabelText('希望数 *'), '0')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))

    expect(screen.getByText('頒布物名を入力してください。')).toBeInTheDocument()
    await user.type(screen.getByLabelText('頒布物名 *'), '入力検証本')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))
    expect(screen.getByText('予定単価は0以上の整数で入力してください。')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('予定単価 *'))
    await user.type(screen.getByLabelText('予定単価 *'), '0')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))
    expect(screen.getByText('希望数は1以上の整数で入力してください。')).toBeInTheDocument()
    expect(createItem).not.toHaveBeenCalled()
  })

  it('削除対象を明示して確認前は削除せず、確認後だけ対象を削除する', async () => {
    const user = userEvent.setup()
    const deleteCircle = vi.fn().mockResolvedValue(undefined)
    const deleteItem = vi.fn().mockResolvedValue(undefined)
    const controller: ShoppingListController = {
      getCircleImage: vi.fn(),
      getShoppingList: vi.fn().mockResolvedValue(view),
      createCircle: vi.fn(),
      updateCircle: vi.fn(),
      createItem: vi.fn(),
      updateItem: vi.fn(),
      deleteCircle,
      deleteItem,
      reorderCircles: vi.fn(),
    }
    renderPage(controller)

    await screen.findByRole('heading', { name: '新刊セット' })
    await user.click(screen.getByRole('button', { name: '新刊セットを削除' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('「新刊セット」を削除します')
    expect(deleteItem).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(deleteItem).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '新刊セットを削除' }))
    await user.click(screen.getByRole('button', { name: '頒布物を削除' }))
    await waitFor(() => expect(deleteItem).toHaveBeenCalledWith('item-1'))
    expect(screen.getByRole('status')).toHaveTextContent('頒布物を削除しました。')

    await screen.findByRole('heading', { name: '第一サークル' })
    await user.click(screen.getByRole('button', { name: '第一サークルを削除' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('「第一サークル」を削除します')
    expect(deleteCircle).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'サークルを削除' }))
    await waitFor(() => expect(deleteCircle).toHaveBeenCalledWith('circle-1'))
  })

  it('画像デコード失敗を表示し、既存画像を参照する編集値と画面を維持する', async () => {
    const user = userEvent.setup()
    const circleWithImage = { ...firstCircle, imageId: 'existing-image' }
    const imageView: ShoppingListView = {
      ...view,
      circles: view.circles.map((circleView) =>
        circleView.circle.id === firstCircle.id
          ? { ...circleView, circle: circleWithImage }
          : circleView,
      ),
    }
    const decodeError = new ImageDecodeError('画像を読み取れませんでした。')
    const updateCircle = vi.fn().mockRejectedValue(decodeError)
    const controller: ShoppingListController = {
      getCircleImage: vi.fn(),
      getShoppingList: vi.fn().mockResolvedValue(imageView),
      createCircle: vi.fn(),
      updateCircle,
      createItem: vi.fn(),
      updateItem: vi.fn(),
      deleteCircle: vi.fn(),
      deleteItem: vi.fn(),
      reorderCircles: vi.fn(),
    }
    renderPage(controller)

    const card = await screen.findByRole('article', { name: '第一サークル' })
    await user.click(within(card).getAllByRole('button', { name: '編集' })[0])
    const brokenImage = new File(['broken'], 'broken.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('拡大表示用の画像'), brokenImage)
    await user.type(screen.getByLabelText('メモ'), '保存してはいけない変更')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))

    const alerts = await screen.findAllByRole('alert')
    expect(alerts.some((alert) => alert.textContent?.includes('画像を読み取れませんでした。'))).toBe(true)
    expect(updateCircle).toHaveBeenCalledWith(
      firstCircle.id,
      expect.objectContaining({ imageId: 'existing-image' }),
      { image: brokenImage, thumbnail: undefined },
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '第一サークル' })).toBeInTheDocument()
  })
})
