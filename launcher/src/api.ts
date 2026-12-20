import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';

// 指定パスの実行ファイルを起動する。Rust 側の launch_app コマンドを呼ぶ。
export const launchApp = (exePath: string) =>
  invoke<void>('launch_app', { exePath });

// %LOCALAPPDATA% の実パスを Rust から取得する。
// 取得に失敗した場合は空文字を返す。
export async function getLocalAppData(): Promise<string> {
  try {
    return await invoke<string>('local_app_data_dir');
  } catch {
    return '';
  }
}

// exe ファイルを選ぶダイアログを開く。選択されたパスを返す。
// キャンセル時は null を返す。
export async function pickExeFile(defaultPath?: string): Promise<string | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    defaultPath: defaultPath || undefined,
    filters: [{ name: '実行ファイル', extensions: ['exe'] }],
  });
  if (typeof selected === 'string') return selected;
  return null;
}
