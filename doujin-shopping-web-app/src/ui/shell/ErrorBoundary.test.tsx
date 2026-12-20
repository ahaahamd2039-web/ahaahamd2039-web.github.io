import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

function BrokenView(): never {
  throw new TypeError('テスト用の表示エラー')
}

describe('ErrorBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('予期しない例外時に再読み込み導線を表示する', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <ErrorBoundary>
        <BrokenView />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(
      '画面を表示できませんでした',
    )
    expect(
      screen.getByRole('button', { name: '再読み込み' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'イベント一覧へ戻る' }),
    ).toHaveAttribute('href', '/events')
    expect(consoleError).toHaveBeenCalledWith('画面表示エラー', 'TypeError')
  })
})
