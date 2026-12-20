import React, { useState, useMemo } from 'react';
import { useApp } from '../store/AppContext';
import type { Goods } from '../types';
import { isStockAlert } from '../types';
import { ImagePlus, Tag, X } from 'lucide-react';
import { Input, Btn } from '../components/FormField';
import Modal from '../components/Modal';

type Filter = 'all' | 'alert' | 'soldout' | 'instock';

const fmt = (n: number) => `¥${n.toLocaleString()}`;

const StockPage: React.FC = () => {
  const { goods, settings, categories } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  // 絞り込み対象の種別ID（空なら全種別）
  const [filterCats, setFilterCats] = useState<Set<string>>(new Set());
  // モーダル内で編集中の選択（「適用」で filterCats に反映）
  const [draftCats, setDraftCats] = useState<Set<string>>(new Set());
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [search, setSearch] = useState('');

  const alertPct = Number(settings.stock_alert_pct ?? 20);

  // セットは在庫概念がないので除外
  const stockGoods = useMemo(() => goods.filter(g => !g.is_set), [goods]);

  const filtered = useMemo(() => {
    return stockGoods.filter(g => {
      const isSoldout = g.stock <= 0 && g.total_ordered > 0;
      const alert = isStockAlert(g, alertPct);
      if (filter === 'alert' && !alert) return false;
      if (filter === 'soldout' && !isSoldout) return false;
      if (filter === 'instock' && (isSoldout || alert)) return false;
      if (filterCats.size > 0 && !(g.category_id && filterCats.has(g.category_id))) return false;
      if (search && !g.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [stockGoods, filter, filterCats, search, alertPct]);

  const summary = useMemo(() => {
    const alertItems = stockGoods.filter(g => isStockAlert(g, alertPct));
    const soldoutItems = stockGoods.filter(g => g.stock <= 0 && g.total_ordered > 0);
    const instockItems = stockGoods.filter(g => g.stock > 0 && !isStockAlert(g, alertPct));
    const totalStockValue = stockGoods.reduce((acc, g) => acc + g.stock * g.single_sell_price, 0);
    return { alertItems: alertItems.length, soldoutItems: soldoutItems.length, instockItems: instockItems.length, totalStockValue };
  }, [stockGoods, alertPct]);

  const stockBadge = (g: Goods) => {
    if (g.stock <= 0 && g.total_ordered > 0) return <span className="px-2 py-0.5 rounded-full bg-green-900/30 text-green-400 text-xs">完売 ✓</span>;
    if (isStockAlert(g, alertPct)) return <span className="px-2 py-0.5 rounded-full bg-red-900/30 text-red-400 text-xs">残 {g.stock}個 ⚠️</span>;
    return <span className="px-2 py-0.5 rounded-full bg-blue-900/30 text-blue-400 text-xs">残 {g.stock}個</span>;
  };

  const tabs: { key: Filter; label: string }[] = [
    { key: 'all', label: 'すべて' },
    { key: 'alert', label: '⚠️ 残少' },
    { key: 'soldout', label: '✅ 完売' },
    { key: 'instock', label: '🔵 在庫あり' },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <h1 className="text-xl font-bold text-primary mb-1">在庫管理</h1>
      <p className="text-xs text-muted mb-4">在庫は全イベント合算です。販売数の更新は各イベントの出品画面で行います。</p>

      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <div className="flex bg-surface border border-border rounded-lg p-1 gap-1">
          {tabs.map(t => (
            <button key={t.key} onClick={() => setFilter(t.key)}
              className={`px-3 py-1 rounded text-xs transition-colors ${filter === t.key ? 'bg-accent text-white' : 'text-muted hover:text-primary'}`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="ml-auto">
          <Input placeholder="🔍 グッズ名" value={search} onChange={e => setSearch(e.target.value)} className="text-xs py-1.5 w-52" />
        </div>
      </div>

      {/* 種別絞り込み */}
      {categories.length > 0 && (
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <Btn variant="secondary" size="sm" onClick={() => { setDraftCats(new Set(filterCats)); setCatModalOpen(true); }}>
            <Tag size={13} className="inline mr-1" />種別絞り込み
            {filterCats.size > 0 && <span className="ml-1 text-accent">（{filterCats.size}件選択中）</span>}
          </Btn>
          {filterCats.size > 0 && (
            <>
              {categories.filter(c => filterCats.has(c.id)).map(c => (
                <span key={c.id} className="text-xs px-2 py-0.5 rounded-full bg-bg text-accent border border-accent/30">{c.name}</span>
              ))}
              <button onClick={() => setFilterCats(new Set())} className="text-xs text-muted hover:text-primary flex items-center gap-1">
                <X size={12} />解除
              </button>
            </>
          )}
        </div>
      )}

      {/* 種別絞り込みモーダル */}
      {catModalOpen && (
        <Modal title="種別で絞り込み" onClose={() => setCatModalOpen(false)}>
          <p className="text-xs text-muted mb-3">表示したい種別を選択してください。何も選ばないと全種別を表示します。</p>
          <div className="flex gap-2 mb-3">
            <Btn size="sm" variant="secondary" onClick={() => setDraftCats(new Set(categories.map(c => c.id)))}>すべて選択</Btn>
            <Btn size="sm" variant="secondary" onClick={() => setDraftCats(new Set())}>すべて解除</Btn>
          </div>
          <div className="grid grid-cols-2 gap-2 mb-4">
            {categories.map(c => (
              <label key={c.id} className="flex items-center gap-2 p-2 rounded-lg bg-bg border border-border cursor-pointer text-sm text-primary">
                <input
                  type="checkbox"
                  checked={draftCats.has(c.id)}
                  onChange={() => setDraftCats(prev => {
                    const next = new Set(prev);
                    next.has(c.id) ? next.delete(c.id) : next.add(c.id);
                    return next;
                  })}
                />
                <span className="truncate">{c.name}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Btn variant="secondary" onClick={() => setCatModalOpen(false)}>キャンセル</Btn>
            <Btn onClick={() => { setFilterCats(new Set(draftCats)); setCatModalOpen(false); }}>適用</Btn>
          </div>
        </Modal>
      )}

      <div className="bg-surface border border-border rounded-xl overflow-hidden mb-6">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-bg text-muted text-xs">
              <th className="text-left px-4 py-2.5 w-8"></th>
              <th className="text-left px-2 py-2.5">グッズ名</th>
              <th className="text-right px-3 py-2.5">発注計</th>
              <th className="text-right px-3 py-2.5">販売計</th>
              <th className="text-center px-3 py-2.5">在庫残</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={5} className="text-center text-muted py-10">該当するグッズがありません。</td></tr>
            )}
            {filtered.map((g, i) => {
              const isSoldout = g.stock <= 0 && g.total_ordered > 0;
              return (
                <tr key={g.id} className={`border-t border-border ${i % 2 ? 'bg-bg/30' : ''} ${isSoldout ? 'opacity-60' : ''}`}>
                  <td className="px-3 py-2">
                    <div className="w-8 h-8 rounded bg-bg border border-border flex items-center justify-center overflow-hidden">
                      {g.thumbnail ? <img src={g.thumbnail} alt="" className="w-full h-full object-cover" /> : <ImagePlus size={14} className="text-muted" />}
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <p className={`font-medium ${isSoldout ? 'text-muted' : 'text-primary'}`}>{g.name}</p>
                    {g.company_name && <p className="text-xs text-muted">{g.company_name}</p>}
                  </td>
                  <td className="px-3 py-2 text-right text-primary">{g.total_ordered}</td>
                  <td className="px-3 py-2 text-right text-primary">{g.total_sold}</td>
                  <td className="px-3 py-2 text-center">{stockBadge(g)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-red-900/20 border border-red-800 rounded-xl p-3">
          <p className="text-xs text-muted">⚠️ 残少（{alertPct}%以下）</p>
          <p className="text-2xl font-bold text-red-400 mt-1">{summary.alertItems}件</p>
        </div>
        <div className="bg-blue-900/20 border border-blue-800 rounded-xl p-3">
          <p className="text-xs text-muted">🔵 在庫あり</p>
          <p className="text-2xl font-bold text-blue-400 mt-1">{summary.instockItems}件</p>
        </div>
        <div className="bg-green-900/20 border border-green-800 rounded-xl p-3">
          <p className="text-xs text-muted">✅ 完売済み</p>
          <p className="text-2xl font-bold text-green-400 mt-1">{summary.soldoutItems}件</p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-3">
          <p className="text-xs text-muted">在庫残 合計金額（単品価格ベース）</p>
          <p className="text-xl font-bold text-primary mt-1">{fmt(summary.totalStockValue)}</p>
        </div>
      </div>
    </div>
  );
};

export default StockPage;
