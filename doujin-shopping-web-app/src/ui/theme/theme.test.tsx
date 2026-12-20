import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AppShell } from '../shell/AppShell'
import {
  applyStoredTheme,
  loadThemePreference,
  saveThemePreference,
  THEME_STORAGE_KEY,
} from './theme'

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('テーマの保存と復元', () => {
  it('未保存なら system を返す', () => {
    expect(loadThemePreference()).toBe('system')
  })

  it('保存した値を復元できる', () => {
    expect(saveThemePreference('dark')).toBe(true)
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(loadThemePreference()).toBe('dark')
  })

  it('不正な保存値は system として扱う', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'blue')
    expect(loadThemePreference()).toBe('system')
  })

  it('保存済みテーマを data-theme に反映し、system では属性を外す', () => {
    saveThemePreference('light')
    applyStoredTheme()
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')

    saveThemePreference('system')
    applyStoredTheme()
    expect(document.documentElement).not.toHaveAttribute('data-theme')
  })

  it('localStorage が使えなくても例外を出さず既定で動作する', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })

    expect(loadThemePreference()).toBe('system')
    expect(saveThemePreference('dark')).toBe(false)
    expect(() => applyStoredTheme()).not.toThrow()
    expect(document.documentElement).not.toHaveAttribute('data-theme')
  })
})

describe('テーマ切り替えUI', () => {
  function renderShell() {
    return render(
      <MemoryRouter>
        <AppShell>
          <p>本文</p>
        </AppShell>
      </MemoryRouter>,
    )
  }

  it('アクセシブル名を持ち、既定では「端末設定」が選択されている', () => {
    renderShell()
    const select = screen.getByRole('combobox', { name: '表示テーマ' })
    expect(select).toHaveValue('system')
    expect(screen.getByRole('option', { name: '端末設定', selected: true })).toBeVisible()
  })

  it('選択すると data-theme と localStorage に反映される', () => {
    renderShell()
    const select = screen.getByRole('combobox', { name: '表示テーマ' })

    fireEvent.change(select, { target: { value: 'dark' } })
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')

    fireEvent.change(select, { target: { value: 'system' } })
    expect(document.documentElement).not.toHaveAttribute('data-theme')
  })

  it('保存済みの選択を再表示時に復元する', () => {
    saveThemePreference('light')
    renderShell()
    expect(screen.getByRole('combobox', { name: '表示テーマ' })).toHaveValue(
      'light',
    )
  })

  it('localStorage が使えなくても切り替えられる', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    renderShell()
    fireEvent.change(screen.getByRole('combobox', { name: '表示テーマ' }), {
      target: { value: 'dark' },
    })
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  })
})
