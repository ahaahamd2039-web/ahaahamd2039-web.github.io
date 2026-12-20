import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import {
  EventRouteController,
  type PurchaseView,
  type ShoppingListView,
} from '../../application'
import type { CircleRecord, Event, Image } from '../../domain'
import { App } from '../App'
import type { ShoppingModeController } from '../purchase/ShoppingModePage'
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

function circle(overrides: Partial<CircleRecord>): CircleRecord {
  return {
    id: 'circle-1',
    eventId: event.id,
    name: '画像ありサークル',
    spaceNumber: 'A-01',
    priority: 'high',
    manualOrder: 0,
    memo: '',
    referenceUrl: '',
    imageId: 'image-1',
    thumbnailImageId: 'thumb-1',
    ...overrides,
  }
}

const withImage = circle({})
const withoutImage = circle({
  id: 'circle-2',
  name: '画像なしサークル',
  imageId: null,
  thumbnailImageId: null,
})
// サムネイルだけを持つ旧データ・特殊データ。拡大画像がないのでボタンにしない。
const thumbnailOnly = circle({
  id: 'circle-3',
  name: 'サムネイルのみサークル',
  imageId: null,
  thumbnailImageId: 'thumb-3',
})

function image(id: string): Image {
  return {
    id,
    data: new Blob([id], { type: 'image/png' }),
    mimeType: 'image/png',
    width: 100,
    height: 100,
  }
}

function createUrls() {
  let count = 0
  return {
    create: vi.fn((blob: Blob) => `blob:test-${(count += 1)}-${blob.size}`),
    release: vi.fn(),
  }
}

function item(circleId: string) {
  return {
    id: `item-${circleId}`,
    circleId,
    name: `頒布物-${circleId}`,
    plannedUnitPrice: 100,
    desiredQuantity: 1,
    memo: '',
    imageId: null,
    status: 'unprocessed' as const,
    actualUnitPrice: null,
    purchasedQuantity: null,
  }
}

const circles = [withImage, withoutImage, thumbnailOnly]

const listView: ShoppingListView = {
  eventId: event.id,
  circles: circles.map((record) => ({
    circle: record,
    items: [{ item: item(record.id), plannedAmount: 100 }],
    plannedTotal: 100,
  })),
  plannedTotal: 300,
  thumbnails: { 'circle-1': image('thumb-1'), 'circle-3': image('thumb-3') },
}

const purchaseView: PurchaseView = {
  eventId: event.id,
  filter: 'all',
  items: circles.map((record) => ({
    circle: record,
    item: item(record.id),
    actualAmount: 0,
  })),
  counts: { unprocessed: 3, purchased: 0, 'sold-out': 0, skipped: 0 },
  actualTotal: 0,
  thumbnails: listView.thumbnails,
}

function listController(
  overrides: Partial<ShoppingListController> = {},
): ShoppingListController {
  return {
    getShoppingList: vi.fn().mockResolvedValue(listView),
    getCircleImage: vi.fn().mockResolvedValue(image('image-1')),
    createCircle: vi.fn(),
    updateCircle: vi.fn(),
    createItem: vi.fn(),
    updateItem: vi.fn(),
    deleteCircle: vi.fn(),
    deleteItem: vi.fn(),
    reorderCircles: vi.fn(),
    ...overrides,
  }
}

function shopController(
  overrides: Partial<ShoppingModeController> = {},
): ShoppingModeController {
  return {
    getSummary: vi.fn().mockResolvedValue(purchaseView),
    getCircleImage: vi.fn().mockResolvedValue(image('image-1')),
    changeStatus: vi.fn(),
    ...overrides,
  }
}

function renderPage(
  route: 'list' | 'shop',
  controllers: {
    shopping?: ShoppingListController
    purchase?: ShoppingModeController
  },
  urls = createUrls(),
) {
  const eventRouteController = new EventRouteController({
    get: vi.fn().mockResolvedValue(event),
  })
  const view = render(
    <MemoryRouter initialEntries={[`/events/${event.id}/${route}`]}>
      <App
        eventRouteController={eventRouteController}
        shoppingController={controllers.shopping}
        purchaseController={controllers.purchase}
        mapImageUrls={urls}
      />
    </MemoryRouter>,
  )
  return { ...view, urls }
}

