import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { EventRouteController, type MapPageView } from '../../application'
import {
  ImageDecodeError,
  type Circle,
  type Event,
  type Image,
  type Item,
  type Marker,
  type VenueMap,
} from '../../domain'
import { App } from '../App'
import type { MapImageUrls, MapPageController } from './MapPage'

const event: Event = {
  id: 'event-map-page',
  name: '夏の即売会',
  eventDate: '2027-08-15',
  venueName: '展示場',
  memo: '',
  createdAt: '2027-01-01T00:00:00.000Z',
  updatedAt: '2027-01-01T00:00:00.000Z',
}

const firstMap: VenueMap = {
  id: 'map-east',
  eventId: event.id,
  name: '東ホール',
  imageId: 'image-east',
  order: 0,
}
const secondMap: VenueMap = {
  id: 'map-west',
  eventId: event.id,
  name: '西ホール',
  imageId: 'image-west',
  order: 1,
}
const image = (id: string): Image => ({
  id,
  data: new Blob([id], { type: 'image/png' }),
  mimeType: 'image/png',
  width: 400,
  height: 200,
})
const placedCircle: Circle = {
  id: 'circle-placed',
  eventId: event.id,
  name: '配置済みサークル',
  spaceNumber: '東A-01',
  priority: 'high',
  manualOrder: 0,
  memo: '',
  referenceUrl: '',
  imageId: null,
  thumbnailImageId: null,
}
const unplacedCircle: Circle = {
  ...placedCircle,
  id: 'circle-unplaced',
  name: '未配置サークル',
  spaceNumber: '西B-02',
  manualOrder: 1,
}
const item: Item = {
  id: 'item-1',
  circleId: placedCircle.id,
  name: '新刊セット',
  plannedUnitPrice: 800,
  desiredQuantity: 1,
  memo: '',
  imageId: null,
  status: 'purchased',
  actualUnitPrice: 800,
  purchasedQuantity: 1,
}
const marker: Marker = {
  id: 'marker-1',
  mapId: firstMap.id,
  circleId: placedCircle.id,
  xRatio: 0.25,
  yRatio: 0.5,
}
const view: MapPageView = {
  maps: [
    {
      map: firstMap,
      image: image(firstMap.imageId),
      markers: [{ marker, circle: placedCircle, items: [item] }],
    },
    {
      map: secondMap,
      image: image(secondMap.imageId),
      markers: [],
    },
  ],
  unplacedCircles: [unplacedCircle],
}

function createController(overrides: Partial<MapPageController> = {}): MapPageController {
  return {
    getMapPage: vi.fn().mockResolvedValue(view),
    addMap: vi.fn().mockResolvedValue(secondMap),
    deleteMap: vi.fn().mockResolvedValue(undefined),
    placeMarker: vi.fn().mockResolvedValue({
      id: 'marker-new',
      mapId: firstMap.id,
      circleId: unplacedCircle.id,
      xRatio: 0.5,
      yRatio: 0.5,
    }),
    moveMarker: vi.fn().mockResolvedValue(marker),
    ...overrides,
  }
}

function renderPage(controller: MapPageController) {
  let urlNumber = 0
  const imageUrls: MapImageUrls = {
    create: vi.fn(() => `blob:map-${++urlNumber}`),
    release: vi.fn(),
  }
  const eventRouteController = new EventRouteController({
    get: vi.fn().mockResolvedValue(event),
  })
  const rendered = render(
    <MemoryRouter initialEntries={[`/events/${event.id}/maps`]}>
      <App
        eventRouteController={eventRouteController}
        mapController={controller}
        mapImageUrls={imageUrls}
      />
    </MemoryRouter>,
  )
  return { ...rendered, imageUrls }
}

