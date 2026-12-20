import React, { useState } from 'react';
import { useApp } from '../store/AppContext';
import { FormField, Input, Btn } from '../components/FormField';

type Tab = 'circle' | 'finance' | 'pdf' | 'data' | 'about';

const SettingsPage: React.FC = () => {
  const { settings, updateSetting } = useApp();
  const [tab, setTab] = useState<Tab>('circle');
  const [saved, setSaved] = useState(false);

  const save = async (updates: Record<string, string>) => {
    for (const [k, v] of Object.entries(updates)) {
      await updateSetting(k, v);
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'circle', label: '👤 サークル情報' },
    { key: 'finance', label: '💰 収支・利益設定' },
    { key: 'pdf', label: '📄 PDF出力設定' },
    { key: 'data', label: '💾 データ管理' },
    { key: 'about', label: 'ℹ️ アプリについて' },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <h1 className="text-xl font-bold text-primary mb-6">設定</h1>
      <div className="flex gap-4">
        {/* 左ナビ */}
        <aside className="w-44 shrink-0">
          <div className="bg-surface border border-border rounded-xl p-2 space-y-1">
            {tabs.map(t => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`w-full text-left px-3 py-2 rounded-md text-xs transition-colors ${tab === t.key ? 'bg-accent text-white' : 'text-muted hover:text-primary hover:bg-bg'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </aside>

        {/* 右コンテンツ */}
        <div className="flex-1 bg-surface border border-border rounded-xl p-6">
          {/* ─── サークル情報 ─── */}
          {tab === 'circle' && (
            <CircleTab settings={settings} onSave={save} saved={saved} />
          )}
          {/* ─── 収支・利益設定 ─── */}
          {tab === 'finance' && (
            <FinanceTab settings={settings} onSave={save} saved={saved} />
          )}
          {/* ─── PDF出力設定 ─── */}
          {tab === 'pdf' && (
            <PdfTab settings={settings} onSave={save} saved={saved} />
          )}
          {/* ─── データ管理 ─── */}
          {tab === 'data' && <DataTab />}
          {/* ─── アプリについて ─── */}
          {tab === 'about' && <AboutTab />}
        </div>
      </div>
    </div>
  );
};

// ─── サークル情報タブ ────────────────────────────────
const CircleTab: React.FC<{ settings: Record<string, string>; onSave: (u: Record<string, string>) => void; saved: boolean }> = ({ settings, onSave, saved }) => {
  const [form, setForm] = useState({
    circle_name: settings.circle_name ?? '',
    author_name: settings.author_name ?? '',
    contact: settings.contact ?? '',
  });
  return (
    <div>
      <h2 className="font-bold text-primary mb-4">👤 サークル情報</h2>
      <FormField label="サークル名">
        <Input value={form.circle_name} onChange={e => setForm(p => ({ ...p, circle_name: e.target.value }))} />
      </FormField>
      <FormField label="代表者名（PDF表示用）">
        <Input value={form.author_name} onChange={e => setForm(p => ({ ...p, author_name: e.target.value }))} />
      </FormField>
      <FormField label="連絡先（Twitter / X など）">
        <Input value={form.contact} onChange={e => setForm(p => ({ ...p, contact: e.target.value }))} />
      </FormField>
      <div className="flex items-center gap-3 mt-4">
        <Btn onClick={() => onSave(form)}>💾 保存</Btn>
        {saved && <span className="text-xs text-green-400">保存しました ✓</span>}
      </div>
    </div>
  );
};

// ─── 収支・利益設定タブ ──────────────────────────────
const FinanceTab: React.FC<{ settings: Record<string, string>; onSave: (u: Record<string, string>) => void; saved: boolean }> = ({ settings, onSave, saved }) => {
  const [form, setForm] = useState({
    profit_alert_rate: settings.profit_alert_rate ?? '40',
    stock_alert_pct: settings.stock_alert_pct ?? '20',
  });
  return (
    <div>
      <h2 className="font-bold text-primary mb-4">💰 収支・利益設定</h2>
      <FormField label="目標利益率（これを下回ると警告）" hint="例：40と入力すると粗利40%未満のグッズに警告を表示します">
        <div className="flex items-center gap-2">
          <Input
            type="number" min={0} max={100}
            value={form.profit_alert_rate}
            onChange={e => setForm(p => ({ ...p, profit_alert_rate: e.target.value }))}
            className="w-24"
          />
          <span className="text-muted">%</span>
          <span className="text-xs px-2 py-1 rounded bg-yellow-900/30 text-yellow-400">⚠️ {form.profit_alert_rate}%未満で警告</span>
        </div>
      </FormField>
      <FormField
        label="在庫アラート（発注数の何%以下になったら警告）"
        hint={`例：20と入力すると「発注100個→残20個以下」で⚠️を表示します`}
      >
        <div className="flex items-center gap-2">
          <Input
            type="number" min={1} max={99}
            value={form.stock_alert_pct}
            onChange={e => setForm(p => ({ ...p, stock_alert_pct: e.target.value }))}
            className="w-24"
          />
          <span className="text-muted">%</span>
        </div>
        <div className="mt-2 text-xs text-muted bg-bg rounded p-2 border border-border">
          発注100個 → 残<strong className="text-primary">{Math.ceil(100 * Number(form.stock_alert_pct) / 100)}</strong>個以下で⚠️ ／
          発注50個 → 残<strong className="text-primary">{Math.ceil(50 * Number(form.stock_alert_pct) / 100)}</strong>個以下で⚠️
        </div>
      </FormField>
      <div className="flex items-center gap-3 mt-4">
        <Btn onClick={() => onSave(form)}>💾 保存</Btn>
        {saved && <span className="text-xs text-green-400">保存しました ✓</span>}
      </div>
    </div>
  );
};

// ─── PDF出力設定タブ ─────────────────────────────────
const PdfTab: React.FC<{ settings: Record<string, string>; onSave: (u: Record<string, string>) => void; saved: boolean }> = ({ settings, onSave, saved }) => {
  const toBool = (v?: string) => v !== 'false';
  const [form, setForm] = useState({
    pdf_include_circle: toBool(settings.pdf_include_circle),
    pdf_include_thumbnail: toBool(settings.pdf_include_thumbnail),
    pdf_include_detail: toBool(settings.pdf_include_detail),
    pdf_include_stock: toBool(settings.pdf_include_stock),
  });

  const items: { key: keyof typeof form; label: string }[] = [
    { key: 'pdf_include_circle', label: 'サークル名・代表者名' },
    { key: 'pdf_include_thumbnail', label: 'グッズのサムネイル画像' },
    { key: 'pdf_include_detail', label: '収支詳細（発注費・売上・利益）' },
    { key: 'pdf_include_stock', label: '在庫残数' },
  ];

  const toStrMap = (f: typeof form) => Object.fromEntries(
    Object.entries(f).map(([k, v]) => [k, String(v)])
  );

  return (
    <div>
      <h2 className="font-bold text-primary mb-4">📄 PDF出力設定</h2>
      <p className="text-sm text-muted mb-3">PDFに含める項目を選択してください。</p>
      <div className="space-y-2">
        {items.map(({ key, label }) => (
          <label key={key} className="flex items-center gap-3 cursor-pointer group">
            <div
              onClick={() => setForm(p => ({ ...p, [key]: !p[key] }))}
              className={`w-5 h-5 rounded flex items-center justify-center border transition-colors cursor-pointer ${form[key] ? 'bg-accent border-accent' : 'bg-bg border-border'}`}
            >
              {form[key] && <span className="text-white text-xs">✓</span>}
            </div>
            <span className="text-sm text-primary">{label}</span>
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3 mt-6">
        <Btn onClick={() => onSave(toStrMap(form))}>💾 保存</Btn>
        {saved && <span className="text-xs text-green-400">保存しました ✓</span>}
      </div>
    </div>
  );
};

// ─── データ管理タブ ──────────────────────────────────
// アプリ識別子（tauri.conf.json の identifier と一致させる）
const APP_IDENTIFIER = 'com.boothnote.manager';
const DB_FILE = 'doujin_goods.db';

// 実行中OSに応じた、Tauri app_data_dir のデータ保存先を返す
const dataLocation = (): string => {
  const ua = navigator.userAgent;
  if (/Windows/i.test(ua)) {
    return `%APPDATA%\\${APP_IDENTIFIER}\\${DB_FILE}`;
  }
  if (/Macintosh|Mac OS X/i.test(ua)) {
    return `~/Library/Application Support/${APP_IDENTIFIER}/${DB_FILE}`;
  }
  // Linux など
  return `~/.local/share/${APP_IDENTIFIER}/${DB_FILE}`;
};

const DataTab: React.FC = () => (
  <div>
    <h2 className="font-bold text-primary mb-4">💾 データ管理</h2>
    <p className="text-sm text-muted mb-6">データはアプリのデータフォルダに自動保存されています。</p>
    <div className="space-y-3">
      <div className="p-4 bg-bg border border-border rounded-lg">
        <p className="font-medium text-primary text-sm mb-1">データの場所</p>
        <p className="text-xs text-muted break-all">{dataLocation()}</p>
      </div>
      <div className="p-4 bg-bg border border-border rounded-lg opacity-60">
        <p className="font-medium text-primary text-sm mb-1">CSVエクスポート</p>
        <p className="text-xs text-muted mb-2">グッズ・収支データをCSVで書き出します。（今後追加予定）</p>
        <Btn variant="secondary" size="sm" disabled>準備中</Btn>
      </div>
    </div>
  </div>
);

// ─── アプリについてタブ ──────────────────────────────
const AboutTab: React.FC = () => (
  <div>
    <h2 className="font-bold text-primary mb-4">ℹ️ アプリについて</h2>
    <div className="space-y-2 text-sm">
      <div className="flex justify-between py-2 border-b border-border">
        <span className="text-muted">アプリ名</span><span className="text-primary">BoothNote</span>
      </div>
      <div className="flex justify-between py-2 border-b border-border">
        <span className="text-muted">バージョン</span><span className="text-primary">0.1.0</span>
      </div>
      <div className="flex justify-between py-2 border-b border-border">
        <span className="text-muted">フレームワーク</span><span className="text-primary">Tauri 2 + React</span>
      </div>
      <div className="flex justify-between py-2">
        <span className="text-muted">ライセンス</span><span className="text-primary">MIT</span>
      </div>
    </div>
  </div>
);

export default SettingsPage;
