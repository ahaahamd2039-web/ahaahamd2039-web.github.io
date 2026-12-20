import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Globe, Plus, Pencil, Trash2, X } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { saveCompany, deleteCompany, openUrl } from '../api';
import Modal from '../components/Modal';
import { FormField, Input, TextArea, Btn } from '../components/FormField';
import type { PrintCompany } from '../types';

const ACCENT_COLORS = ['#1e3a5f', '#a06cff', '#4a9a40', '#e07040', '#c05080', '#2a8080'];

type LinkForm = { label: string; reading: string; url: string };
const emptyLink = (): LinkForm => ({ label: '', reading: '', url: '' });

const CompaniesPage: React.FC = () => {
  const { companies, reloadCompanies } = useApp();
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PrintCompany | null>(null);
  const [form, setForm] = useState({ name: '', reading: '', url: '', memo: '', color: ACCENT_COLORS[0] });
  const [links, setLinks] = useState<LinkForm[]>([]);


  const toggle = (id: string) => setOpenIds(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const openNew = () => {
    setEditing(null);
    setForm({ name: '', reading: '', url: '', memo: '', color: ACCENT_COLORS[0] });
    setLinks([emptyLink()]); // デフォルト1行
    setModalOpen(true);
  };

  const openEdit = (c: PrintCompany) => {
    setEditing(c);
    setForm({ name: c.name, reading: c.reading ?? '', url: c.url ?? '', memo: c.memo ?? '', color: c.color ?? ACCENT_COLORS[0] });
    // 既存リンクがなければ1行追加
    const existing = c.price_links.map(l => ({ label: l.label, reading: l.reading ?? '', url: l.url }));
    setLinks(existing.length > 0 ? existing : [emptyLink()]);
    setModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('この印刷会社を削除しますか？')) return;
    await deleteCompany(id);
    await reloadCompanies();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveCompany({
      id: editing?.id,
      name: form.name,
      reading: form.reading.trim() || undefined,
      url: form.url || undefined,
      memo: form.memo || undefined,
      color: form.color,
      priceLinks: links.map((l, i) => ({
        id: String(i), company_id: '',
        label: l.label,
        reading: l.reading.trim() || undefined,
        url: l.url,
      })),
    });
    await reloadCompanies();
    setModalOpen(false);
  };

  const addLink = () => setLinks(p => [...p, emptyLink()]);
  const removeLink = (i: number) => setLinks(p => p.filter((_, j) => j !== i));
  const updateLink = (i: number, field: keyof LinkForm, val: string) =>
    setLinks(p => p.map((l, j) => j === i ? { ...l, [field]: val } : l));

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-primary">印刷会社管理</h1>
        <Btn onClick={openNew}><Plus size={14} className="inline mr-1" />印刷会社を追加</Btn>
      </div>

      {/* 会社リスト（アコーディオン） */}
      {companies.length === 0 && (
        <div className="text-center text-muted py-12">印刷会社が登録されていません。</div>
      )}
      <div className="space-y-2 mb-8">
        {companies.map(c => {
          const isOpen = openIds.has(c.id);
          return (
            <div
              key={c.id}
              className={`bg-surface border rounded-xl overflow-hidden transition-colors ${isOpen ? 'border-accent' : 'border-border'}`}
            >
              {/* ヘッダー行 */}
              <div className="w-full flex items-center gap-3 px-4 py-3">
                <button
                  onClick={() => toggle(c.id)}
                  className="flex items-center gap-3 flex-1 text-left"
                >
                  <div className="w-1 h-8 rounded-full shrink-0" style={{ backgroundColor: c.color ?? '#1e3a5f' }} />
                  {isOpen
                    ? <ChevronDown size={16} className="text-accent shrink-0" />
                    : <ChevronRight size={16} className="text-muted shrink-0" />
                  }
                  <span className="font-bold text-primary flex-1">{c.name}</span>
                  <span className="text-xs text-muted hidden md:block">
                    料金参照 {c.price_links.length}件
                  </span>
                </button>
                {c.url && (
                  <button
                    onClick={e => { e.stopPropagation(); openUrl(c.url!); }}
                    className="flex items-center gap-1 text-xs text-accent border border-accent rounded-full px-3 py-1 hover:bg-accent hover:text-white transition-colors shrink-0"
                  >
                    <Globe size={12} />WEB
                  </button>
                )}
              </div>

              {/* 展開コンテンツ */}
              {isOpen && (
                <div className="border-t border-border px-4 py-4">
                  {c.memo && (
                    <div className="mb-3 text-sm text-muted whitespace-pre-line">
                      <span className="text-xs text-muted font-bold mr-2">メモ</span>{c.memo}
                    </div>
                  )}

                  {/* 料金参照ページボタン */}
                  {c.price_links.length > 0 && (
                    <div className="mb-3">
                      <p className="text-xs text-muted mb-1.5">🔗 料金参照ページ</p>
                      <div className="flex flex-wrap gap-2">
                        {c.price_links.map(link => (
                          <button
                            key={link.id}
                            onClick={() => openUrl(link.url)}
                            className="flex items-center gap-1 text-xs px-3 py-1 rounded-full border border-accent text-accent hover:bg-accent hover:text-white transition-colors"
                          >
                            <Globe size={11} />{link.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 mt-2">
                    <Btn size="sm" variant="secondary" onClick={() => openEdit(c)}>
                      <Pencil size={12} className="inline mr-1" />編集
                    </Btn>
                    <Btn size="sm" variant="danger" onClick={() => handleDelete(c.id)}>
                      <Trash2 size={12} className="inline mr-1" />削除
                    </Btn>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 追加/編集モーダル */}
      {modalOpen && (
        <Modal title={editing ? '印刷会社を編集' : '印刷会社を追加'} onClose={() => setModalOpen(false)} width="max-w-xl">
          <form onSubmit={handleSubmit}>
            <FormField label="会社名" required>
              <Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} required />
            </FormField>
            <FormField label="よみがな（50音順の並び替え用）">
              <Input placeholder="例：ぷりんとかいしゃ" value={form.reading} onChange={e => setForm(p => ({ ...p, reading: e.target.value }))} />
            </FormField>
            <FormField label="公式サイトURL">
              <Input type="text" placeholder="https://" value={form.url} onChange={e => setForm(p => ({ ...p, url: e.target.value }))} />
            </FormField>
            <FormField label="メモ">
              <TextArea rows={2} value={form.memo} onChange={e => setForm(p => ({ ...p, memo: e.target.value }))} />
            </FormField>
            <FormField label="カラー">
              <div className="flex gap-2">
                {ACCENT_COLORS.map(col => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setForm(p => ({ ...p, color: col }))}
                    className="w-7 h-7 rounded-full border-2 transition-all"
                    style={{ backgroundColor: col, borderColor: form.color === col ? '#fff' : 'transparent' }}
                  />
                ))}
              </div>
            </FormField>

            {/* 料金参照ページ */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-sm text-muted">🔗 料金参照ページ（ラベルとURLをセットで登録）</label>
                <Btn type="button" size="sm" variant="secondary" onClick={addLink}>
                  <Plus size={12} className="inline mr-1" />行を追加
                </Btn>
              </div>
              <div className="flex text-xs text-muted mb-1 gap-2">
                <span style={{ width: '160px', flexShrink: 0 }}>ラベル名</span>
                <span style={{ width: '140px', flexShrink: 0 }}>よみがな</span>
                <span>URL</span>
              </div>
              {links.map((l, i) => (
                <div key={i} className="flex gap-2 mb-2 items-center">
                  <Input
                    style={{ width: '160px', flexShrink: 0 }}
                    placeholder="ラベル名"
                    value={l.label}
                    onChange={e => updateLink(i, 'label', e.target.value)}
                  />
                  <Input
                    style={{ width: '140px', flexShrink: 0 }}
                    placeholder="よみがな"
                    value={l.reading}
                    onChange={e => updateLink(i, 'reading', e.target.value)}
                  />
                  <Input
                    style={{ flex: 1 }}
                    placeholder="https://..."
                    type="text"
                    value={l.url}
                    onChange={e => updateLink(i, 'url', e.target.value)}
                  />
                  <button type="button" onClick={() => removeLink(i)} className="text-muted hover:text-red-400 shrink-0">
                    <X size={16} />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Btn variant="secondary" type="button" onClick={() => setModalOpen(false)}>キャンセル</Btn>
              <Btn type="submit">{editing ? '更新' : '追加'}</Btn>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default CompaniesPage;
