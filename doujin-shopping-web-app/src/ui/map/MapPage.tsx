import { useCallback, useEffect, useMemo, useState } from 'react'
import { useOutletContext, useParams } from 'react-router-dom'

import {
  runSavingOperation,
  toUserFacingErrorMessage,
  type MapPageView,
} from '../../application'
import {
  ValidationError,
  type Event,
  type Id,
  type Marker,
  type NormalizedPoint,
  type VenueMap,
} from '../../domain'
import { ConfirmDialog } from '../events/ConfirmDialog'
import { useAppStatus } from '../shell/AppStatus'
import { MapCanvas } from './MapCanvas'
import './MapPage.css'

export interface MapPageController {
  getMapPage(eventId: Id): Promise<MapPageView>
  addMap(eventId: Id, file: File, name: string): Promise<VenueMap>
  deleteMap(mapId: Id): Promise<void>
  placeMarker(
    mapId: Id,
    circleId: Id,
    position: Readonly<NormalizedPoint>,
  ): Promise<Marker>
  moveMarker(
    markerId: Id,
    position: Readonly<NormalizedPoint>,
  ): Promise<Marker>
}

export interface MapImageUrls {
  create(blob: Blob): string
  release(url: string): void
}

type PageState =
  | { phase: 'loading' }
  | { phase: 'ready'; view: MapPageView }
  | { phase: 'error'; message: string }

const statusLabels = {
  unprocessed: '未処理',
  purchased: '購入済み',
  'sold-out': '売り切れ',
  skipped: '見送り',
} as const

function mapValidationMessage(error: unknown): string {
  if (error instanceof ValidationError) return error.message
  return toUserFacingErrorMessage(error)
}