type TestController = {
  getCircleImage: ReturnType<typeof vi.fn>
}

const pages: Array<{
  heading: string
  make: () => TestController
  show: (
    controller: TestController,
    urls?: ReturnType<typeof createUrls>,
  ) => ReturnType<typeof renderPage>
}> = [
  {
    heading: '買い物リスト',
    make: () => listController() as unknown as TestController,
    show: (controller, urls) =>
      renderPage('list', { shopping: controller as unknown as ShoppingListController }, urls),
  },
  {
    heading: '買い物モード',
    make: () => shopController() as unknown as TestController,
    show: (controller, urls) =>
      renderPage('shop', { purchase: controller as unknown as ShoppingModeController }, urls),
  },
]

describe.each(pages)('サークル画像の拡大表示（$heading）', (page) => {
  it('サムネイルをサークル名の隣に表示し、画像のあるサークルだけを拡大ボタンにする', async () => {
    page.show(page.make())

    const button = await screen.findByRole('button', {
      name: '画像ありサークルの画像を拡大',
    })
    // サムネイルは装飾画像（alt空）で、名前はボタン側のaria-labelが担う。
    await waitFor(() =>
      expect(button.querySelector('img')).toHaveAttribute(
        'src',
        expect.stringMatching(/^blob:test-/),
      ),
    )
    // 画像なしは何も表示せず、サムネイルだけのサークルもボタンにしない。
    expect(
      screen.queryByRole('button', { name: /画像なしサークルの画像を拡大/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /サムネイルのみサークルの画像を拡大/ }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '画像なしサークル' })).toBeInTheDocument()
  })

  it('ダイアログを開くまで拡大画像を読み込まず、クリックで開いて閉じるボタンで閉じる', async () => {
    const user = userEvent.setup()
    const controller = page.make()
    const { urls } = page.show(controller)

    const button = await screen.findByRole('button', {
      name: '画像ありサークルの画像を拡大',
    })
    expect(controller.getCircleImage).not.toHaveBeenCalled()

    await user.click(button)

    const dialog = await screen.findByRole('dialog', { name: '画像ありサークルの画像' })
    expect(controller.getCircleImage).toHaveBeenCalledWith('circle-1')
    expect(await within(dialog).findByRole('img', { name: '画像ありサークルの画像' }))
      .toHaveAttribute('src', expect.stringMatching(/^blob:test-/))
    const creations = urls.create.mock.calls.length

    await user.click(within(dialog).getByRole('button', { name: '閉じる' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(urls.release).toHaveBeenCalledTimes(1)
    expect(urls.create).toHaveBeenCalledTimes(creations)
    expect(button).toHaveFocus()
  })

  it('EnterキーとSpaceキーで開き、Escapeで閉じる', async () => {
    const user = userEvent.setup()
    page.show(page.make())

    const button = await screen.findByRole('button', {
      name: '画像ありサークルの画像を拡大',
    })
    button.focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button).toHaveFocus()

    await user.keyboard(' ')
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ダイアログの外側（背景）をタップすると閉じ、内側のタップでは閉じない', async () => {
    const user = userEvent.setup()
    page.show(page.make())

    await user.click(
      await screen.findByRole('button', { name: '画像ありサークルの画像を拡大' }),
    )
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('heading'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByTestId('circle-image-backdrop'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('画像の読み込みに失敗しても画面を壊さず、メッセージを表示して閉じられる', async () => {
    const user = userEvent.setup()
    const controller = page.make()
    controller.getCircleImage.mockRejectedValue(new Error('失敗'))
    page.show(controller)

    await user.click(
      await screen.findByRole('button', { name: '画像ありサークルの画像を拡大' }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('画像を読み込めませんでした。')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('画面を離れるときにサムネイルのObject URLを解放する', async () => {
    const view = page.show(page.make())
    await screen.findByRole('button', { name: '画像ありサークルの画像を拡大' })
    const created = view.urls.create.mock.calls.length
    expect(created).toBe(2)

    view.unmount()

    await waitFor(() => expect(view.urls.release).toHaveBeenCalledTimes(created))
  })
})

describe('サークルフォームのサムネイル', () => {
  async function openEdit(
    controller: ShoppingListController,
    circleName: string,
  ) {
    const user = userEvent.setup()
    const view = renderPage('list', { shopping: controller })
    const card = await screen.findByRole('article', { name: circleName })
    await user.click(within(card).getAllByRole('button', { name: '編集' })[0])
    return { user, ...view }
  }

  it('新規サークルでサムネイルを選ぶとプレビューを表示し、取り消すと保存対象から外れる', async () => {
    const user = userEvent.setup()
    const createCircle = vi.fn().mockResolvedValue(withoutImage)
    const controller = listController({ createCircle })
    const { urls } = renderPage('list', { shopping: controller })

    await user.click(await screen.findByRole('button', { name: 'サークルを追加' }))
    await user.type(screen.getByLabelText('サークル名 *'), '新規')
    const file = new File(['thumb'], 'thumb.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('サムネイル画像'), file)

    expect(screen.getByRole('img', { name: '選択したサムネイルのプレビュー' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '選択を取り消す' }))
    expect(screen.queryByRole('img', { name: '選択したサムネイルのプレビュー' })).not.toBeInTheDocument()
    expect(urls.release).toHaveBeenCalled()

    await user.upload(screen.getByLabelText('サムネイル画像'), file)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保存' }))

    await waitFor(() => {
      expect(createCircle).toHaveBeenCalledWith(
        event.id,
        expect.objectContaining({ imageId: null, thumbnailImageId: null }),
        { image: undefined, thumbnail: file },
      )
    })
  })

  it('編集時に現在のサムネイルを表示し、削除指定でthumbnailImageIdをnullにして保存する', async () => {
    const updateCircle = vi.fn().mockResolvedValue({ ...withImage, thumbnailImageId: null })
    const { user } = await openEdit(listController({ updateCircle }), '画像ありサークル')

    const dialog = screen.getByRole('dialog')
    await waitFor(() =>
      expect(within(dialog).getByRole('img', { name: '現在のサムネイル' })).toBeInTheDocument(),
    )
    await user.click(within(dialog).getByRole('button', { name: 'サムネイルを削除' }))
    expect(within(dialog).queryByRole('img', { name: '現在のサムネイル' })).not.toBeInTheDocument()
    expect(within(dialog).getByText('保存するとサムネイルが削除されます。')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    await waitFor(() => {
      expect(updateCircle).toHaveBeenCalledWith(
        'circle-1',
        expect.objectContaining({ imageId: 'image-1', thumbnailImageId: null }),
        { image: undefined, thumbnail: undefined },
      )
    })
  })

  it('削除指定を取り消すと既存のサムネイル参照を維持し、新しい画像の選択は削除指定より優先する', async () => {
    const updateCircle = vi.fn().mockResolvedValue(withImage)
    const { user } = await openEdit(listController({ updateCircle }), '画像ありサークル')
    const dialog = screen.getByRole('dialog')

    await waitFor(() =>
      expect(within(dialog).getByRole('img', { name: '現在のサムネイル' })).toBeInTheDocument(),
    )
    await user.click(within(dialog).getByRole('button', { name: 'サムネイルを削除' }))
    await user.click(within(dialog).getByRole('button', { name: '削除を取り消す' }))
    expect(within(dialog).getByRole('img', { name: '現在のサムネイル' })).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'サムネイルを削除' }))
    const replacement = new File(['new'], 'new.webp', { type: 'image/webp' })
    await user.upload(within(dialog).getByLabelText('サムネイル画像'), replacement)
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    await waitFor(() => {
      expect(updateCircle).toHaveBeenCalledWith(
        'circle-1',
        expect.objectContaining({ thumbnailImageId: 'thumb-1' }),
        { image: undefined, thumbnail: replacement },
      )
    })
  })

  it('サムネイル未登録のサークルでは編集時にプレビューや削除ボタンを表示しない', async () => {
    const { user } = await openEdit(listController(), '画像なしサークル')
    const dialog = screen.getByRole('dialog')

    expect(within(dialog).queryByRole('button', { name: 'サムネイルを削除' })).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText('サムネイル画像')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
  })
})
