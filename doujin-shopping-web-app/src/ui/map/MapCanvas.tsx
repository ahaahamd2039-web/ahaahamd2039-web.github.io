import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import {
  toNormalizedPoint,
  type Id,
  type NormalizedPoint,
  type ScreenPoint,
  type ViewTransform,
} from '../../domain'
import './MapCanvas.css'

const MIN_SCALE = 0.5
const MAX_SCALE = 4
const ZOOM_FACTOR = 1.25
const PAN_STEP = 48
const DRAG_THRESHOLD = 3

export type MapCanvasMarker = NormalizedPoint & {
  id: Id
  label: string
}

export interface MapCanvasProps {
  imageUrl: string
  imageAlt: string
  imageWidth: number
  imageHeight: number
  markers: readonly MapCanvasMarker[]
  onPlaceMarker?: (position: NormalizedPoint) => Promise<void> | void
  onMoveMarker: (
    markerId: Id,
    position: NormalizedPoint,
  ) => Promise<void> | void
  onSelectMarker?: (markerId: Id) => void
  selectedMarkerId?: Id | null
  onSaveError?: (error: unknown) => void
}

type PanGesture = {
  previous: ScreenPoint
  moved: boolean
  hadMultiplePointers: boolean
}

type PinchGesture = {
  distance: number
  midpoint: ScreenPoint
  transform: ViewTransform
}

type MarkerGesture = {
  markerId: Id
  pointerId: number
  start: ScreenPoint
  moved: boolean
  originalPosition: NormalizedPoint
}

function capturePointer(element: HTMLElement, pointerId: number): void {
  try {
    element.setPointerCapture(pointerId)
  } catch {
    // 一部のテスト環境やPointer Events未対応環境ではキャプチャできない。
  }
}

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}

function distance(left: ScreenPoint, right: ScreenPoint): number {
  return Math.hypot(right.x - left.x, right.y - left.y)
}

function midpoint(left: ScreenPoint, right: ScreenPoint): ScreenPoint {
  return {
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
  }
}

/**
 * 会場画像とマーカーへ同じ変換を適用し、パン・ズームと座標保存を扱う。
 */
