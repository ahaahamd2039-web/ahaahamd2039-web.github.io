// アプリごとの起動先 exe パスのユーザー設定を localStorage に保存・復元する。
// キーは "launcher.exePaths"、値は { [appId]: exePath } の JSON。
import type { AppEntry } from './apps';

const STORAGE_KEY = 'launcher.exePaths';

export type ExePathMap = Record<string, string>;

// 保存済みのユーザー設定を読み込む。壊れていれば空を返す。
export function loadExePaths(): ExePathMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as ExePathMap;
    }
    return {};
  } catch {
    return {};
  }
}

// ユーザー設定を保存する。
export function saveExePaths(map: ExePathMap): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

// 設定が未入力のアプリには初期候補（解決済みの defaultExePath）を補う。
// apps には resolveDefaultPaths で %LOCALAPPDATA% を解決済みの配列を渡す。
export function resolveExePaths(map: ExePathMap, apps: AppEntry[]): ExePathMap {
  const resolved: ExePathMap = {};
  for (const app of apps) {
    const configured = map[app.id]?.trim();
    resolved[app.id] = configured && configured.length > 0 ? configured : app.defaultExePath;
  }
  return resolved;
}
