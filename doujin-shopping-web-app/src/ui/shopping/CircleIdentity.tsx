import { useEffect, useRef, useState, type ReactNode } from 'react'

import { ObjectUrlRegistry } from '../../application'
import type { Image } from '../../domain'

/** 画像BlobのObject URLを生成・解放する境界。ObjectUrlRegistryと互換。 */
export interface CircleImageUrls {
  create(blob: Blob): string
  release(url: string): void
}

/** 画面側で差し替えない場合に使う共有レジストリ。 */
export const sharedCircleImageUrls: CircleImageUrls = new ObjectUrlRegistry()

/**
 * 画像Blobの集合をObject URLへ変換する。
 * 集合が変わるとき、またはアンマウント時に、生成したURLをすべて解放する。
 */
export function useImageUrls(
  images: Readonly<Record<string, Image>> | undefined,
  registry: CircleImageUrls,
): Readonly<Record<string, string>> {
  const [urls, setUrls] = useState<Readonly<Record<string, string>>>({})

  useEffect(() => {
    const created: Record<string, string> = {}
    for (const [key, image] of Object.entries(images ?? {})) {
      created[key] = registry.create(image.data)
    }
    setUrls(created)
    return () => {
      for (const url of Object.values(created)) registry.release(url)
    }
  }, [images, registry])

  return urls
}

export interface CircleImageTarget {
  id: string
  name: string
  imageId: string | null
}

/**
 * サークル名の隣にサムネイルを表示し、拡大画像があるサークルでは
 * サムネイル（またはプレースホルダー）とサークル名の領域全体をボタンにする。
 * サムネイルの有無でレイアウトが変わらないよう、領域は常に最小限の幅で確保する。
 */
export function CircleIdentity({
  circle,
  thumbnailUrl,
  onOpenImage,
  children,
}: {
  circle: CircleImageTarget
  thumbnailUrl?: string
  onOpenImage: (circle: CircleImageTarget) => void
  children: ReactNode
}) {
  const hasImage = circle.imageId !== null

  return (
    <div className="circle-identity" data-has-image={hasImage ? 'true' : 'false'}>
      {hasImage ? (
        <button
          className="circle-identity__button"
          type="button"
          aria-haspopup="dialog"
          aria-label={`${circle.name}の画像を拡大`}
          onClick={() => onOpenImage(circle)}
        >
          {thumbnailUrl ? (
            <img className="circle-thumbnail" src={thumbnailUrl} alt="" />
          ) : (
            <span
              className="circle-thumbnail circle-thumbnail--placeholder"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" width="22" height="22" focusable="false">
                <circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M15 15l6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
          )}
        </button>
      ) : (
        thumbnailUrl && (
          <span className="circle-identity__static">
            <img className="circle-thumbnail" src={thumbnailUrl} alt="" />
          </span>
        )
      )}
      <div className="circle-identity__text">{children}</div>
    </div>
  )
}

type DialogState =
  | { phase: 'loading' }
  | { phase: 'ready'; url: string }
  | { phase: 'empty' }
  | { phase: 'error'; message: string }

/**
 * サークルの拡大画像を表示するモーダルダイアログ。
 * 画像はダイアログを開いたときに初めて読み込み、閉じるときにObject URLを解放する。
 * 閉じるボタン、Escape、背景のタップで閉じ、閉じた後は呼び出し元へフォーカスを戻す。
 */
export function CircleImageDialog({
  circleName,
  loadImage,
  imageUrls,
  onClose,
}: {
  circleName: string
  loadImage: () => Promise<Image | undefined>
  imageUrls: CircleImageUrls
  onClose: () => void
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  const [state, setState] = useState<DialogState>({ phase: 'loading' })

  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeButtonRef.current?.focus()
    return () => opener?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
      } else if (event.key === 'Tab') {
        // ダイアログ内の操作対象は閉じるボタンだけなので、フォーカスを留める。
        event.preventDefault()
        closeButtonRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    let active = true
    let url: string | undefined

    loadImage().then(
      (image) => {
        if (!active) return
        if (!image) {
          setState({ phase: 'empty' })
          return
        }
        url = imageUrls.create(image.data)
        setState({ phase: 'ready', url })
      },
      () => {
        if (active) {
          setState({
            phase: 'error',
            message: '画像を読み込めませんでした。',
          })
        }
      },
    )

    return () => {
      active = false
      if (url !== undefined) imageUrls.release(url)
    }
    // 画像の読み込みはダイアログを開いたとき一度だけ行う。
  }, [])

  return (
    <div
      className="dialog-backdrop"
      data-testid="circle-image-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="circle-image-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="circle-image-dialog-title"
      >
        <header className="circle-image-dialog__header">
          <h2 id="circle-image-dialog-title">{circleName}の画像</h2>
          <button
            ref={closeButtonRef}
            className="button button--secondary"
            type="button"
            onClick={onClose}
          >
            閉じる
          </button>
        </header>
        <div className="circle-image-dialog__body">
          {state.phase === 'loading' && <p role="status">画像を読み込んでいます。</p>}
          {state.phase === 'empty' && <p>画像は登録されていません。</p>}
          {state.phase === 'error' && <p role="alert">{state.message}</p>}
          {state.phase === 'ready' && (
            <img
              className="circle-image-dialog__image"
              src={state.url}
              alt={`${circleName}の画像`}
            />
          )}
        </div>
      </section>
    </div>
  )
}