export function MapPage({
  controller,
  imageUrls,
}: {
  controller: MapPageController
  imageUrls: MapImageUrls
}) {
  const { eventId = '' } = useParams()
  const { event } = useOutletContext<{ event: Event }>()
  const appStatus = useAppStatus()
  const [state, setState] = useState<PageState>({ phase: 'loading' })
  const [reloadCount, setReloadCount] = useState(0)
  const [selectedMapId, setSelectedMapId] = useState<Id | null>(null)
  const [selectedCircleId, setSelectedCircleId] = useState('')
  const [selectedMarkerId, setSelectedMarkerId] = useState<Id | null>(null)
  const [mapName, setMapName] = useState('')
  const [mapFile, setMapFile] = useState<File | null>(null)
  const [formError, setFormError] = useState('')
  const [mapToDelete, setMapToDelete] = useState<VenueMap | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [imageUrl, setImageUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setState({ phase: 'loading' })
    void controller.getMapPage(eventId).then(
      (view) => {
        if (!active) return
        setState({ phase: 'ready', view })
        setSelectedMapId((current) =>
          current && view.maps.some(({ map }) => map.id === current)
            ? current
            : (view.maps[0]?.map.id ?? null),
        )
      },
      (error: unknown) => {
        if (active) {
          setState({ phase: 'error', message: toUserFacingErrorMessage(error) })
        }
      },
    )
    return () => {
      active = false
    }
  }, [controller, eventId, reloadCount])

  const activeMap = useMemo(() => {
    if (state.phase !== 'ready') return undefined
    return state.view.maps.find(({ map }) => map.id === selectedMapId)
  }, [selectedMapId, state])

  useEffect(() => {
    setImageUrl(null)
    if (!activeMap) return
    const url = imageUrls.create(activeMap.image.data)
    setImageUrl(url)
    return () => imageUrls.release(url)
  }, [activeMap, imageUrls])

  useEffect(() => {
    setSelectedMarkerId(null)
  }, [selectedMapId])

  const reload = useCallback(() => {
    setReloadCount((count) => count + 1)
  }, [])

  const registerMap = async (): Promise<void> => {
    const normalizedName = mapName.trim()
    if (!normalizedName) {
      setFormError('会場マップ名を入力してください。')
      return
    }
    if (!mapFile) {
      setFormError('会場マップ画像を選択してください。')
      return
    }

    setFormError('')
    setIsSaving(true)
    try {
      await runSavingOperation({
        execute: () => controller.addMap(eventId, mapFile, normalizedName),
        updateScreen: (savedMap) => {
          setSelectedMapId(savedMap.id)
          setMapName('')
          setMapFile(null)
          reload()
        },
        notifier: appStatus,
        processingMessage: '会場マップを登録しています。',
        savedMessage: '会場マップを登録しました。',
      })
    } catch (error) {
      setFormError(mapValidationMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  const deleteSelectedMap = async (): Promise<void> => {
    if (!mapToDelete) return
    setIsSaving(true)
    try {
      await runSavingOperation({
        execute: () => controller.deleteMap(mapToDelete.id),
        updateScreen: () => {
          setMapToDelete(null)
          setSelectedMapId(null)
          reload()
        },
        notifier: appStatus,
        processingMessage: '会場マップを削除しています。',
        savedMessage: '会場マップを削除しました。',
      })
    } catch {
      // 共通ステータス領域に未保存を表示し、確認画面を維持する。
    } finally {
      setIsSaving(false)
    }
  }

  const placeSelectedCircle = async (
    position: NormalizedPoint,
  ): Promise<void> => {
    if (!activeMap || !selectedCircleId) return
    await runSavingOperation({
      execute: () =>
        controller.placeMarker(activeMap.map.id, selectedCircleId, position),
      updateScreen: () => {
        setSelectedCircleId('')
        reload()
      },
      notifier: appStatus,
      processingMessage: 'マーカーを配置しています。',
      savedMessage: 'マーカーを配置しました。',
    })
  }

  const moveMarker = async (
    markerId: Id,
    position: NormalizedPoint,
  ): Promise<void> => {
    await runSavingOperation({
      execute: () => controller.moveMarker(markerId, position),
      updateScreen: (savedMarker) => {
        setState((current) => {
          if (current.phase !== 'ready') return current
          return {
            phase: 'ready',
            view: {
              ...current.view,
              maps: current.view.maps.map((mapView) => ({
                ...mapView,
                markers: mapView.markers.map((markerView) =>
                  markerView.marker.id === savedMarker.id
                    ? { ...markerView, marker: savedMarker }
                    : markerView,
                ),
              })),
            },
          }
        })
      },
      notifier: appStatus,
      processingMessage: 'マーカー位置を保存しています。',
      savedMessage: 'マーカー位置を保存しました。',
    })
  }

  const selectedMarker = activeMap?.markers.find(
    ({ marker }) => marker.id === selectedMarkerId,
  )

  return (
    <section className="map-page" aria-labelledby="map-page-title">
      <header className="map-page__header">
        <div>
          <p>{event.name}</p>
          <h1 id="map-page-title">会場マップ</h1>
        </div>
      </header>

      <form
        className="map-register"
        onSubmit={(submitEvent) => {
          submitEvent.preventDefault()
          void registerMap()
        }}
      >
        <h2>マップを登録</h2>
        <label className="form-field">
          会場マップ名
          <input
            value={mapName}
            disabled={isSaving}
            onChange={(changeEvent) => setMapName(changeEvent.target.value)}
          />
        </label>
        <label className="form-field">
          会場マップ画像
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={isSaving}
            onChange={(changeEvent) =>
              setMapFile(changeEvent.target.files?.[0] ?? null)
            }
          />
        </label>
        {formError && <p className="form-field__error" role="alert">{formError}</p>}
        <button className="button button--primary" type="submit" disabled={isSaving}>
          登録
        </button>
      </form>

      {state.phase === 'loading' && <p role="status">会場マップを読み込んでいます。</p>}
      {state.phase === 'error' && (
        <div className="inline-message inline-message--error">
          <p role="alert">{state.message}</p>
          <button className="button button--primary" type="button" onClick={reload}>
            再試行
          </button>
        </div>
      )}
      {state.phase === 'ready' && state.view.maps.length === 0 && (
        <p className="empty-state">会場マップはまだ登録されていません。</p>
      )}

      {state.phase === 'ready' && activeMap && (
        <>
          <div className="map-page__controls">
            <label className="form-field" htmlFor="venue-map-select">
              表示するマップ
              <select
                id="venue-map-select"
                value={activeMap.map.id}
                onChange={(changeEvent) => setSelectedMapId(changeEvent.target.value)}
              >
                {state.view.maps.map(({ map }) => (
                  <option key={map.id} value={map.id}>{map.name}</option>
                ))}
              </select>
            </label>
            <button
              className="button button--danger-secondary"
              type="button"
              onClick={() => setMapToDelete(activeMap.map)}
            >
              このマップを削除
            </button>
          </div>

          <div className="map-page__placement">
            <label className="form-field" htmlFor="unplaced-circle-select">
              配置するサークル
              <select
                id="unplaced-circle-select"
                value={selectedCircleId}
                onChange={(changeEvent) => setSelectedCircleId(changeEvent.target.value)}
              >
                <option value="">選択してください</option>
                {state.view.unplacedCircles.map((circle) => (
                  <option key={circle.id} value={circle.id}>
                    {circle.name}{circle.spaceNumber ? `（${circle.spaceNumber}）` : ''}
                  </option>
                ))}
              </select>
            </label>
            {state.view.unplacedCircles.length === 0 ? (
              <p>未配置のサークルはありません。</p>
            ) : (
              <p>{selectedCircleId ? 'マップ上の配置位置をタップしてください。' : 'サークルを選ぶとマップへ配置できます。'}</p>
            )}
          </div>

          {imageUrl && (
            <MapCanvas
              key={activeMap.map.id}
              imageUrl={imageUrl}
              imageAlt={`${activeMap.map.name}の会場配置図`}
              imageWidth={activeMap.image.width}
              imageHeight={activeMap.image.height}
              markers={activeMap.markers.map(({ marker, circle }) => ({
                id: marker.id,
                label: circle.name,
                xRatio: marker.xRatio,
                yRatio: marker.yRatio,
              }))}
              onPlaceMarker={selectedCircleId ? placeSelectedCircle : undefined}
              onMoveMarker={moveMarker}
              onSelectMarker={setSelectedMarkerId}
              selectedMarkerId={selectedMarkerId}
              onSaveError={() => undefined}
            />
          )}
        </>
      )}

      {selectedMarker && (
        <aside className="marker-details" aria-labelledby="marker-details-title">
          <div className="marker-details__header">
            <div>
              <p>マーカー詳細</p>
              <h2 id="marker-details-title">{selectedMarker.circle.name}</h2>
            </div>
            <button
              className="button button--secondary"
              type="button"
              aria-label="マーカー詳細を閉じる"
              onClick={() => setSelectedMarkerId(null)}
            >
              閉じる
            </button>
          </div>
          <p>スペース番号: {selectedMarker.circle.spaceNumber || '未設定'}</p>
          {selectedMarker.items.length === 0 ? (
            <p>頒布物は登録されていません。</p>
          ) : (
            <ul>
              {selectedMarker.items.map((item) => (
                <li key={item.id}>
                  <span>{item.name}</span>
                  <strong>{statusLabels[item.status]}</strong>
                </li>
              ))}
            </ul>
          )}
        </aside>
      )}

      {mapToDelete && (
        <ConfirmDialog
          title="会場マップを削除しますか？"
          description={`「${mapToDelete.name}」と、このマップ上のマーカーを削除します。`}
          confirmLabel="会場マップを削除"
          busy={isSaving}
          onCancel={() => setMapToDelete(null)}
          onConfirm={() => void deleteSelectedMap()}
        />
      )}
    </section>
  )
}
