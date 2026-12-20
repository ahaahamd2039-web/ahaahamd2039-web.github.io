import React, { useEffect, useState } from 'react';
import { Settings, Plus, Trash2, Pencil, Check, X } from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  saveCategory, deleteCategory, getItems, saveItem, deleteItem, addItemsBulk,
} from '../api';
import type { PromptItem } from '../types';

const PRESET_COLORS = ['#7c5cff', '#ff7ac6', '#4fc3f7', '#ffd166', '#06d6a0', '#ef476f', '#f78c6b', '#a0a0a0'];

const SettingsPage: React.FC = () => {
  const { categories, reloadCategories } = useApp();
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [items, setItems] = useState<PromptItem[]>([]);

  // 新規カテゴリ入力
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(PRESET_COLORS[0]);

  // ワード一括追加入力
  const [bulkText, setBulkText] = useState('');

  // カテゴリ名編集
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const loadItems = async (catId: string) => {
    try { setItems(await getItems(catId)); }
    catch (e) { console.error(e); }
  };

  useEffect(() => {
    if (!activeCat && categories.length > 0) {
      setActiveCat(categories[0].id);
    }
  }, [categories, activeCat]);

  useEffect(() => {
    if (activeCat) loadItems(activeCat);
    else setItems([]);
  }, [activeCat]);

  const handleAddCategory = async () => {
    const name = newCatName.trim();
    if (!name) return;
    const id = await saveCategory({ name, color: newCatColor, sortOrder: categories.length });
    setNewCatName('');
    await reloadCategories();
    setActiveCat(id);
  };

  const handleDeleteCategory = async (id: string, name: string) => {
    if (!confirm(`カテゴリ「${name}」とその中のお題をすべて削除しますか？`)) return;
    await deleteCategory(id);
    if (activeCat === id) setActiveCat(null);
    await reloadCategories();
  };

  const handleRenameCategory = async (id: string) => {
    const name = editName.trim();
    if (!name) return;
    const cat = categories.find(c => c.id === id);
    await saveCategory({ id, name, color: cat?.color, sortOrder: cat?.sort_order });
    setEditingCat(null);
    await reloadCategories();
  };

  const handleChangeColor = async (id: string, color: string) => {
    const cat = categories.find(c => c.id === id);
    if (!cat) return;
    await saveCategory({ id, name: cat.name, color, sortOrder: cat.sort_order });
    await reloadCategories();
  };

  const handleBulkAdd = async () => {
    if (!activeCat) return;
    const lines = bulkText.split('\n').map(s => s.trim()).filter(Boolean);
    if (lines.length === 0) return;
    await addItemsBulk(activeCat, lines);
    setBulkText('');
    await loadItems(activeCat);
    await reloadCategories();
  };

  const handleDeleteItem = async (id: string) => {
    await deleteItem(id);
    if (activeCat) {
      await loadItems(activeCat);
      await reloadCategories();
    }
  };

  const current = categories.find(c => c.id === activeCat) || null;

  return (
    <div className="flex flex-col h-full">
      <header className="px-6 py-4 border-b border-border flex items-center gap-2">
        <Settings size={18} className="text-accent" />
        <h1 className="text-base font-bold">設定 ・ お題リスト管理</h1>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* カテゴリ一覧 */}
        <div className="w-64 shrink-0 border-r border-border overflow-y-auto p-4">
          <p className="text-xs text-muted mb-2">カテゴリ</p>
          <div className="space-y-1 mb-4">
            {categories.map(c => (
              <div
                key={c.id}
                className={`group flex items-center gap-2 rounded-md px-2 py-1.5 cursor-pointer
                  ${activeCat === c.id ? 'bg-surface' : 'hover:bg-surface'}`}
                onClick={() => setActiveCat(c.id)}
              >
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: c.color || '#7c5cff' }} />
                {editingCat === c.id ? (
                  <input
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleRenameCategory(c.id)}
                    autoFocus
                    onClick={e => e.stopPropagation()}
                    className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-bg border border-border text-sm outline-none"
                  />
                ) : (
                  <span className="flex-1 text-sm truncate">{c.name}</span>
                )}
                <span className="text-[11px] text-muted shrink-0">{c.item_count}</span>
                {editingCat === c.id ? (
                  <button onClick={e => { e.stopPropagation(); handleRenameCategory(c.id); }} className="text-accent shrink-0">
                    <Check size={14} />
                  </button>
                ) : (
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 shrink-0">
                    <button
                      onClick={e => { e.stopPropagation(); setEditingCat(c.id); setEditName(c.name); }}
                      className="text-muted hover:text-primary"
                      title="名前を変更"
                    ><Pencil size={13} /></button>
                    <button
                      onClick={e => { e.stopPropagation(); handleDeleteCategory(c.id, c.name); }}
                      className="text-muted hover:text-red-400"
                      title="削除"
                    ><Trash2 size={13} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 新規カテゴリ */}
          <div className="border-t border-border pt-3 space-y-2">
            <input
              value={newCatName}
              onChange={e => setNewCatName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAddCategory()}
              placeholder="新しいカテゴリ名"
              className="w-full px-2.5 py-1.5 rounded-md bg-bg border border-border text-sm outline-none focus:border-accent"
            />
            <div className="flex gap-1.5 flex-wrap">
              {PRESET_COLORS.map(col => (
                <button
                  key={col}
                  onClick={() => setNewCatColor(col)}
                  className={`w-5 h-5 rounded-full border-2 ${newCatColor === col ? 'border-primary' : 'border-transparent'}`}
                  style={{ backgroundColor: col }}
                />
              ))}
            </div>
            <button
              onClick={handleAddCategory}
              disabled={!newCatName.trim()}
              className="w-full flex items-center justify-center gap-1 py-1.5 rounded-md bg-accent text-white text-sm hover:bg-accent-hover disabled:opacity-50"
            >
              <Plus size={14} /> 追加
            </button>
          </div>
        </div>

        {/* ワード一覧 */}
        <div className="flex-1 overflow-y-auto p-6">
          {!current ? (
            <p className="text-muted text-sm">左でカテゴリを選ぶか、新しく追加してください。</p>
          ) : (
            <>
              <div className="flex items-center gap-3 mb-4">
                <span className="w-4 h-4 rounded-full" style={{ backgroundColor: current.color || '#7c5cff' }} />
                <h2 className="text-base font-bold">{current.name}</h2>
                <span className="text-xs text-muted">{items.length} 語</span>
                <div className="flex gap-1.5 ml-2">
                  {PRESET_COLORS.map(col => (
                    <button
                      key={col}
                      onClick={() => handleChangeColor(current.id, col)}
                      className={`w-4 h-4 rounded-full border-2 ${current.color === col ? 'border-primary' : 'border-transparent'}`}
                      style={{ backgroundColor: col }}
                      title="色を変更"
                    />
                  ))}
                </div>
              </div>

              {/* 一括追加 */}
              <div className="mb-5">
                <textarea
                  value={bulkText}
                  onChange={e => setBulkText(e.target.value)}
                  rows={3}
                  placeholder="お題を1行に1つずつ入力（改行で複数まとめて追加）"
                  className="w-full px-3 py-2 rounded-md bg-bg border border-border text-sm outline-none focus:border-accent resize-none"
                />
                <button
                  onClick={handleBulkAdd}
                  disabled={!bulkText.trim()}
                  className="mt-2 flex items-center gap-1 px-4 py-1.5 rounded-md bg-accent text-white text-sm hover:bg-accent-hover disabled:opacity-50"
                >
                  <Plus size={14} /> まとめて追加
                </button>
              </div>

              {/* ワードチップ */}
              <div className="flex flex-wrap gap-2">
                {items.map(it => (
                  <EditableChip
                    key={it.id}
                    item={it}
                    onDelete={() => handleDeleteItem(it.id)}
                    onSave={async (text) => {
                      await saveItem(it.category_id, text, it.id);
                      if (activeCat) await loadItems(activeCat);
                    }}
                  />
                ))}
                {items.length === 0 && (
                  <p className="text-muted text-sm">まだお題がありません。上の欄から追加してください。</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ─── 編集可能なワードチップ ───────────────────────
const EditableChip: React.FC<{
  item: PromptItem;
  onDelete: () => void;
  onSave: (text: string) => Promise<void>;
}> = ({ item, onDelete, onSave }) => {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.text);

  if (editing) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-bg border border-accent px-2 py-1">
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') { onSave(text.trim() || item.text); setEditing(false); }
            if (e.key === 'Escape') { setText(item.text); setEditing(false); }
          }}
          autoFocus
          className="bg-transparent text-sm outline-none w-24"
        />
        <button onClick={() => { onSave(text.trim() || item.text); setEditing(false); }} className="text-accent">
          <Check size={13} />
        </button>
        <button onClick={() => { setText(item.text); setEditing(false); }} className="text-muted">
          <X size={13} />
        </button>
      </span>
    );
  }

  return (
    <span className="group inline-flex items-center gap-1.5 rounded-full bg-surface border border-border px-3 py-1 text-sm">
      <span onDoubleClick={() => setEditing(true)} className="cursor-text">{item.text}</span>
      <button onClick={() => setEditing(true)} className="text-muted hover:text-primary opacity-0 group-hover:opacity-100">
        <Pencil size={11} />
      </button>
      <button onClick={onDelete} className="text-muted hover:text-red-400 opacity-0 group-hover:opacity-100">
        <X size={13} />
      </button>
    </span>
  );
};

export default SettingsPage;
