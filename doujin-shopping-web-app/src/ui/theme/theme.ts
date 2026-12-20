/** 表示テーマの選択肢。'system' は端末（OS）の設定に従う。 */
export type ThemePreference = 'system' | 'light' | 'dark'

export const THEME_PREFERENCES: readonly ThemePreference[] = [
  'system',
  'light',
  'dark',
]

/**
 * localStorage のキー。
 * public/theme-init.js（初回描画前の適用スクリプト）にも同じ値があるため、変更時は両方を直すこと。
 */
export const THEME_STORAGE_KEY = 'doujin-shopping-theme'

export function isThemePreference(value: unknown): value is ThemePreference {
  return (
    typeof value === 'string' &&
    (THEME_PREFERENCES as readonly string[]).includes(value)
  )
}

/** 保存済みのテーマを読み込む。未保存・不正値・localStorage 不可の場合は 'system'。 */
export function loadThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isThemePreference(stored) ? stored : 'system'
  } catch {
    // localStorage が使えない環境（プライベートモード等）では既定値で動作する
    return 'system'
  }
}

/** テーマを保存する。保存できた場合のみ true を返す（失敗しても例外は投げない）。 */
export function saveThemePreference(preference: ThemePreference): boolean {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference)
    return true
  } catch {
    return false
  }
}

/** <html data-theme> に反映する。'system' は属性を外し、CSSの prefers-color-scheme に任せる。 */
export function applyThemePreference(
  preference: ThemePreference,
  root: HTMLElement = document.documentElement,
): void {
  if (preference === 'system') {
    root.removeAttribute('data-theme')
  } else {
    root.setAttribute('data-theme', preference)
  }
}

/** 保存済みテーマを読み込んで反映する。アプリの描画前に呼び出す。 */
export function applyStoredTheme(): ThemePreference {
  const preference = loadThemePreference()
  applyThemePreference(preference)
  return preference
}
