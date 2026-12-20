import React, { useState, useRef, useMemo } from 'react';
import { Plus, Pencil, Trash2, ImagePlus, Package, X, PackagePlus, Tag } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { saveGoods, deleteGoods, saveCategory, deleteCategory } from '../api';
import Modal from '../components/Modal';
import { FormField, Input, TextArea, Select, Btn } from '../components/FormField';
import GoodsDetailModal from '../components/GoodsDetailModal';
import SetMemberInfo from '../components/SetMemberInfo';
import type { Goods, OrderLot, SetMember } from '../types';
import { goodsProfitRate } from '../types';

const fmt = (n: number) => `¥${n.toLocaleString()}`;
const pct = (n: number) => `${n.toFixed(1)}%`;

type LotForm = { label: string; unit_price: string; quantity: string; ordered_date: string };

const GoodsPage: React.FC = () => {
  const { goods, reloadGoods, reloadEvents, companies, settings, categories } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editing, setEditing] = useState<Goods | null>(null);
  const [form, setForm] = useState({
    name: '', company_id: '', category_id: '', is_single_sale: true, single_sell_price: '',
    is_set: false, thumbnail: '', memo: '',
  });
  const [lots, setLots] = useState<LotForm[]>([{ label: '', unit_price: '', quantity: '', ordered_date: '' }]);
  const [members, setMembers] = useState<SetMember[]>([]);
  const [detail, setDetail] = useState<Goods | null>(null);
  const [filterCat, setFilterCat] = useState('');
  const [search, setSearch] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const alertRate = Number(settings.profit_alert_rate ?? 40);

  // 絞り込み
  const filteredGoods = useMemo(() => goods.filter(g => {
    if (filterCat && g.category_id !== filterCat) return false;
    if (search && !g.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [goods, filterCat, search]);

  const openNew = () => {
    setEditing(null);
    setForm({ name: '', company_id: '', category_id: '', is_single_sale: true, single_sell_price: '', is_set: false, thumbnail: '', memo: '' });
    setLots([{ label: '', unit_price: '', quantity: '', ordered_date: '' }]);
    setMembers([]);
    setModalOpen(true);
  };

  const openEdit = (g: Goods) => {
    setEditing(g);
    setForm({
      name: g.name,
      company_id: g.company_id ?? '',
      category_id: g.category_id ?? '',
      is_single_sale: g.is_single_sale,
      single_sell_price: g.single_sell_price ? String(g.single_sell_price) : '',
      is_set: g.is_set,
      thumbnail: g.thumbnail ?? '',
      memo: g.memo ?? '',
    });
    setLots(g.lots.length > 0
      ? g.lots.map(l => ({
          label: l.label ?? '',
          unit_price: String(l.unit_price),
          quantity: String(l.quantity),
          ordered_date: l.ordered_date ?? '',
        }))
      : [{ label: '', unit_price: '', quantity: '', ordered_date: '' }]);
    setMembers(g.set_members);
    setModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('このグッズを削除しますか？出品履歴も消えます。')) return;
    await deleteGoods(id);
    await reloadGoods();
    await reloadEvents();
  };

  const handleThumbnail = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => setForm(p => ({ ...p, thumbnail: ev.target?.result as string }));
    reader.readAsDataURL(file);
  };

  const addLot = () => setLots(p => [...p, { label: '', unit_price: '', quantity: '', ordered_date: '' }]);
  const removeLot = (i: number) => setLots(p => p.filter((_, j) => j !== i));
  const updateLot = (i: number, field: keyof LotForm, val: string) =>
    setLots(p => p.map((l, j) => j === i ? { ...l, [field]: val } : l));

  const addMember = (g: Goods) => {
    if (members.find(m => m.member_goods_id === g.id)) return;
    setMembers(p => [...p, { id: '', set_goods_id: '', member_goods_id: g.id, member_name: g.name }]);
  };
  const removeMember = (i: number) => setMembers(p => p.filter((_, j) => j !== i));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const lotData: OrderLot[] = lots
      .filter(l => l.quantity && Number(l.quantity) > 0)
      .map(l => ({
        id: '', goods_id: '',
        label: l.label || undefined,
        unit_price: Number(l.unit_price || 0),
        quantity: Number(l.quantity),
        ordered_date: l.ordered_date || undefined,
      }));

    await saveGoods({
      id: editing?.id,
      name: form.name,
      company_id: form.company_id || undefined,
      category_id: form.category_id || undefined,
      is_single_sale: form.is_single_sale,
      single_sell_price: form.is_single_sale ? Number(form.single_sell_price || 0) : 0,
      is_set: form.is_set,
      thumbnail: form.thumbnail || undefined,
      memo: form.memo || undefined,
      lots: form.is_set ? [] : lotData,
      setMembers: form.is_set ? members : [],
    });
    await reloadGoods();
    await reloadEvents();
    setModalOpen(false);
  };

  // プレビュー計算
  const previewOrdered = lots.reduce((s, l) => s + Number(l.quantity || 0), 0);
  const previewCost = lots.reduce((s, l) => s + Number(l.unit_price || 0) * Number(l.quantity || 0), 0);
  const selectableGoods = goods.filter(g => !g.is_set && g.id !== editing?.id);

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-bold text-primary">グッズ管理</h1>
          <p className="text-xs text-muted mt-0.5">グッズは複数イベントで使い回せます。在庫は全体で合算されます。</p>
        </div>
        <div className="flex gap-2">
          <Btn variant="secondary" onClick={() => setCatModalOpen(true)}><Tag size={14} className="inline mr-1" />種別管理</Btn>
          <Btn onClick={openNew}><Plus size={14} className="inline mr-1" />グッズ追加</Btn>
        </div>
      </div>

      {/* 絞り込みバー */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <div className="flex items-center gap-2">
          <Tag size={14} className="text-muted" />
          <Select value={filterCat} onChange={e => setFilterCat(e.target.value)} style={{ width: '200px' }}>
            <option value="">すべての種別</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          {filterCat && (
            <button onClick={() => setFilterCat('')} className="text-xs text-muted hover:text-primary flex items-center gap-1">
              <X size={12} />解除
            </button>
          )}
        </div>
        <div className="ml-auto">
          <Input placeholder="🔍 グッズ名" value={search} onChange={e => setSearch(e.target.value)} className="text-xs py-1.5 w-52" />
        </div>
      </div>

      {goods.length === 0 && (
        <div className="text-center text-muted py-16">グッズがありません。「グッズ追加」から登録してください。</div>
      )}
      {goods.length > 0 && filteredGoods.length === 0 && (
        <div className="text-center text-muted py-10">条件に合うグッズがありません。</div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filteredGoods.map(g => {
          const rate = goodsProfitRate(g);
          const isAlert = g.is_single_sale && rate < alertRate && rate !== 0;
          return (
            <div key={g.id} onClick={() => setDetail(g)}
              className={`bg-surface border rounded-xl p-4 flex gap-4 group cursor-pointer hover:border-accent transition-colors ${g.is_set ? 'border-accent/40' : 'border-border'}`}>
              <div className="w-16 h-16 shrink-0 rounded-lg bg-bg border border-border overflow-hidden flex items-center justify-center">
                {g.thumbnail
                  ? <img src={g.thumbnail} alt={g.name} className="w-full h-full object-cover" />
                  : <ImagePlus size={20} className="text-muted" />}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-primary">{g.name}</h3>
                    {g.category_name && <span className="text-xs px-2 py-0.5 rounded-full bg-bg text-accent border border-accent/30"><Tag size={9} className="inline mr-0.5" />{g.category_name}</span>}
                    {g.is_set && <span className="text-xs px-2 py-0.5 rounded-full bg-accent/20 text-accent border border-accent/30"><Package size={10} className="inline mr-0.5" />セット</span>}
                    {!g.is_single_sale && !g.is_set && <span className="text-xs px-2 py-0.5 rounded-full bg-bg text-muted border border-border">単品売りなし</span>}
                  </div>
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={e => { e.stopPropagation(); openEdit(g); }} className="p-1 rounded hover:bg-bg text-muted hover:text-primary"><Pencil size={14} /></button>
                    <button onClick={e => { e.stopPropagation(); handleDelete(g.id); }} className="p-1 rounded hover:bg-bg text-muted hover:text-red-400"><Trash2 size={14} /></button>
                  </div>
                </div>
                {g.company_name && <p className="text-xs text-muted">{g.company_name}</p>}

                {!g.is_set && (
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    <div><span className="text-xs text-muted">発注計 </span><span className="text-primary">{g.total_ordered}個</span></div>
                    <div><span className="text-xs text-muted">販売計 </span><span className="text-primary">{g.total_sold}個</span></div>
                    <div><span className="text-xs text-muted">在庫 </span><span className={`font-bold ${g.stock <= 0 ? 'text-green-400' : 'text-primary'}`}>{g.stock}個</span></div>
                    {g.lots.length > 1 && <div className="text-xs text-accent">ロット{g.lots.length}件</div>}
                  </div>
                )}

                {!g.is_set && g.is_single_sale && (
                  <div className="mt-2 flex flex-wrap gap-3">
                    <div className="px-3 py-1 rounded-md bg-bg border border-border text-xs">
                      <span className="text-muted">単品価格 </span>
                      <span className="text-primary">{fmt(g.single_sell_price)}</span>
                    </div>
                    {isAlert && (
                      <div className="px-3 py-1 rounded-md bg-yellow-900/20 border border-yellow-700 text-xs text-yellow-400">
                        ⚠️ 利益率 {pct(rate)}（目標 {alertRate}%未満）
                      </div>
                    )}
                  </div>
                )}

                {g.is_set && (
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    <div>
                      <span className="text-xs text-muted">作成可能 </span>
                      <span className={`font-bold ${g.stock <= 0 ? 'text-red-400' : 'text-primary'}`}>{g.stock}セット</span>
                    </div>
                    <div><span className="text-xs text-muted">販売計 </span><span className="text-primary">{g.total_sold}セット</span></div>
                  </div>
                )}

                {g.is_set && g.set_members.length > 0 && (
                  <div className="mt-2 text-xs text-muted">
                    構成：{g.set_members.map(m => m.member_name).join(' / ')}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 追加/編集モーダル */}
      {modalOpen && (
        <Modal title={editing ? 'グッズを編集' : 'グッズを追加'} onClose={() => setModalOpen(false)} width="max-w-2xl">
          <form onSubmit={handleSubmit}>
            {/* セット販売トグル */}
            <div className="mb-4 flex items-center gap-4 flex-wrap">
              <label className="flex items-center gap-2 cursor-pointer">
                <div onClick={() => setForm(p => ({ ...p, is_set: !p.is_set }))}
                  className={`w-10 h-5 rounded-full transition-colors relative ${form.is_set ? 'bg-accent' : 'bg-border'}`}>
                  <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${form.is_set ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </div>
                <span className="text-sm text-primary"><Package size={13} className="inline mr-1" />セット商品</span>
              </label>

              {!form.is_set && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <div onClick={() => setForm(p => ({ ...p, is_single_sale: !p.is_single_sale }))}
                    className={`w-10 h-5 rounded-full transition-colors relative ${form.is_single_sale ? 'bg-accent' : 'bg-border'}`}>
                    <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${form.is_single_sale ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </div>
                  <span className="text-sm text-primary">単品販売する</span>
                </label>
              )}
            </div>

            {/* セット商品の価格案内 */}
            {form.is_set && (
              <div className="mb-4 p-3 rounded-lg bg-bg border border-accent/30 text-xs text-muted">
                💡 セットの販売価格は、各イベントの出品画面で設定します（イベントごとに価格を変えられます）。
              </div>
            )}

            <div className="grid grid-cols-2 gap-x-4">
              <div className="col-span-2">
                <FormField label="グッズ名" required>
                  <Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} required />
                </FormField>
              </div>

              <FormField label="種別">
                <Select value={form.category_id} onChange={e => setForm(p => ({ ...p, category_id: e.target.value }))}>
                  <option value="">選択なし</option>
                  {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </FormField>

              {!form.is_set && (
                <FormField label="印刷会社">
                  <Select value={form.company_id} onChange={e => setForm(p => ({ ...p, company_id: e.target.value }))}>
                    <option value="">選択なし</option>
                    {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                </FormField>
              )}

              {!form.is_set && form.is_single_sale && (
                <FormField label="単品販売価格（円）">
                  <Input type="number" min={0} value={form.single_sell_price} onChange={e => setForm(p => ({ ...p, single_sell_price: e.target.value }))} />
                </FormField>
              )}

              <div className="col-span-2">
                <FormField label="サムネイル">
                  <div className="flex items-center gap-3">
                    {form.thumbnail && <img src={form.thumbnail} alt="t" className="w-14 h-14 object-cover rounded-lg border border-border" />}
                    <Btn type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                      <ImagePlus size={13} className="inline mr-1" />画像を選択
                    </Btn>
                    {form.thumbnail && <Btn type="button" variant="secondary" size="sm" onClick={() => setForm(p => ({ ...p, thumbnail: '' }))}>削除</Btn>}
                    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleThumbnail} />
                  </div>
                </FormField>
              </div>

              <div className="col-span-2">
                <FormField label="メモ">
                  <TextArea rows={2} value={form.memo} onChange={e => setForm(p => ({ ...p, memo: e.target.value }))} />
                </FormField>
              </div>
            </div>

            {/* ─── 発注ロット（セットでない場合）─── */}
            {!form.is_set && (
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm text-muted"><PackagePlus size={13} className="inline mr-1" />発注ロット（追加発注は行を足す）</label>
                  <Btn type="button" size="sm" variant="secondary" onClick={addLot}><Plus size={12} className="inline mr-1" />ロット追加</Btn>
                </div>
                <div className="flex gap-2 text-xs text-muted mb-1">
                  <span className="w-28 shrink-0">ラベル（任意）</span>
                  <span className="w-24 shrink-0">単価</span>
                  <span className="w-20 shrink-0">数量</span>
                  <span className="flex-1">発注日（任意）</span>
                </div>
                {lots.map((l, i) => (
                  <div key={i} className="flex gap-2 mb-2 items-center">
                    <Input style={{ width: '112px', flexShrink: 0 }} placeholder="夏コミ分" value={l.label} onChange={e => updateLot(i, 'label', e.target.value)} />
                    <Input style={{ width: '96px', flexShrink: 0 }} type="number" min={0} placeholder="単価" value={l.unit_price} onChange={e => updateLot(i, 'unit_price', e.target.value)} />
                    <Input style={{ width: '80px', flexShrink: 0 }} type="number" min={0} placeholder="数量" value={l.quantity} onChange={e => updateLot(i, 'quantity', e.target.value)} />
                    <Input style={{ flex: 1 }} type="date" value={l.ordered_date} onChange={e => updateLot(i, 'ordered_date', e.target.value)} />
                    <button type="button" onClick={() => removeLot(i)} className="text-muted hover:text-red-400 shrink-0"><X size={16} /></button>
                  </div>
                ))}
                {previewOrdered > 0 && (
                  <div className="mt-1 p-2 rounded-lg bg-bg border border-border text-xs flex gap-6">
                    <span className="text-muted">発注合計 <strong className="text-primary">{previewOrdered}個</strong></span>
                    <span className="text-muted">発注費合計 <strong className="text-primary">{fmt(previewCost)}</strong></span>
                    <span className="text-muted">平均単価 <strong className="text-primary">{fmt(previewOrdered > 0 ? Math.round(previewCost / previewOrdered) : 0)}</strong></span>
                  </div>
                )}
              </div>
            )}

            {/* ─── セット構成 ─── */}
            {form.is_set && (
              <div className="mb-4">
                <p className="text-sm text-muted mb-2">📦 構成グッズ（全グッズから選択）</p>
                {members.map((m, i) => (
                  <div key={i} className="flex items-center gap-2 mb-1.5 p-2 rounded-lg bg-bg border border-border">
                    <div className="flex-1 min-w-0">
                      <SetMemberInfo goods={goods.find(x => x.id === m.member_goods_id)} fallbackName={m.member_name} />
                    </div>
                    <button type="button" onClick={() => removeMember(i)} className="text-muted hover:text-red-400"><X size={14} /></button>
                  </div>
                ))}
                <div className="mt-1 max-h-48 overflow-y-auto border border-border rounded-lg">
                  {selectableGoods.filter(g => !members.find(m => m.member_goods_id === g.id)).map(g => (
                    <button key={g.id} type="button" onClick={() => addMember(g)}
                      className="w-full text-left px-3 py-2 text-muted hover:bg-surface hover:text-primary flex items-center justify-between gap-3 border-b border-border last:border-0">
                      <SetMemberInfo goods={g} fallbackName={g.name} />
                      <span className="text-xs text-accent shrink-0">+ 追加</span>
                    </button>
                  ))}
                  {selectableGoods.filter(g => !members.find(m => m.member_goods_id === g.id)).length === 0 && (
                    <p className="text-center text-xs text-muted py-3">追加できるグッズがありません</p>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Btn variant="secondary" type="button" onClick={() => setModalOpen(false)}>キャンセル</Btn>
              <Btn type="submit">{editing ? '更新' : '追加'}</Btn>
            </div>
          </form>
        </Modal>
      )}

      {/* 詳細モーダル */}
      {detail && (
        <GoodsDetailModal goods={detail} onClose={() => setDetail(null)} onEdit={openEdit} />
      )}

      {/* 種別管理モーダル */}
      {catModalOpen && (
        <CategoryManager onClose={() => setCatModalOpen(false)} />
      )}
    </div>
  );
};

// ─── 種別管理モーダル ──────────────────────────────
const CategoryManager: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { categories, reloadCategories, reloadGoods } = useApp();
  const [newName, setNewName] = useState('');
  const [newReading, setNewReading] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editReading, setEditReading] = useState('');

  const [error, setError] = useState('');

  // 失敗時にモーダル内へエラーを表示する共通処理
  const run = async (action: () => Promise<void>, label: string) => {
    setError('');
    try {
      await action();
    } catch (e) {
      console.error(`${label}エラー`, e);
      setError(`${label}に失敗しました：${String(e)}`);
    }
  };

  const add = () => run(async () => {
    if (!newName.trim()) return;
    await saveCategory(newName.trim(), newReading.trim() || undefined);
    setNewName('');
    setNewReading('');
    await reloadCategories();
  }, '種別の追加');

  const saveEdit = () => run(async () => {
    if (!editId || !editName.trim()) return;
    await saveCategory(editName.trim(), editReading.trim() || undefined, editId);
    setEditId(null);
    await reloadCategories();
    await reloadGoods();
  }, '種別の更新');

  const remove = (id: string) => run(async () => {
    if (!confirm('この種別を削除しますか？（グッズからは種別が外れます）')) return;
    await deleteCategory(id);
    await reloadCategories();
    await reloadGoods();
  }, '種別の削除');

  return (
    <Modal title="グッズ種別の管理" onClose={onClose} width="max-w-2xl">
      {/* エラー表示 */}
      {error && (
        <div role="alert" className="mb-3 p-2 rounded-lg bg-red-900/20 border border-red-800 text-xs text-red-400 break-all">
          {error}
        </div>
      )}
      {/* 追加 */}
      <div className="flex gap-2 mb-1">
        <Input
          placeholder="新しい種別名（例：アクリルスタンド）"
          value={newName}
          onChange={e => setNewName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') add(); }}
        />
        <Input
          placeholder="よみがな（例：あくりるすたんど）"
          value={newReading}
          onChange={e => setNewReading(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') add(); }}
          style={{ width: '220px', flexShrink: 0 }}
        />
        <Btn onClick={add}><Plus size={14} className="inline mr-1" />追加</Btn>
      </div>
      <p className="text-xs text-muted mb-4">よみがなを入れると50音順で並びます（省略時は名前で並びます）。</p>

      {/* 一覧 */}
      {categories.length === 0 ? (
        <p className="text-center text-muted py-6 text-sm">種別がまだありません。</p>
      ) : (
        <div className="space-y-2">
          {/* カラム見出し */}
          <div className="flex items-center gap-3 px-2 text-xs text-muted">
            <span className="flex-1">種別名</span>
            <span className="w-52 shrink-0">よみがな</span>
            <span className="w-16 shrink-0 text-right">操作</span>
          </div>
          {categories.map(c => (
            <div key={c.id} className="flex items-center gap-3 p-2 rounded-lg bg-bg border border-border">
              {editId === c.id ? (
                <>
                  <div className="flex-1">
                    <Input value={editName} onChange={e => setEditName(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') saveEdit(); }} autoFocus />
                  </div>
                  <Input value={editReading} placeholder="よみがな"
                    onChange={e => setEditReading(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') saveEdit(); }}
                    style={{ width: '208px', flexShrink: 0 }} />
                  <div className="shrink-0 flex justify-end gap-1">
                    <Btn size="sm" onClick={saveEdit}>保存</Btn>
                    <Btn size="sm" variant="secondary" onClick={() => setEditId(null)}>取消</Btn>
                  </div>
                </>
              ) : (
                <>
                  <span className="flex-1 text-sm text-primary truncate">
                    <Tag size={12} className="inline mr-1.5 text-accent" />{c.name}
                  </span>
                  <span className="w-52 shrink-0 text-sm text-muted truncate">{c.reading?.trim() || '—'}</span>
                  <div className="w-16 shrink-0 flex justify-end gap-1">
                    <button onClick={() => { setEditId(c.id); setEditName(c.name); setEditReading(c.reading ?? ''); }} className="p-1 text-muted hover:text-primary"><Pencil size={14} /></button>
                    <button onClick={() => remove(c.id)} className="p-1 text-muted hover:text-red-400"><Trash2 size={14} /></button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex justify-end pt-4">
        <Btn variant="secondary" onClick={onClose}>閉じる</Btn>
      </div>
    </Modal>
  );
};

export default GoodsPage;
