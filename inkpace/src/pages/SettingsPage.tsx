import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { Btn } from '../components/ui';

// アプリ識別子(tauri.conf.json の identifier と一致させる)
const APP_IDENTIFIER = 'com.inkpace.manager';
const DB_FILE = 'inkpace.db';

// 実行中OSに応じた、Tauri app_data_dir のデータ保存先を返す
const dataLocation = (): string => {
  const ua = navigator.userAgent;
  if (/Windows/i.test(ua)) {
    return `%APPDATA%\\${APP_IDENTIFIER}\\${DB_FILE}`;
  }
  if (/Macintosh|Mac OS X/i.test(ua)) {
    return `~/Library/Application Support/${APP_IDENTIFIER}/${DB_FILE}`;
  }
  return `~/.local/share/${APP_IDENTIFIER}/${DB_FILE}`;
};

const SettingsPage: React.FC = () => {
  const { theme, toggleTheme, projects, clearAllProjects } = useApp();

  const clearAll = () => {
    if (projects.length === 0) return;
    if (
      confirm(
        `すべてのプロジェクト（${projects.length}件）を削除します。この操作は取り消せません。実行しますか？`,
      )
    ) {
      clearAllProjects();
    }
  };

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <h1 className="text-lg font-bold text-primary mb-5">設定</h1>

      {/* 表示 */}
      <section className="mb-6">
        <h2 className="text-xs font-bold text-muted mb-2">表示</h2>
        <div className="flex items-center justify-between p-4 bg-surface border border-border rounded-lg">
          <div>
            <p className="text-sm text-primary font-medium">テーマ</p>
            <p className="text-xs text-muted">ダーク / ライトを切り替えます</p>
          </div>
          <Btn variant="secondary" onClick={toggleTheme}>
            {theme === 'dark' ? <><Sun size={15} /> ライトへ</> : <><Moon size={15} /> ダークへ</>}
          </Btn>
        </div>
      </section>

      {/* データ管理 */}
      <section className="mb-6">
        <h2 className="text-xs font-bold text-muted mb-2">データ管理</h2>
        <div className="p-4 bg-surface border border-border rounded-lg space-y-3">
          <div>
            <p className="text-sm text-primary font-medium mb-1">保存場所</p>
            <p className="text-xs text-muted break-all">
              データはこのPCの下記SQLiteファイルに保存されます。<br />
              {dataLocation()}
            </p>
          </div>
          <div>
            <p className="text-sm text-primary font-medium mb-1">全データ削除</p>
            <p className="text-xs text-muted mb-2">
              すべてのプロジェクトを削除します（現在 {projects.length} 件）。
            </p>
            <Btn variant="danger" size="sm" onClick={clearAll} disabled={projects.length === 0}>
              全プロジェクトを削除
            </Btn>
          </div>
        </div>
      </section>

      {/* アプリについて */}
      <section>
        <h2 className="text-xs font-bold text-muted mb-2">アプリについて</h2>
        <div className="p-4 bg-surface border border-border rounded-lg text-sm space-y-2">
          <div className="flex justify-between">
            <span className="text-muted">アプリ名</span>
            <span className="text-primary">InkPace</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">用途</span>
            <span className="text-primary">制作スケジュール管理</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">バージョン</span>
            <span className="text-primary">0.1.0</span>
          </div>
        </div>
      </section>
    </div>
  );
};

export default SettingsPage;
