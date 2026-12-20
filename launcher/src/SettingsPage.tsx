import React, { useState } from 'react';
import { ArrowLeft, FolderOpen, RotateCcw, Save, Check } from 'lucide-react';
import type { AppEntry } from './apps';
import { pickExeFile } from './api';
import { loadExePaths, saveExePaths, type ExePathMap } from './settings';

interface SettingsProps {
  // %LOCALAPPDATA% を解決済みのアプリ定義。
  apps: AppEntry[];
  onClose: () => void;
  // 保存後に最新の設定を親へ通知する。
  onSaved: (map: ExePathMap) => void;
}

// 管理画面：各アプリの起動先 exe パスをユーザーが設定する。
const SettingsPage: React.FC<SettingsProps> = ({ apps, onClose, onSaved }) => {
  const [paths, setPaths] = useState<ExePathMap>(() => loadExePaths());
  const [saved, setSaved] = useState(false);

  const setPath = (id: string, value: string) => {
    setSaved(false);
    setPaths((p) => ({ ...p, [id]: value }));
  };

  const handleBrowse = async (id: string, defaultPath: string) => {
    try {
      const picked = await pickExeFile(paths[id] || defaultPath);
      if (picked) setPath(id, picked);
    } catch {
      // ダイアログが使えない場合は入力欄での手入力にフォールバック
    }
  };

  const handleReset = (id: string) => {
    setSaved(false);
    setPaths((p) => {
      const next = { ...p };
      delete next[id];
      return next;
    });
  };

  const handleSave = () => {
    // 空文字のエントリは保存しない（初期候補が使われる）
    const cleaned: ExePathMap = {};
    for (const [id, value] of Object.entries(paths)) {
      const v = value?.trim();
      if (v) cleaned[id] = v;
    }
    saveExePaths(cleaned);
    setPaths(cleaned);
    onSaved(cleaned);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  return (
    <div className="min-h-full flex flex-col">
      {/* ヘッダー */}
      <header className="px-8 pt-8 pb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 rounded-lg border border-border bg-surface flex items-center justify-center hover:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          aria-label="戻る"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-xl font-semibold leading-tight">アプリの設定</h1>
          <p className="text-sm text-muted">各アプリの実行ファイル（.exe）の場所を指定してください</p>
        </div>
      </header>

      {/* 設定フォーム */}
      <main className="flex-1 px-8 pb-8">
        <div className="flex flex-col gap-4">
          {apps.map((app) => (
            <div key={app.id} className="rounded-2xl border border-border bg-surface p-5">
              <div className="flex items-center gap-3 mb-3">
                <img
                  src={app.icon}
                  alt={`${app.name} のアイコン`}
                  className="w-10 h-10 rounded-lg shrink-0"
                  draggable={false}
                />
                <div className="min-w-0">
                  <div className="font-semibold">{app.name}</div>
                  <div className="text-sm text-muted truncate">{app.description}</div>
                </div>
              </div>

              <label className="block text-sm text-muted mb-1.5" htmlFor={`path-${app.id}`}>
                実行ファイルのパス
              </label>
              <div className="flex gap-2">
                <input
                  id={`path-${app.id}`}
                  type="text"
                  value={paths[app.id] ?? ''}
                  onChange={(e) => setPath(app.id, e.target.value)}
                  placeholder={app.defaultExePath}
                  spellCheck={false}
                  className="flex-1 min-w-0 rounded-lg border border-border bg-bg px-3 py-2 text-sm font-mono outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() => handleBrowse(app.id, app.defaultExePath)}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm hover:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <FolderOpen className="w-4 h-4" />
                  参照
                </button>
                <button
                  type="button"
                  onClick={() => handleReset(app.id)}
                  title="初期値に戻す"
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-muted hover:border-accent hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-1.5 text-xs text-muted">
                未入力の場合は初期候補（{app.defaultExePath}）を使用します。
              </p>
            </div>
          ))}
        </div>
      </main>

      {/* フッター（保存） */}
      <footer className="px-8 pb-8 flex items-center justify-end gap-3">
        {saved && (
          <span className="flex items-center gap-1.5 text-sm text-emerald-400">
            <Check className="w-4 h-4" />
            保存しました
          </span>
        )}
        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Save className="w-4 h-4" />
          保存
        </button>
      </footer>
    </div>
  );
};

export default SettingsPage;
