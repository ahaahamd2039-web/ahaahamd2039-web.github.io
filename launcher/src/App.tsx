import React, { useEffect, useMemo, useState } from 'react';
import { Rocket, Loader2, CircleAlert, Check, Settings as SettingsIcon } from 'lucide-react';
import { APPS, resolveDefaultPaths, type AppEntry } from './apps';
import { launchApp, getLocalAppData } from './api';
import { loadExePaths, resolveExePaths, type ExePathMap } from './settings';
import SettingsPage from './SettingsPage';

// カードごとの起動状態
type LaunchState = 'idle' | 'launching' | 'launched' | 'error';

const App: React.FC = () => {
  const [states, setStates] = useState<Record<string, LaunchState>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showSettings, setShowSettings] = useState(false);
  // %LOCALAPPDATA% を解決して初期候補パスを埋めたアプリ定義。
  // 取得前は defaultExePath が空の APPS をそのまま使う。
  const [apps, setApps] = useState<AppEntry[]>(APPS);
  // ユーザー設定（appId -> exePath）。初期候補で補完した形で保持する。
  const [exePaths, setExePaths] = useState<ExePathMap>(() => resolveExePaths(loadExePaths(), APPS));

  // 起動時に %LOCALAPPDATA% を取得し、デフォルトパスと起動先を解決し直す。
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const localAppData = await getLocalAppData();
      if (cancelled) return;
      const resolvedApps = resolveDefaultPaths(localAppData);
      setApps(resolvedApps);
      setExePaths(resolveExePaths(loadExePaths(), resolvedApps));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const resolvedPaths = useMemo(() => exePaths, [exePaths]);

  const handleLaunch = async (app: AppEntry) => {
    if (states[app.id] === 'launching') return;
    const exePath = resolvedPaths[app.id]?.trim() || app.defaultExePath;
    setStates((s) => ({ ...s, [app.id]: 'launching' }));
    setErrors((e) => ({ ...e, [app.id]: '' }));
    try {
      await launchApp(exePath);
      setStates((s) => ({ ...s, [app.id]: 'launched' }));
      // 一定時間後に通常表示へ戻す
      window.setTimeout(() => {
        setStates((s) => ({ ...s, [app.id]: 'idle' }));
      }, 1800);
    } catch (err) {
      setStates((s) => ({ ...s, [app.id]: 'error' }));
      setErrors((e) => ({ ...e, [app.id]: String(err) }));
    }
  };

  if (showSettings) {
    return (
      <SettingsPage
        apps={apps}
        onClose={() => setShowSettings(false)}
        onSaved={(map: ExePathMap) => setExePaths(resolveExePaths(map, apps))}
      />
    );
  }

  return (
    <div className="min-h-full flex flex-col">
      {/* ヘッダー */}
      <header className="px-8 pt-8 pb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent/15 flex items-center justify-center">
            <Rocket className="w-5 h-5 text-accent" />
          </div>
          <div>
            <h1 className="text-xl font-semibold leading-tight">アプリランチャー</h1>
            <p className="text-sm text-muted">起動したいアプリを選んでください</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowSettings(true)}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-muted hover:border-accent hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <SettingsIcon className="w-4 h-4" />
          設定
        </button>
      </header>

      {/* アプリ一覧 */}
      <main className="flex-1 px-8 pb-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {apps.map((app) => {
            const state = states[app.id] ?? 'idle';
            return (
              <button
                key={app.id}
                type="button"
                onClick={() => handleLaunch(app)}
                disabled={state === 'launching'}
                className="group text-left rounded-2xl border border-border bg-surface p-5 transition-colors hover:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait"
              >
                <div className="flex items-start gap-4">
                  <img
                    src={app.icon}
                    alt={`${app.name} のアイコン`}
                    className="w-14 h-14 rounded-xl shrink-0"
                    draggable={false}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold truncate">{app.name}</div>
                    <div className="text-sm text-muted truncate">{app.description}</div>
                  </div>
                </div>

                {/* 状態表示 */}
                <div className="mt-4 h-6 flex items-center text-sm">
                  {state === 'idle' && (
                    <span className="text-accent opacity-0 group-hover:opacity-100 transition-opacity">
                      クリックで起動
                    </span>
                  )}
                  {state === 'launching' && (
                    <span className="flex items-center gap-1.5 text-muted">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      起動中…
                    </span>
                  )}
                  {state === 'launched' && (
                    <span className="flex items-center gap-1.5 text-emerald-400">
                      <Check className="w-4 h-4" />
                      起動しました
                    </span>
                  )}
                  {state === 'error' && (
                    <span className="flex items-center gap-1.5 text-red-400" title={errors[app.id]}>
                      <CircleAlert className="w-4 h-4 shrink-0" />
                      <span className="truncate">起動に失敗しました</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
};

export default App;
