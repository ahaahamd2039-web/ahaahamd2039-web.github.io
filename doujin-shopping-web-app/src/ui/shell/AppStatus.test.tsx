import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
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
