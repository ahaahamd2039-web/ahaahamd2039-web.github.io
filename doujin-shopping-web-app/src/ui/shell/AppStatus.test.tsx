import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AppStatusProvider,
  AppStatusRegion,
  useAppStatus,
} from './AppStatus'

function StatusControls() {
  const { begin, saved, failed, clear } = useAppStatus()
  return (
    <>
      <button type="button" onClick={() => begin()}>
        処理開始
      </button>
      <button type="button" onClick={() => saved()}>
        保存成功
      </button>
      <button type="button" onClick={() => failed()}>
        保存失敗
      </button>
      <button type="button" onClick={clear}>
        消去
      </button>
    </>
  )
}

describe('AppStatusRegion', () => {
  it('処理中・保存成功・未保存エラーを文字で通知する', () => {
    render(
      <AppStatusProvider>
        <StatusControls />
        <AppStatusRegion />
      </AppStatusProvider>,
    )

    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '処理開始' }))
    expect(screen.getByRole('status')).toHaveTextContent('処理中です。')

    fireEvent.click(screen.getByRole('button', { name: '保存成功' }))
    expect(screen.getByRole('status')).toHaveTextContent('保存しました。')

    fireEvent.click(screen.getByRole('button', { name: '保存失敗' }))
    expect(screen.getByRole('alert')).toHaveTextContent('保存されていません。')

    fireEvent.click(screen.getByRole('button', { name: '消去' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('AppStatusRegion の自動消去', () => {
  function setup() {
    vi.useFakeTimers()
    render(
      <AppStatusProvider>
        <StatusControls />
        <AppStatusRegion />
      </AppStatusProvider>,
    )
  }
  const click = (name: string) =>
    act(() => {
      fireEvent.click(screen.getByRole('button', { name }))
    })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('成功通知は9.9秒では残り、10秒で消える', () => {
    setup()
    click('保存成功')
    act(() => {
      vi.advanceTimersByTime(9_900)
    })
    expect(screen.getByRole('status')).toHaveTextContent('保存しました。')
    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('失敗通知も10秒で消える', () => {
    setup()
    click('保存失敗')
    act(() => {
      vi.advanceTimersByTime(9_900)
    })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('再通知でタイマーがリセットされる', () => {
    setup()
    click('保存成功')
    act(() => {
      vi.advanceTimersByTime(6_000)
    })
    click('保存成功')
    act(() => {
      vi.advanceTimersByTime(9_900)
    })
    expect(screen.getByRole('status')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('処理中は時間が経っても消えない', () => {
    setup()
    click('処理開始')
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.getByRole('status')).toHaveTextContent('処理中です。')
  })

  it('アンマウント時にタイマーを解除する', () => {
    setup()
    click('保存成功')
    cleanup()
    expect(vi.getTimerCount()).toBe(0)
  })
})