import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { MapCanvas, type MapCanvasProps } from './MapCanvas'

const marker = {
  id: 'marker-1',
  label: 'サークルA',
  xRatio: 0.25,
  yRatio: 0.5,
}

function renderCanvas(overrides: Partial<MapCanvasProps> = {}) {
  const props: MapCanvasProps = {
    imageUrl: 'blob:map-image',
    imageAlt: '東ホール配置図',
    imageWidth: 400,
    imageHeight: 200,
    markers: [marker],
    onMoveMarker: vi.fn(),
    ...overrides,
  }
  return { ...render(<MapCanvas {...props} />), props }
}

describe('MapCanvas', () => {
  it('画像とマーカーを同じ変換コンテナーへ描画する', () => {
    renderCanvas()

    const image = screen.getByRole('img', { name: '東ホール配置図' })
    const markerButton = screen.getByRole('button', {
      name: 'サークルAのマーカーを移動',
    })
    const transformContainer = image.closest('.map-canvas__transform')

    expect(transformContainer).not.toBeNull()
    expect(transformContainer).toContainElement(markerButton)
    expect(markerButton).toHaveStyle({ left: '100px', top: '100px' })
  })

  it('ズーム・パン後も画像とマーカーの相対位置を共通変換内で維持する', () => {
    const { container } = renderCanvas()
    const image = screen.getByRole('img', { name: '東ホール配置図' })
    const markerButton = screen.getByRole('button', {
      name: 'サークルAのマーカーを移動',
    })
    const transformContainer = container.querySelector(
      '.map-canvas__transform',
    )

    fireEvent.click(screen.getByRole('button', { name: '拡大' }))
    fireEvent.click(screen.getByRole('button', { name: '右へ移動' }))

    expect(transformContainer).toContainElement(image)
    expect(transformContainer).toContainElement(markerButton)
    expect(transformContainer).toHaveStyle({
      transform: 'translate(-48px, 0px) scale(1.25)',
    })
    expect(markerButton).toHaveStyle({ left: '100px', top: '100px' })

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }))
    expect(transformContainer).toHaveStyle({
      transform: 'translate(0px, 0px) scale(1)',
    })
    expect(markerButton).toHaveStyle({ left: '100px', top: '100px' })
  })

  it('拡大・移動後のポインター位置を逆変換してマーカー配置を依頼する', async () => {
    const onPlaceMarker = vi.fn()
    const { container } = renderCanvas({ onPlaceMarker })
    const viewport = container.querySelector('.map-canvas__viewport')
    expect(viewport).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '拡大' }))
    fireEvent.click(screen.getByRole('button', { name: '右へ移動' }))
    fireEvent.pointerDown(viewport as Element, {
      pointerId: 1,
      clientX: 202,
      clientY: 125,
    })
    fireEvent.pointerUp(viewport as Element, {
      pointerId: 1,
      clientX: 202,
      clientY: 125,
    })

    await waitFor(() => {
      expect(onPlaceMarker).toHaveBeenCalledWith({
        xRatio: 0.5,
        yRatio: 0.5,
      })
    })
  })

  it('タップしたマーカーを選択し、位置保存は行わない', () => {
    const onMoveMarker = vi.fn()
    const onSelectMarker = vi.fn()
    renderCanvas({ onMoveMarker, onSelectMarker })
    const markerButton = screen.getByRole('button', {
      name: 'サークルAのマーカーを移動',
    })

    fireEvent.pointerDown(markerButton, {
      pointerId: 9,
      clientX: 100,
      clientY: 100,
    })
    fireEvent.pointerUp(markerButton, {
      pointerId: 9,
      clientX: 100,
      clientY: 100,
    })

    expect(onSelectMarker).toHaveBeenCalledWith('marker-1')
    expect(onMoveMarker).not.toHaveBeenCalled()
  })

  it('ドラッグ終了位置を逆変換して対象マーカーの移動を保存する', async () => {
    const onMoveMarker = vi.fn()
    renderCanvas({ onMoveMarker })
    const markerButton = screen.getByRole('button', {
      name: 'サークルAのマーカーを移動',
    })

    fireEvent.pointerDown(markerButton, {
      pointerId: 7,
      clientX: 100,
      clientY: 100,
    })
    fireEvent.pointerMove(markerButton, {
      pointerId: 7,
      clientX: 300,
      clientY: 50,
    })
    fireEvent.pointerUp(markerButton, {
      pointerId: 7,
      clientX: 300,
      clientY: 50,
    })

    await waitFor(() => {
      expect(onMoveMarker).toHaveBeenCalledWith('marker-1', {
        xRatio: 0.75,
        yRatio: 0.25,
      })
    })
    expect(markerButton).toHaveStyle({ left: '300px', top: '50px' })
  })
})
