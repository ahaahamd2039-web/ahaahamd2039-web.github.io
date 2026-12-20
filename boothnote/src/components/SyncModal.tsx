import React, { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import Modal from './Modal';
import { Btn } from './FormField';
import { updateListing, saveCashCounts } from '../api';
import {
  buildEventPlan, downloadJson, safeFilename, parseEventResult, buildDiff, cashCountsByPhase,
  type EventResult, type DiffRow,
} from '../syncFormat';
import type { Event, ListingRow } from '../types';

interface Props {
  event: Event;
  listings: ListingRow[];
  onImported: () => void;
  onClose: () => void;
}

const fmt = (n: number) => `¥${n.toLocaleString()}`;

const SyncModal: React.FC<Props> = ({ event, listings, onImported, onClose }) => {
  const [result, setResult] = useState<EventResult | null>(null);
  const [diff, setDiff] = useState<DiffRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const handleExport = async () => {
    downloadJson(`${safeFilename(event.name)}_plan.json`, await buildEventPlan(event, listings));
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDone(false);
    const parsed = parseEventResult(await file.text(), event.id, listings);
    if (!parsed.ok) {
      setResult(null);
      setDiff([]);
      setErrors(parsed.errors);
      return;
    }
    setErrors([]);
    setResult(parsed.result);
    setDiff(buildDiff(parsed.result, listings));
  };

  const handleApply = async () => {
    if (!result) return;
    setBusy(true);
    try {
      for (const d of diff) {
        await updateListing(d.listingId, d.newPrice, d.newSold);
      }
      const byPhase = cashCountsByPhase(result);
      for (const phase of ['opening', 'closing'] as const) {
        const counts = byPhase[phase];
        if (counts) await saveCashCounts(event.id, phase, counts);
      }
      setResult(null);
      setDiff([]);
      setDone(true);
      onImported();
    } catch (err) {
      setErrors([`反映中にエラーが発生しました: ${String(err)}`]);
    } finally {
      setBusy(false);
    }
  };

  const changed = diff.filter(d => d.oldPrice !== d.newPrice || d.oldSold !== d.newSold);
  const hasCash = result && (result.cash_counts?.length ?? 0) > 0;

  return (
    <Modal title="レジPWAと連携" onClose={onClose} width="max-w-2xl">
      <section className="mb-6">
        <h3 className="text-sm font-bold text-primary mb-1">1. 出品リストを書き出す</h3>
        <p className="text-xs text-muted mb-2">
          JSONファイルを保存し、Discordなどでスマホへ送ってレジPWAで読み込みます。
        </p>
        <Btn variant="secondary" onClick={handleExport} disabled={listings.length === 0}>
          <Download size={14} className="inline mr-1" />出品リストを書き出す
        </Btn>
        {listings.length === 0 && <p className="text-xs text-muted mt-1">出品がありません。</p>}
      </section>

      <section>
        <h3 className="text-sm font-bold text-primary mb-1">2. 販売結果を取り込む</h3>
        <p className="text-xs text-muted mb-2">
          レジPWAが書き出した結果ファイルを選びます。販売数は上書きされるため、同じファイルを再度取り込んでも二重に加算されません。
        </p>
        <label className="inline-block">
          <input type="file" accept="application/json,.json" onChange={handleFile} className="hidden" />
          <span className="inline-block cursor-pointer px-3 py-1.5 rounded-lg border border-border text-sm text-primary hover:border-accent">
            <Upload size={14} className="inline mr-1" />結果ファイルを選択
          </span>
        </label>

        {errors.length > 0 && (
          <ul className="mt-3 text-xs text-red-400 list-disc pl-5 space-y-0.5">
            {errors.map((m, i) => <li key={i}>{m}</li>)}
          </ul>
        )}

        {done && <p className="mt-3 text-sm text-green-400">取り込みました。</p>}

        {result && (
          <div className="mt-4">
            <p className="text-xs text-muted mb-2">
              以下の内容で上書きします。(会場データの書き出し日時: {new Date(result.exported_at).toLocaleString('ja-JP')})
            </p>
            <div className="border border-border rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-bg text-muted">
                    <th className="text-left px-3 py-2">グッズ名</th>
                    <th className="text-right px-3 py-2">販売数</th>
                    <th className="text-right px-3 py-2">販売価格</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.map(d => {
                    const soldChanged = d.oldSold !== d.newSold;
                    const priceChanged = d.oldPrice !== d.newPrice;
                    return (
                      <tr key={d.listingId} className="border-t border-border">
                        <td className="px-3 py-1.5 text-primary">{d.name}</td>
                        <td className={`px-3 py-1.5 text-right ${soldChanged ? 'text-accent font-bold' : 'text-muted'}`}>
                          {soldChanged ? `${d.oldSold} → ${d.newSold}` : d.newSold}
                        </td>
                        <td className={`px-3 py-1.5 text-right ${priceChanged ? 'text-accent font-bold' : 'text-muted'}`}>
                          {priceChanged ? `${fmt(d.oldPrice)} → ${fmt(d.newPrice)}` : fmt(d.newPrice)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted mt-2">
              変更あり: {changed.length}件{hasCash ? ' / レジ金も上書きします(含まれるフェーズのみ)' : ''}
            </p>
            <div className="flex justify-end gap-2 mt-3">
              <Btn variant="secondary" onClick={() => { setResult(null); setDiff([]); }}>キャンセル</Btn>
              <Btn onClick={handleApply} disabled={busy}>{busy ? '反映中…' : '反映する'}</Btn>
            </div>
          </div>
        )}
      </section>
    </Modal>
  );
};

export default SyncModal;
