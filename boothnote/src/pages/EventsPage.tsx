import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, ChevronDown, ChevronRight, FileText, Trash2, Pencil } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { saveEvent, deleteEvent } from '../api';
import Modal from '../components/Modal';
import { FormField, Input, TextArea, Select, Btn } from '../components/FormField';
import type { Event } from '../types';

const fmt = (yen: number) => `¥${yen.toLocaleString()}`;
const statusLabel = (s: string) => s === 'preparing' ? '準備中' : '終了';
const statusColor = (s: string) => s === 'preparing' ? 'text-green-500' : 'text-muted';

const EventsPage: React.FC = () => {
  const { events, reloadEvents } = useApp();
  const navigate = useNavigate();
  const [openYears, setOpenYears] = useState<Set<string>>(new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Event | null>(null);
  const [form, setForm] = useState({ name: '', date: '', memo: '', status: 'preparing' });

  const grouped = useMemo(() => {
    const map = new Map<string, typeof events>();
    events.forEach(s => {
      const year = s.event.date.slice(0, 4) || '未設定';
      if (!map.has(year)) map.set(year, []);
      map.get(year)!.push(s);
    });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [events]);

  React.useEffect(() => {
    if (grouped.length > 0) setOpenYears(new Set([grouped[0][0]]));
  }, [grouped.length]);

  const toggleYear = (year: string) => setOpenYears(prev => {
    const next = new Set(prev);
    next.has(year) ? next.delete(year) : next.add(year);
    return next;
  });

  const openNew = () => {
    setEditing(null);
    setForm({ name: '', date: '', memo: '', status: 'preparing' });
    setModalOpen(true);
  };

  const openEdit = (e: React.MouseEvent, ev: Event) => {
    e.stopPropagation();
    setEditing(ev);
    setForm({ name: ev.name, date: ev.date, memo: ev.memo ?? '', status: ev.status });
    setModalOpen(true);
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm('このイベントと出品記録を削除しますか？（グッズ自体は残ります）')) return;
    await deleteEvent(id);
    await reloadEvents();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveEvent({ id: editing?.id, ...form });
    await reloadEvents();
    setModalOpen(false);
  };

  const totalSales = events.reduce((s, e) => s + e.total_sales, 0);
  const totalProfit = events.reduce((s, e) => s + e.estimated_profit, 0);

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-primary">イベント一覧</h1>
        <Btn onClick={openNew}><Plus size={14} className="inline mr-1" />新規イベント</Btn>
      </div>

      {grouped.length === 0 && (
        <div className="text-center text-muted py-16">イベントがありません。「新規イベント」から追加してください。</div>
      )}

      {grouped.map(([year, summaries]) => (
        <div key={year} className="mb-3">
          <button onClick={() => toggleYear(year)}
            className="w-full flex items-center justify-between px-4 py-2.5 rounded-lg bg-surface border border-border hover:border-accent transition-colors">
            <span className="flex items-center gap-2 font-bold text-primary">
              {openYears.has(year) ? <ChevronDown size={16} className="text-accent" /> : <ChevronRight size={16} className="text-muted" />}
              {year}年
            </span>
            <span className="text-xs text-muted">{summaries.length}件</span>
          </button>

          {openYears.has(year) && (
            <div className="mt-2 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pl-2">
              {summaries.map(({ event, listing_count, total_sales, total_sold_qty, estimated_profit }) => (
                <div key={event.id} onClick={() => navigate(`/event?event=${event.id}`)}
                  className="relative bg-surface border border-border rounded-xl p-4 cursor-pointer hover:border-accent transition-colors group">
                  <div className={`absolute top-0 left-0 right-0 h-1 rounded-t-xl ${event.status === 'preparing' ? 'bg-green-500' : 'bg-accent'}`} />
                  <div className="absolute top-3 right-3 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={e => openEdit(e, event)} className="p-1 rounded hover:bg-bg text-muted hover:text-primary"><Pencil size={13} /></button>
                    <button onClick={e => handleDelete(e, event.id)} className="p-1 rounded hover:bg-bg text-muted hover:text-red-400"><Trash2 size={13} /></button>
                  </div>
                  <h3 className="font-bold text-primary text-sm mt-1 pr-12">{event.name}</h3>
                  <p className="text-xs text-muted mt-0.5">{event.date}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`text-xs ${statusColor(event.status)}`}>● {statusLabel(event.status)}</span>
                    <span className="text-xs text-muted">出品 {listing_count}点</span>
                  </div>
                  <div className="mt-3 space-y-1">
                    <div className="flex justify-between text-xs text-muted"><span>販売個数</span><span>{total_sold_qty}個</span></div>
                    <div className="flex justify-between text-xs text-muted"><span>売上</span><span className="text-accent">{fmt(total_sales)}</span></div>
                    <div className="flex justify-between text-xs font-bold">
                      <span className="text-muted">推定利益</span>
                      <span className={estimated_profit >= 0 ? 'text-green-400' : 'text-red-400'}>{fmt(estimated_profit)}</span>
                    </div>
                  </div>
                  <button onClick={e => { e.stopPropagation(); navigate(`/event?event=${event.id}&pdf=1`); }}
                    className="mt-3 flex items-center gap-1 text-xs text-accent hover:underline">
                    <FileText size={12} />PDF出力
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {events.length > 0 && (
        <div className="mt-6 bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-muted mb-2">総合収支（全イベント）</p>
          <div className="flex gap-6">
            <div><p className="text-xs text-muted">売上合計</p><p className="font-bold text-accent">{fmt(totalSales)}</p></div>
            <div><p className="text-xs text-muted">推定利益合計</p><p className={`font-bold ${totalProfit >= 0 ? 'text-green-400' : 'text-red-400'}`}>{fmt(totalProfit)}</p></div>
          </div>
        </div>
      )}

      {modalOpen && (
        <Modal title={editing ? 'イベントを編集' : '新規イベント'} onClose={() => setModalOpen(false)}>
          <form onSubmit={handleSubmit} className="space-y-1">
            <FormField label="イベント名" required>
              <Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} required />
            </FormField>
            <FormField label="開催日" required>
              <Input type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} required />
            </FormField>
            <FormField label="ステータス">
              <Select value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value }))}>
                <option value="preparing">準備中</option>
                <option value="done">終了</option>
              </Select>
            </FormField>
            <FormField label="メモ">
              <TextArea rows={3} value={form.memo} onChange={e => setForm(p => ({ ...p, memo: e.target.value }))} />
            </FormField>
            <div className="flex justify-end gap-2 pt-2">
              <Btn variant="secondary" type="button" onClick={() => setModalOpen(false)}>キャンセル</Btn>
              <Btn type="submit">{editing ? '更新' : '作成'}</Btn>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default EventsPage;
