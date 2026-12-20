import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PwaUpdatePromptView } from './PwaUpdatePrompt'

const defaultProps = {
  offlineReady: false,
  needRefresh: false,
  onCloseOfflineReady: vi.fn(),
  onDismissUpdate: vi.fn(),
  onUpdate: vi.fn(),
}

describe('PwaUpdatePromptView', () => {
  it('オフライン利用の準備完了を文字で通知する', () => {
    const onCloseOfflineReady = vi.fn()
    render(
      <PwaUpdatePromptView
        {...defaultProps}
        offlineReady
        onCloseOfflineReady={onCloseOfflineReady}
      />,
    )

    expect(screen.getByRole('status')).toHaveTextContent(
      'オフラインで使う準備ができました。',
    )
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(onCloseOfflineReady).toHaveBeenCalledOnce()
  })

  it('更新を適用する操作と延期する操作を表示する', () => {
    const onUpdate = vi.fn()
    const onDismissUpdate = vi.fn()
    render(
      <PwaUpdatePromptView
        {...defaultProps}
        needRefresh
        onUpdate={onUpdate}
        onDismissUpdate={onDismissUpdate}
      />,
    )

    expect(screen.getByRole('status')).toHaveTextContent(
      '新しいバージョンを利用できます。',
    )
    fireEvent.click(
      screen.getByRole('button', { name: '更新して再読み込み' }),
    )
    fireEvent.click(screen.getByRole('button', { name: '後で' }))
    expect(onUpdate).toHaveBeenCalledOnce()
    expect(onDismissUpdate).toHaveBeenCalledOnce()
  })
})
