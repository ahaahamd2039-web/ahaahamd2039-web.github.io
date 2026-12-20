import React, { useState, useEffect, useCallback } from 'react';
import { Pencil } from 'lucide-react';
import { getCashCounts, saveCashCounts } from '../api';
import Modal from './Modal';
import { Btn, Input } from './FormField';
import type { CashCount, CashPhase } from '../types';

// 管理する金種（円）
const DENOMINATIONS = [10000, 5000, 2000, 1000, 500, 100];

const fmt = (n: number) => `¥${n.toLocaleString()}`;

const PHASE_LABEL: Record<CashPhase, string> = {
  opening: '開始釣り銭',
  closing: '終了時の現金',
};

const sumOf = (counts: CashCount[], phase: CashPhase) =>
  counts.filter(c => c.phase === phase).reduce((s, c) => s + c.denomination * c.count, 0);

interface Props {
  eventId: string;
  // 現金売上（案A：売上合計をすべて現金とみなす）
  cashSales: number;
}

const CashRegisterCard: React.FC<Props> = ({ eventId, cashSales }) => {
  const [counts, setCounts] = useState<CashCount[]>([]);
  const [editPhase, setEditPhase] = useState<CashPhase | null>(null);
  const [draft, setDraft] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    setCounts(await getCashCounts(eventId));
  }, [eventId]);

  useEffect(() => { load(); }, [load]);

  const openEdit = (phase: CashPhase) => {
    const next: Record<number, string> = {};
    DENOMINATIONS.forEach(d => {
      const found = counts.find(c => c.phase === phase && c.denomination === d);
      next[d] = found ? String(found.count) : '';
    });
    setDraft(next);
    setEditPhase(phase);
  };

  const draftTotal = DENOMINATIONS.reduce((s, d) => s + d * Math.max(0, Math.floor(Number(draft[d] || 0))), 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPhase) return;
    const list: CashCount[] = DENOMINATIONS.map(d => ({
      phase: editPhase,
      denomination: d,
      count: Math.max(0, Math.floor(Number(draft[d] || 0))),
    }));
    await saveCashCounts(eventId, editPhase, list);
    setEditPhase(null);
    await load();
  };

  const opening = sumOf(counts, 'opening');
  const closing = sumOf(counts, 'closing');
  const hasClosing = counts.some(c => c.phase === 'closing');
  // 差異 = 終了時現金 − 開始釣り銭 − 現金売上
  const diff = closing - opening - cashSales;

  return (
    <div className="bg-surface border border-border rounded-xl p-4">
      <p className="text-xs text-muted mb-2">レジ金管理</p>
      <div className="space-y-1 text-sm">
        <div className="flex justify-between items-center">
          <span className="text-muted">開始釣り銭</span>
          <span className="flex items-center gap-2">
            <span className="text-primary">{fmt(opening)}</span>
            <button onClick={() => openEdit('opening')} className="p-1 rounded border border-border text-muted hover:text-primary hover:border-accent"><Pencil size={12} /></button>
          </span>
        </div>
        <div className="flex justify-between"><span className="text-muted">現金売上（売上合計）</span><span className="text-accent">{fmt(cashSales)}</span></div>
        <div className="flex justify-between"><span className="text-muted">あるべき現金</span><span className="text-primary">{fmt(opening + cashSales)}</span></div>
        <div className="flex justify-between items-center">
          <span className="text-muted">終了時の現金</span>
          <span className="flex items-center gap-2">
            <span className="text-primary">{hasClosing ? fmt(closing) : '未入力'}</span>
            <button onClick={() => openEdit('closing')} className="p-1 rounded border border-border text-muted hover:text-primary hover:border-accent"><Pencil size={12} /></button>
          </span>
        </div>
        <div className="flex justify-between font-bold text-base mt-1 pt-1 border-t border-border">
          <span className="text-muted">過不足</span>
          {hasClosing ? (
            <span className={diff === 0 ? 'text-green-400' : 'text-red-400'}>
              {diff > 0 ? '+' : diff < 0 ? '−' : ''}{fmt(Math.abs(diff))}
            </span>
          ) : <span className="text-muted">—</span>}
        </div>
      </div>
      <p className="text-xs text-muted mt-2">※ 過不足 = 終了時の現金 − 開始釣り銭 − 売上合計。売上はすべて現金とみなします。</p>

      {editPhase && (
        <Modal title={`${PHASE_LABEL[editPhase]}を入力`} onClose={() => setEditPhase(null)} width="max-w-sm">
          <form onSubmit={handleSave} className="space-y-2">
            {DENOMINATIONS.map(d => (
              <div key={d} className="flex items-center gap-3">
                <span className="w-20 text-sm text-primary text-right">{fmt(d)}</span>
                <span className="text-muted text-xs">×</span>
                <Input
                  type="number" min={0} step={1}
                  value={draft[d] ?? ''}
                  onChange={e => setDraft(p => ({ ...p, [d]: e.target.value }))}
                  className="w-24 py-1 text-right text-sm"
                />
                <span className="text-xs text-muted">枚</span>
                <span className="flex-1 text-right text-xs text-muted">
                  {fmt(d * Math.max(0, Math.floor(Number(draft[d] || 0))))}
                </span>
              </div>
            ))}
            <div className="flex justify-between font-bold pt-2 border-t border-border">
              <span className="text-muted">合計</span>
              <span className="text-accent">{fmt(draftTotal)}</span>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Btn variant="secondary" type="button" onClick={() => setEditPhase(null)}>キャンセル</Btn>
              <Btn type="submit">保存</Btn>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default CashRegisterCard;