describe('MapPage', () => {
  it('複数マップを切り替え、登録フォームから対応画像を保存する', async () => {
    const user = userEvent.setup()
    const controller = createController()
    const { imageUrls } = renderPage(controller)

    expect(await screen.findByRole('img', { name: '東ホールの会場配置図' })).toBeInTheDocument()
    await user.selectOptions(
      screen.getByRole('combobox', { name: '表示するマップ' }),
      secondMap.id,
    )
    expect(await screen.findByRole('img', { name: '西ホールの会場配置図' })).toBeInTheDocument()
    expect(imageUrls.release).toHaveBeenCalledWith('blob:map-1')

    const file = new File(['map-image'], 'new-map.png', { type: 'image/png' })
    await user.type(screen.getByRole('textbox', { name: '会場マップ名' }), '南ホール')
    await user.upload(screen.getByLabelText('会場マップ画像'), file)
    await user.click(screen.getByRole('button', { name: '登録' }))

    await waitFor(() => {
      expect(controller.addMap).toHaveBeenCalledWith(event.id, file, '南ホール')
    })
    expect(screen.getByRole('status')).toHaveTextContent('会場マップを登録しました。')
  })

  it('未配置サークルを選んだ後のタップ位置へマーカーを配置する', async () => {
    const user = userEvent.setup()
    const controller = createController()
    const { container } = renderPage(controller)

    await screen.findByRole('img', { name: '東ホールの会場配置図' })
    await user.selectOptions(
      screen.getByRole('combobox', { name: '配置するサークル' }),
      unplacedCircle.id,
    )
    const viewport = container.querySelector('.map-canvas__viewport')
    expect(viewport).not.toBeNull()
    fireEvent.pointerDown(viewport as Element, {
      pointerId: 1,
      clientX: 200,
      clientY: 100,
    })
    fireEvent.pointerUp(viewport as Element, {
      pointerId: 1,
      clientX: 200,
      clientY: 100,
    })

    await waitFor(() => {
      expect(controller.placeMarker).toHaveBeenCalledWith(
        firstMap.id,
        unplacedCircle.id,
        { xRatio: 0.5, yRatio: 0.5 },
      )
    })
  })

  it('マーカーをドラッグした位置へ移動して保存結果を表示する', async () => {
    const movedMarker: Marker = {
      ...marker,
      xRatio: 0.75,
      yRatio: 0.25,
    }
    const controller = createController({
      moveMarker: vi.fn().mockResolvedValue(movedMarker),
    })
    renderPage(controller)
    const markerButton = await screen.findByRole('button', {
      name: '配置済みサークルのマーカーを移動',
    })

    fireEvent.pointerDown(markerButton, {
      pointerId: 3,
      clientX: 100,
      clientY: 100,
    })
    fireEvent.pointerMove(markerButton, {
      pointerId: 3,
      clientX: 300,
      clientY: 50,
    })
    fireEvent.pointerUp(markerButton, {
      pointerId: 3,
      clientX: 300,
      clientY: 50,
    })

    await waitFor(() => {
      expect(controller.moveMarker).toHaveBeenCalledWith(marker.id, {
        xRatio: 0.75,
        yRatio: 0.25,
      })
    })
    expect(markerButton).toHaveStyle({ left: '300px', top: '50px' })
    expect(screen.getByRole('status')).toHaveTextContent(
      'マーカー位置を保存しました。',
    )
  })

  it('マーカー選択時にサークル、スペース番号、頒布物、購入状態を表示する', async () => {
    renderPage(createController())
    const markerButton = await screen.findByRole('button', {
      name: '配置済みサークルのマーカーを移動',
    })

    fireEvent.pointerDown(markerButton, {
      pointerId: 2,
      clientX: 100,
      clientY: 100,
    })
    fireEvent.pointerUp(markerButton, {
      pointerId: 2,
      clientX: 100,
      clientY: 100,
    })

    const details = await screen.findByRole('complementary', {
      name: '配置済みサークル',
    })
    expect(details).toHaveTextContent('スペース番号: 東A-01')
    expect(within(details).getByText('新刊セット')).toBeInTheDocument()
    expect(within(details).getByText('購入済み')).toBeInTheDocument()
  })

  it('削除対象を確認し、確認後は対象マップだけを画面から除く', async () => {
    const user = userEvent.setup()
    const remainingView: MapPageView = {
      maps: [view.maps[1]],
      unplacedCircles: view.unplacedCircles,
    }
    const getMapPage = vi
      .fn<MapPageController['getMapPage']>()
      .mockResolvedValueOnce(view)
      .mockResolvedValueOnce(remainingView)
    const controller = createController({ getMapPage })
    renderPage(controller)

    await screen.findByRole('img', { name: '東ホールの会場配置図' })
    await user.click(screen.getByRole('button', { name: 'このマップを削除' }))
    const dialog = screen.getByRole('alertdialog', {
      name: '会場マップを削除しますか？',
    })
    expect(dialog).toHaveTextContent('「東ホール」')
    expect(controller.deleteMap).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: '会場マップを削除' }))
    await waitFor(() => expect(controller.deleteMap).toHaveBeenCalledWith(firstMap.id))
    expect(
      await screen.findByRole('img', { name: '西ホールの会場配置図' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('option', { name: '東ホール' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      '会場マップを削除しました。',
    )
  })

  it('破損画像の登録に失敗しても既存マップと選択状態を維持する', async () => {
    const user = userEvent.setup()
    const controller = createController({
      addMap: vi.fn().mockRejectedValue(new ImageDecodeError()),
    })
    const { imageUrls } = renderPage(controller)

    const existingImage = await screen.findByRole('img', {
      name: '東ホールの会場配置図',
    })
    const brokenFile = new File(['broken-image'], 'broken.png', {
      type: 'image/png',
    })
    await user.type(
      screen.getByRole('textbox', { name: '会場マップ名' }),
      '破損マップ',
    )
    await user.upload(screen.getByLabelText('会場マップ画像'), brokenFile)
    await user.click(screen.getByRole('button', { name: '登録' }))

    await waitFor(() => {
      expect(controller.addMap).toHaveBeenCalledWith(
        event.id,
        brokenFile,
        '破損マップ',
      )
    })
    expect(screen.getByRole('img', { name: '東ホールの会場配置図' })).toBe(
      existingImage,
    )
    expect(
      screen.getByRole('combobox', { name: '表示するマップ' }),
    ).toHaveValue(firstMap.id)
    expect(imageUrls.release).not.toHaveBeenCalled()
    expect(screen.getByText('画像を読み取れませんでした。対応形式とファイル内容を確認してください。', {
      selector: '.form-field__error',
    })).toBeInTheDocument()
  })
})
