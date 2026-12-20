import { type ChangeEvent, useState } from 'react'

import {
  applyThemePreference,
  isThemePreference,
  loadThemePreference,
  saveThemePreference,
  type ThemePreference,
} from './theme'

const options: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: '端末設定' },
  { value: 'light', label: 'ライト' },
  { value: 'dark', label: 'ダーク' },
]

/** 共通ヘッダーに置くテーマ切り替え。現在の選択は文字で表示される。 */
export function ThemeSelect() {
  const [preference, setPreference] =
    useState<ThemePreference>(loadThemePreference)

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    const next = event.target.value
    if (!isThemePreference(next)) return
    setPreference(next)
    applyThemePreference(next)
    // 保存に失敗しても、このセッション中は選択を反映し続ける
    saveThemePreference(next)
  }

  return (
    <select
      className="theme-select"
      aria-label="表示テーマ"
      value={preference}
      onChange={handleChange}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}
