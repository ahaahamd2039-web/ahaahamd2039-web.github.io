import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Check, Pencil, Package, X } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { getEventListings, addListing, updateListing, removeListing } from '../api';
import Modal from '../components/Modal';
import { Btn, Input } from '../components/FormField';
import PdfExport from '../components/PdfExport';
import CashRegisterCard from '../components/CashRegisterCard';
import GoodsDetailModal from '../components/GoodsDetailModal';
import SyncModal from '../components/SyncModal';
import type { ListingRow, Goods } from '../types';

const fmt = (n: number) => `¥${n.toLocaleString()}`;

const EventDetailPage: React.FC = () => {
  const { events, goods, reloadEvents, reloadGoods, settings } = useApp();
  const [searchParams] = useSearchParams();
  const eventId = searchParams.get('event') ?? '';
  const showPdf = searchParams.get('pdf') === '1';

  const eventInfo = events.find(e => e.event.id === eventId)?.event;
  const [listings, setListings] = useState<ListingRow[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [cashKey, setCashKey] = useState(0);
  const [editRow, setEditRow] = useState<{ id: string; price: string; sold: string } | null>(null);
  const [detail, setDetail] = useState<Goods | null>(null);

  const reload = async () => {
    if (eventId) {
      setListings(await getEventListings(eventId));
      // 販売数の変更は在庫残（goods.stock）にも影響するため両方を再取得する
      await Promise.all([reloadEvents(), reloadGoods()]);
    }
  };

  useEffect(() => { reload(); }, [eventId]);
  useEffect(() => { if (showPdf) setPdfOpen(true); }, [showPdf]);

  // 出品追加（デフォルト価格は単品価格）
  const handleAdd = async (goodsId: string, defaultPrice: number) => {
    await addListing(eventId, goodsId, defaultPrice);
    await reload();
  };

  const handleRemove = async (id: string) => {
    if (!confirm('この出品を取り消しますか？（グッズ自体は残ります）')) return;
    await removeListing(id);
    await reload();
  };

  const startEdit = (r: ListingRow) => {
    setEditRow({ id: r.listing.id, price: String(r.listing.sell_price), sold: String(r.listing.sold_quantity) });
  };

  const saveEdit = async () => {
    if (!editRow) return;
    await updateListing(editRow.id, Number(editRow.price || 0), Number(editRow.sold || 0));
    setEditRow(null);
    await reload();
  };

  // 集計
  const totalSales = listings.reduce((s, r) => s + r.listing.sell_price * r.listing.sold_quantity, 0);
  const totalProfit = listings.reduce((s, r) => s + (r.listing.sell_price - r.unit_cost) * r.listing.sold_quantity, 0);

  // 出品可能なグッズ（まだこのイベントに出していないもの）
  const availableGoods = goods.filter(g => !listings.find(l => l.listing.goods_id === g.id));

  if (!eventId || !eventInfo) {
    return <div className="flex-1 flex items-center justify-center text-muted">イベント一覧からイベントを選択してください。</div>;
  }

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="flex items-center justify-between mb-1">
        <div>
          <p className="text-xs text-muted">{eventInfo.date}</p>
          <h1 className="text-xl font-bold text-primary">{eventInfo.name}</h1>
        </div>
        <div className="flex gap-2">
          <Btn variant="secondary" onClick={() => setSyncOpen(true)}>📱 レジ連携</Btn>
          <Btn variant="secondary" onClick={() => setPdfOpen(true)}>📄 PDF出力</Btn>
          <Btn onClick={() => setAddOpen(true)}><Plus size={14} className="inline mr-1" />グッズを出品</Btn>
        </div>
      </div>

      <p className="text-xs text-muted mt-2 mb-4">
        過去に作ったグッズを呼び出して出品できます。在庫は全イベントで合算されます。
      </p>

      {/* 出品テーブル */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-bg text-muted text-xs">
              <th className="text-left px-4 py-2.5 w-10"></th>
              <th className="text-left px-2 py-2.5">グッズ名</th>
              <th className="text-right px-3 py-2.5">販売価格</th>
              <th className="text-right px-3 py-2.5">販売数</th>
              <th className="text-right px-3 py-2.5">売上</th>
              <th className="text-right px-3 py-2.5">在庫残</th>
              <th className="text-center px-3 py-2.5 w-24">操作</th>
            </tr>
          </thead>
          <tbody>
            {listings.length === 0 && (
              <tr><td colSpan={7} className="text-center text-muted py-10">まだ出品がありません。「グッズを出品」から追加してください。</td></tr>
            )}
            {listings.map((r, i) => {
              const g = goods.find(x => x.id === r.listing.goods_id);
              const isEditing = editRow?.id === r.listing.id;
              const sales = r.listing.sell_price * r.listing.sold_quantity;
              return (
                <tr key={r.listing.id} className={`border-t border-border ${i % 2 ? 'bg-bg/30' : ''}`}>
                  <td className="px-3 py-2">
                    <div className="w-8 h-8 rounded bg-bg border border-border flex items-center justify-center overflow-hidden">
                      {r.goods_thumbnail ? <img src={r.goods_thumbnail} alt="" className="w-full h-full object-cover" /> : <Package size={14} className="text-muted" />}
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <button
                      onClick={() => { const gg = goods.find(x => x.id === r.listing.goods_id); if (gg) setDetail(gg); }}
                      className="font-medium text-primary hover:text-accent hover:underline text-left"
                    >
                      {r.goods_name}
                    </button>
                    {r.is_set && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-accent/20 text-accent">セット</span>}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {isEditing
                      ? <Input type="number" min={0} value={editRow!.price} onChange={e => setEditRow({ ...editRow!, price: e.target.value })} className="w-24 py-1 text-right text-xs" />
                      : <span className="text-primary">{fmt(r.listing.sell_price)}</span>}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {isEditing
                      ? <Input type="number" min={0} value={editRow!.sold} onChange={e => setEditRow({ ...editRow!, sold: e.target.value })} className="w-20 py-1 text-right text-xs" />
                      : <span className="text-primary">{r.listing.sold_quantity}</span>}
                  </td>
                  <td className="px-3 py-2 text-right text-accent">{fmt(sales)}</td>
                  <td className="px-3 py-2 text-right">
                    <span className={g && g.stock <= 0 ? 'text-green-400' : 'text-muted'}>{g ? `${g.stock}個` : '—'}</span>
                  </td>
                  <td className="px-3 py-2 text-center">
                    {isEditing ? (
                      <div className="flex justify-center gap-1">
                        <button onClick={saveEdit} className="p-1.5 rounded bg-accent text-white hover:bg-accent/80"><Check size={13} /></button>
                        <button onClick={() => setEditRow(null)} className="p-1.5 rounded border border-border text-muted"><X size={13} /></button>
                      </div>
                    ) : (
                      <div className="flex justify-center gap-1">
                        <button onClick={() => startEdit(r)} className="p-1.5 rounded border border-border text-muted hover:text-primary hover:border-accent"><Pencil size={13} /></button>
                        <button onClick={() => handleRemove(r.listing.id)} className="p-1.5 rounded border border-border text-muted hover:text-red-400"><Trash2 size={13} /></button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 集計 */}
      {listings.length > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-4">
          <div className="bg-surface border border-border rounded-xl p-4">
            <p className="text-xs text-muted mb-2">このイベントの収支</p>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between"><span className="text-muted">売上合計</span><span className="text-accent">{fmt(totalSales)}</span></div>
              <div className="flex justify-between font-bold text-base mt-1 pt-1 border-t border-border">
                <span className="text-muted">推定利益</span>
                <span className={totalProfit >= 0 ? 'text-green-400' : 'text-red-400'}>{fmt(totalProfit)}</span>
              </div>
            </div>
            <p className="text-xs text-muted mt-2">※ 利益は平均発注単価をもとに算出</p>
          </div>
          <div className="bg-surface border border-border rounded-xl p-4 flex flex-col items-center justify-center gap-3">
            <p className="text-xs text-muted">このイベントのレポート</p>
            <Btn onClick={() => setPdfOpen(true)}>📄 PDFで出力</Btn>
          </div>
        </div>
      )}

      {/* レジ金管理 */}
      <div className="mt-4 max-w-md">
        <CashRegisterCard key={cashKey} eventId={eventId} cashSales={totalSales} />
      </div>

      {/* グッズ出品モーダル */}
      {addOpen && (
        <Modal title="グッズを出品" onClose={() => setAddOpen(false)} width="max-w-lg">
          <p className="text-sm text-muted mb-3">出品するグッズを選択してください。価格は後で変更できます。</p>
          <div className="max-h-96 overflow-y-auto border border-border rounded-lg">
            {availableGoods.length === 0 && (
              <p className="text-center text-muted py-8 text-sm">出品できるグッズがありません。先に「グッズ管理」で登録してください。</p>
            )}
            {availableGoods.map(g => (
              <div key={g.id} className="flex items-center gap-3 px-3 py-2.5 border-b border-border last:border-0 hover:bg-bg">
                <div className="w-10 h-10 rounded bg-bg border border-border flex items-center justify-center overflow-hidden shrink-0">
                  {g.thumbnail ? <img src={g.thumbnail} alt="" className="w-full h-full object-cover" /> : <Package size={16} className="text-muted" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-primary font-medium">{g.name}</p>
                  <p className="text-xs text-muted">
                    {g.is_set ? 'セット商品' : `在庫 ${g.stock}個`}
                    {g.is_single_sale && g.single_sell_price > 0 ? ` ・ 単品 ${fmt(g.single_sell_price)}` : ''}
                  </p>
                </div>
                <Btn size="sm" onClick={() => { handleAdd(g.id, g.single_sell_price || 0); }}>
                  <Plus size={12} className="inline mr-1" />出品
                </Btn>
              </div>
            ))}
          </div>
          <div className="flex justify-end pt-3">
            <Btn variant="secondary" onClick={() => setAddOpen(false)}>閉じる</Btn>
          </div>
        </Modal>
      )}

      {/* レジPWA連携 */}
      {syncOpen && (
        <SyncModal
          event={eventInfo}
          listings={listings}
          onImported={async () => { await reload(); setCashKey(k => k + 1); }}
          onClose={() => setSyncOpen(false)}
        />
      )}

      {/* PDF */}
      {pdfOpen && (
        <PdfExport event={eventInfo} listings={listings} settings={settings} onClose={() => setPdfOpen(false)} />
      )}

      {/* グッズ詳細 */}
      {detail && (
        <GoodsDetailModal goods={detail} onClose={() => setDetail(null)} />
      )}
    </div>
  );
};

export default EventDetailPage;
