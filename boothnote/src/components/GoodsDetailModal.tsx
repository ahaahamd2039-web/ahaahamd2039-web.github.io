import React, { useEffect, useState } from 'react';
import Modal from './Modal';
import SetMemberInfo from './SetMemberInfo';
import { useApp } from '../store/AppContext';
import { Package, ImagePlus } from 'lucide-react';
import { getGoodsSalesHistory } from '../api';
import type { Goods, GoodsSalesRow } from '../types';
import { goodsProfitRate } from '../types';

const fmt = (n: number) => `¥${n.toLocaleString()}`;
const pct = (n: number) => `${n.toFixed(1)}%`;

interface Props {
  goods: Goods;
  onClose: () => void;
  onEdit?: (g: Goods) => void;
}

const GoodsDetailModal: React.FC<Props> = ({ goods: g, onClose, onEdit }) => {
  const { goods: allGoods } = useApp();
  const [history, setHistory] = useState<GoodsSalesRow[]>([]);

  useEffect(() => {
    getGoodsSalesHistory(g.id).then(setHistory).catch(() => setHistory([]));
  }, [g.id]);

  const avgCost = g.total_ordered > 0 ? Math.round(g.total_order_cost / g.total_ordered) : 0;
  const rate = goodsProfitRate(g);

  return (
    <Modal title="グッズ詳細" onClose={onClose} width="max-w-2xl">
      {/* ヘッダー */}
      <div className="flex gap-4 mb-4">
        <div className="w-24 h-24 shrink-0 rounded-lg bg-bg border border-border overflow-hidden flex items-center justify-center">
          {g.thumbnail ? <img src={g.thumbnail} alt={g.name} className="w-full h-full object-cover" /> : <ImagePlus size={28} className="text-muted" />}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-bold text-primary">{g.name}</h2>
            {g.is_set && <span className="text-xs px-2 py-0.5 rounded-full bg-accent/20 text-accent border border-accent/30"><Package size={10} className="inline mr-0.5" />セット</span>}
            {!g.is_single_sale && !g.is_set && <span className="text-xs px-2 py-0.5 rounded-full bg-bg text-muted border border-border">単品売りなし</span>}
          </div>
          {g.company_name && <p className="text-sm text-muted mt-1">{g.company_name}</p>}
          {g.memo && <p className="text-sm text-muted mt-2 whitespace-pre-line">{g.memo}</p>}
        </div>
      </div>

      {/* セット構成 */}
      {g.is_set ? (
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-bold text-primary">📦 セット構成</h3>
            <div className="text-sm">
              <span className="text-xs text-muted">作成可能 </span>
              <span className={`font-bold ${g.stock <= 0 ? 'text-red-400' : 'text-accent'}`}>{g.stock}セット</span>
              <span className="text-xs text-muted ml-3">販売計 </span>
              <span className="font-bold text-primary">{g.total_sold}セット</span>
            </div>
          </div>
          <p className="text-xs text-muted mb-2">作成可能数は構成グッズの在庫で決まります。セットを売ると各構成グッズの在庫も減ります。</p>
          {g.set_members.length === 0 ? (
            <p className="text-xs text-muted">構成グッズが未設定です。</p>
          ) : (
            <div className="space-y-1">
              {g.set_members.map(m => {
                const mg = allGoods.find(x => x.id === m.member_goods_id);
                return (
                  <div key={m.member_goods_id} className="px-3 py-2 rounded-lg bg-bg border border-border flex items-center justify-between gap-3">
                    <SetMemberInfo goods={mg} fallbackName={m.member_name} />
                    {mg && (
                      <span className={`text-xs shrink-0 ${mg.stock <= 0 ? 'text-red-400' : 'text-muted'}`}>在庫 {mg.stock}個</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* 在庫サマリー */}
          <div className="grid grid-cols-4 gap-2 mb-4">
            <div className="bg-bg border border-border rounded-lg p-2 text-center">
              <p className="text-xs text-muted">発注計</p>
              <p className="font-bold text-primary">{g.total_ordered}個</p>
            </div>
            <div className="bg-bg border border-border rounded-lg p-2 text-center">
              <p className="text-xs text-muted">販売計</p>
              <p className="font-bold text-primary">{g.total_sold}個</p>
            </div>
            <div className="bg-bg border border-border rounded-lg p-2 text-center">
              <p className="text-xs text-muted">在庫残</p>
              <p className={`font-bold ${g.stock <= 0 ? 'text-green-400' : 'text-primary'}`}>{g.stock}個</p>
            </div>
            <div className="bg-bg border border-border rounded-lg p-2 text-center">
              <p className="text-xs text-muted">平均単価</p>
              <p className="font-bold text-primary">{fmt(avgCost)}</p>
            </div>
          </div>

          {/* 単品価格・利益率 */}
          {g.is_single_sale && (
            <div className="mb-4 flex gap-3 flex-wrap">
              <div className="px-3 py-1.5 rounded-md bg-bg border border-border text-sm">
                <span className="text-muted text-xs">単品価格 </span>
                <span className="text-primary font-bold">{fmt(g.single_sell_price)}</span>
              </div>
              {g.single_sell_price > 0 && (
                <div className="px-3 py-1.5 rounded-md bg-bg border border-border text-sm">
                  <span className="text-muted text-xs">利益率 </span>
                  <span className="text-accent font-bold">{pct(rate)}</span>
                </div>
              )}
            </div>
          )}

          {/* 発注ロット */}
          <div className="mb-4">
            <h3 className="text-sm font-bold text-primary mb-2">発注ロット</h3>
            <div className="border border-border rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-bg text-muted">
                    <th className="text-left px-3 py-2">ラベル</th>
                    <th className="text-right px-3 py-2">単価</th>
                    <th className="text-right px-3 py-2">数量</th>
                    <th className="text-right px-3 py-2">小計</th>
                    <th className="text-left px-3 py-2">発注日</th>
                  </tr>
                </thead>
                <tbody>
                  {g.lots.map((l, i) => (
                    <tr key={i} className="border-t border-border">
                      <td className="px-3 py-2 text-primary">{l.label || '—'}</td>
                      <td className="px-3 py-2 text-right text-primary">{fmt(l.unit_price)}</td>
                      <td className="px-3 py-2 text-right text-primary">{l.quantity}</td>
                      <td className="px-3 py-2 text-right text-primary">{fmt(l.unit_price * l.quantity)}</td>
                      <td className="px-3 py-2 text-muted">{l.ordered_date || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* 出品履歴 */}
      <div className="mb-4">
        <h3 className="text-sm font-bold text-primary mb-2">出品・販売履歴</h3>
        {history.length === 0 ? (
          <p className="text-xs text-muted">まだどのイベントにも出品されていません。</p>
        ) : (
          <div className="border border-border rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-bg text-muted">
                  <th className="text-left px-3 py-2">イベント</th>
                  <th className="text-left px-3 py-2">開催日</th>
                  <th className="text-right px-3 py-2">価格</th>
                  <th className="text-right px-3 py-2">販売数</th>
                  <th className="text-right px-3 py-2">売上</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="px-3 py-2 text-primary">{h.event_name}</td>
                    <td className="px-3 py-2 text-muted">{h.event_date}</td>
                    <td className="px-3 py-2 text-right text-primary">{fmt(h.sell_price)}</td>
                    <td className="px-3 py-2 text-right text-primary">{h.sold_quantity}</td>
                    <td className="px-3 py-2 text-right text-accent">{fmt(h.sell_price * h.sold_quantity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {onEdit && (
        <div className="flex justify-end">
          <button
            onClick={() => { onClose(); onEdit(g); }}
            className="px-4 py-2 text-sm rounded-md border border-border text-muted hover:text-primary hover:border-accent transition-colors"
          >
            このグッズを編集
          </button>
        </div>
      )}
    </Modal>
  );
};

export default GoodsDetailModal;