export function MapCanvas({
  imageUrl,
  imageAlt,
  imageWidth,
  imageHeight,
  markers,
  onPlaceMarker,
  onMoveMarker,
  onSelectMarker,
  selectedMarkerId = null,
  onSaveError,
}: MapCanvasProps) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const [transform, setTransform] = useState<ViewTransform>({
    imageWidth,
    imageHeight,
    scale: 1,
    translateX: 0,
    translateY: 0,
  })
  const transformRef = useRef(transform)
  transformRef.current = transform

  const activePointers = useRef(new Map<number, ScreenPoint>())
  const panGesture = useRef<PanGesture | null>(null)
  const pinchGesture = useRef<PinchGesture | null>(null)
  const markerGesture = useRef<MarkerGesture | null>(null)
  const [markerOverrides, setMarkerOverrides] = useState<
    Readonly<Record<Id, NormalizedPoint>>
  >({})

  const screenPoint = (
    event: ReactPointerEvent<HTMLElement>,
  ): ScreenPoint => {
    const bounds = canvasRef.current?.getBoundingClientRect()
    return {
      x: event.clientX - (bounds?.left ?? 0),
      y: event.clientY - (bounds?.top ?? 0),
    }
  }

  const normalizedPoint = (point: ScreenPoint): NormalizedPoint =>
    toNormalizedPoint(point, transformRef.current)

  const reportSaveError = (error: unknown): void => {
    onSaveError?.(error)
  }

  const zoomAt = (nextScale: number, center: ScreenPoint): void => {
    setTransform((current) => {
      const scale = clampScale(nextScale)
      const imageX = (center.x - current.translateX) / current.scale
      const imageY = (center.y - current.translateY) / current.scale
      return {
        ...current,
        scale,
        translateX: center.x - imageX * scale,
        translateY: center.y - imageY * scale,
      }
    })
  }

  const zoomFromCenter = (factor: number): void => {
    const bounds = canvasRef.current?.getBoundingClientRect()
    const center = {
      x: (bounds?.width ?? imageWidth) / 2,
      y: (bounds?.height ?? imageHeight) / 2,
    }
    zoomAt(transformRef.current.scale * factor, center)
  }

  const panBy = (x: number, y: number): void => {
    setTransform((current) => ({
      ...current,
      translateX: current.translateX + x,
      translateY: current.translateY + y,
    }))
  }

  const startPinch = (): void => {
    const points = [...activePointers.current.values()]
    if (points.length < 2) return
    const [first, second] = points
    const startDistance = distance(first, second)
    if (startDistance === 0) return
    pinchGesture.current = {
      distance: startDistance,
      midpoint: midpoint(first, second),
      transform: transformRef.current,
    }
    if (panGesture.current) {
      panGesture.current.hadMultiplePointers = true
    }
  }

  const handleCanvasPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ): void => {
    const point = screenPoint(event)
    activePointers.current.set(event.pointerId, point)
    capturePointer(event.currentTarget, event.pointerId)

    if (activePointers.current.size === 1) {
      panGesture.current = {
        previous: point,
        moved: false,
        hadMultiplePointers: false,
      }
    } else if (activePointers.current.size === 2) {
      startPinch()
    }
  }

  const handleCanvasPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ): void => {
    if (!activePointers.current.has(event.pointerId)) return
    const point = screenPoint(event)
    activePointers.current.set(event.pointerId, point)

    if (activePointers.current.size >= 2 && pinchGesture.current) {
      const [first, second] = [...activePointers.current.values()]
      const currentDistance = distance(first, second)
      const currentMidpoint = midpoint(first, second)
      const start = pinchGesture.current
      const scale = clampScale(
        start.transform.scale * (currentDistance / start.distance),
      )
      const imageX =
        (start.midpoint.x - start.transform.translateX) /
        start.transform.scale
      const imageY =
        (start.midpoint.y - start.transform.translateY) /
        start.transform.scale
      setTransform({
        ...start.transform,
        scale,
        translateX: currentMidpoint.x - imageX * scale,
        translateY: currentMidpoint.y - imageY * scale,
      })
      return
    }

    const pan = panGesture.current
    if (!pan || activePointers.current.size !== 1) return
    const deltaX = point.x - pan.previous.x
    const deltaY = point.y - pan.previous.y
    if (Math.hypot(deltaX, deltaY) >= DRAG_THRESHOLD) {
      pan.moved = true
    }
    pan.previous = point
    panBy(deltaX, deltaY)
  }

  const finishCanvasPointer = (
    event: ReactPointerEvent<HTMLDivElement>,
  ): void => {
    if (!activePointers.current.has(event.pointerId)) return
    const shouldPlace =
      activePointers.current.size === 1 &&
      panGesture.current !== null &&
      !panGesture.current.moved &&
      !panGesture.current.hadMultiplePointers &&
      onPlaceMarker !== undefined
    const point = screenPoint(event)

    activePointers.current.delete(event.pointerId)
    if (activePointers.current.size < 2) {
      pinchGesture.current = null
    }
    if (activePointers.current.size === 1) {
      const remaining = [...activePointers.current.values()][0]
      panGesture.current = {
        previous: remaining,
        moved: true,
        hadMultiplePointers: true,
      }
    } else if (activePointers.current.size === 0) {
      panGesture.current = null
    }

    if (shouldPlace) {
      Promise.resolve(onPlaceMarker(normalizedPoint(point))).catch(
        reportSaveError,
      )
    }
  }

  const handleMarkerPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    marker: MapCanvasMarker,
  ): void => {
    event.stopPropagation()
    capturePointer(event.currentTarget, event.pointerId)
    markerGesture.current = {
      markerId: marker.id,
      pointerId: event.pointerId,
      start: screenPoint(event),
      moved: false,
      originalPosition: markerOverrides[marker.id] ?? marker,
    }
  }

  const handleMarkerPointerMove = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ): void => {
    const gesture = markerGesture.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    event.stopPropagation()
    const point = screenPoint(event)
    if (distance(gesture.start, point) >= DRAG_THRESHOLD) {
      gesture.moved = true
    }
    if (!gesture.moved) return
    const position = normalizedPoint(point)
    setMarkerOverrides((current) => ({
      ...current,
      [gesture.markerId]: position,
    }))
  }

  const finishMarkerPointer = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ): void => {
    const gesture = markerGesture.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    event.stopPropagation()
    markerGesture.current = null
    if (!gesture.moved) {
      onSelectMarker?.(gesture.markerId)
      return
    }
    const position = normalizedPoint(screenPoint(event))
    setMarkerOverrides((current) => ({
      ...current,
      [gesture.markerId]: position,
    }))
    Promise.resolve(onMoveMarker(gesture.markerId, position)).catch((error) => {
      setMarkerOverrides((current) => ({
        ...current,
        [gesture.markerId]: gesture.originalPosition,
      }))
      reportSaveError(error)
    })
  }

  const transformStyle = {
    width: imageWidth,
    height: imageHeight,
    transform: `translate(${transform.translateX}px, ${transform.translateY}px) scale(${transform.scale})`,
  }

  return (
    <section className="map-canvas" aria-label="会場マップ操作">
      <div className="map-canvas__toolbar" aria-label="マップ表示操作">
        <button type="button" onClick={() => zoomFromCenter(1 / ZOOM_FACTOR)}>
          縮小
        </button>
        <button type="button" onClick={() => zoomFromCenter(ZOOM_FACTOR)}>
          拡大
        </button>
        <button type="button" onClick={() => panBy(0, PAN_STEP)} aria-label="上へ移動">
          ↑
        </button>
        <button type="button" onClick={() => panBy(PAN_STEP, 0)} aria-label="左へ移動">
          ←
        </button>
        <button type="button" onClick={() => panBy(-PAN_STEP, 0)} aria-label="右へ移動">
          →
        </button>
        <button type="button" onClick={() => panBy(0, -PAN_STEP)} aria-label="下へ移動">
          ↓
        </button>
        <button
          type="button"
          onClick={() =>
            setTransform({
              imageWidth,
              imageHeight,
              scale: 1,
              translateX: 0,
              translateY: 0,
            })
          }
        >
          リセット
        </button>
      </div>
      <div
        ref={canvasRef}
        className="map-canvas__viewport"
        data-placement-enabled={onPlaceMarker ? 'true' : 'false'}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={finishCanvasPointer}
        onPointerCancel={finishCanvasPointer}
      >
        <div className="map-canvas__transform" style={transformStyle}>
          <img
            className="map-canvas__image"
            src={imageUrl}
            alt={imageAlt}
            width={imageWidth}
            height={imageHeight}
            draggable={false}
          />
          {markers.map((marker) => {
            const position = markerOverrides[marker.id] ?? marker
            return (
              <button
                key={marker.id}
                type="button"
                className="map-canvas__marker"
                data-map-marker={marker.id}
                aria-label={`${marker.label}のマーカーを移動`}
                aria-pressed={
                  onSelectMarker ? selectedMarkerId === marker.id : undefined
                }
                style={{
                  left: position.xRatio * imageWidth,
                  top: position.yRatio * imageHeight,
                }}
                onPointerDown={(event) =>
                  handleMarkerPointerDown(event, marker)
                }
                onPointerMove={handleMarkerPointerMove}
                onPointerUp={finishMarkerPointer}
                onPointerCancel={finishMarkerPointer}
              >
                <span aria-hidden="true">●</span>
                <span className="map-canvas__marker-label">{marker.label}</span>
              </button>
            )
          })}
        </div>
      </div>
      <p className="map-canvas__help">
        ドラッグで移動、ピンチまたはボタンで拡大・縮小できます。
        {onPlaceMarker ? ' マップをタップすると選択中のサークルを配置します。' : ''}
      </p>
    </section>
  )
}
