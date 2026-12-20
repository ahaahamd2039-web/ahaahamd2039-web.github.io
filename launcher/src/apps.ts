// ランチャーが起動する対象アプリの定義。
// defaultExePath はインストール先の初期候補。実際に起動するパスは
// 管理画面でユーザーが設定でき、localStorage に保存される（settings.ts 参照）。
import boothnoteIcon from './assets/boothnote.png';
import drawseedIcon from './assets/drawseed.png';
import inkpaceIcon from './assets/inkpace.png';

export interface AppEntry {
  id: string;
  name: string;
  description: string;
  icon: string;
  // %LOCALAPPDATA% からの相対パス（Tauri NSIS currentUser インストールの既定構成）。
  // 実環境のユーザー名はここに含めず、起動時に Rust から取得した
  // %LOCALAPPDATA% の実パスと結合して絶対パスを作る（buildDefaultExePath 参照）。
  defaultRelativePath: string;
  // 起動時に解決された絶対パス（初期は空。resolveDefaultPaths で埋める）。
  defaultExePath: string;
}

export const APPS: AppEntry[] = [
  {
    id: 'boothnote',
    name: 'BoothNote',
    description: '同人グッズ・物販管理',
    icon: boothnoteIcon,
    defaultRelativePath: 'BoothNote\\BoothNote.exe',
    defaultExePath: '',
  },
  {
    id: 'drawseed',
    name: 'DrawSeed',
    description: 'お題ガチャ＆参考資料ボード',
    icon: drawseedIcon,
    defaultRelativePath: 'DrawSeed\\DrawSeed.exe',
    defaultExePath: '',
  },
  {
    id: 'inkpace',
    name: 'InkPace',
    description: '制作スケジュール管理',
    icon: inkpaceIcon,
    defaultRelativePath: 'InkPace\\InkPace.exe',
    defaultExePath: '',
  },
];

// %LOCALAPPDATA% の実パスと相対パスを結合して絶対パスを作る。
// localAppData が空（取得失敗）の場合は相対パスのまま返す。
export function buildDefaultExePath(localAppData: string, relativePath: string): string {
  if (!localAppData) return relativePath;
  const base = localAppData.replace(/[\\/]+$/, '');
  return `${base}\\${relativePath}`;
}

// Rust から取得した %LOCALAPPDATA% を使って、各アプリの defaultExePath を埋めた
// 新しい配列を返す。元の APPS は書き換えない。
export function resolveDefaultPaths(localAppData: string): AppEntry[] {
  return APPS.map((app) => ({
    ...app,
    defaultExePath: buildDefaultExePath(localAppData, app.defaultRelativePath),
  }));
}
