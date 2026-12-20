// 会場用レジPWAとの連携JSON（docs/sync-format.md を参照）
import type { CashCount, CashPhase, Event, ListingRow } from './types';

export const SCHEMA_VERSION = 1;
// CashRegisterCard.tsx の金種と同じ値にすること
export const CASH_DENOMINATIONS = [10000, 5000, 2000, 1000, 500, 100];
// 書き出すサムネイルの長辺(px)。レジ画面では小さく表示するため小さくてよい
const THUMBNAIL_SIZE = 160;

export interface EventPlan {
  type: 'boothnote.event-plan';
  schema_version: number;
  exported_at: string;
  event: { id: string; name: string; date: string };
  listings: {
    listing_id: string;
    goods_id: string;
    name: string;
    sell_price: number;
    is_set: boolean;
    thumbnail?: string;
  }[];
  cash_denominations: number[];
}

export interface EventResult {
  type: 'boothnote.event-result';
  schema_version: number;
  exported_at: string;
  event: { id: string };
  plan_exported_at: string;
  listings: { listing_id: string; sell_price: number; sold_quantity: number }[];
  cash_counts?: CashCount[];
}

// ─── 書き出し ─────────────────────────────────────
// 画像を縮小したJPEGのData URLに変換する。失敗した場合は undefined
const shrinkThumbnail = (src: string): Promise<string | undefined> =>
  new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, THUMBNAIL_SIZE / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(undefined);
      // 透過PNGの背景が黒くならないよう白で塗る
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => resolve(undefined);
    img.src = src;
  });

export const buildEventPlan = async (event: Event, listings: ListingRow[]): Promise<EventPlan> => {
  const thumbs = await Promise.all(
    listings.map(r => (r.goods_thumbnail ? shrinkThumbnail(r.goods_thumbnail) : Promise.resolve(undefined))),
  );
  return {
    type: 'boothnote.event-plan',
    schema_version: SCHEMA_VERSION,
    exported_at: new Date().toISOString(),
    event: { id: event.id, name: event.name, date: event.date },
    listings: listings.map((r, i) => ({
      listing_id: r.listing.id,
      goods_id: r.listing.goods_id,
      name: r.goods_name,
      sell_price: r.listing.sell_price,
      is_set: r.is_set,
      ...(thumbs[i] ? { thumbnail: thumbs[i] } : {}),
    })),
    cash_denominations: CASH_DENOMINATIONS,
  };
};
// ブラウザのダウンロード機能でJSONを保存する
export const downloadJson = (filename: string, data: unknown) => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// ファイル名に使えない文字を除く
export const safeFilename = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, '_');

// ─── 取り込み検証 ─────────────────────────────────
const isNonNegInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0;

export interface ParseOk { ok: true; result: EventResult }
export interface ParseNg { ok: false; errors: string[] }

// 結果ファイルを検証する。1件でも不正なら全体を拒否する
export const parseEventResult = (
  text: string,
  eventId: string,
  currentListings: ListingRow[],
): ParseOk | ParseNg => {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['JSONとして読み込めません。'] };
  }
  const d = raw as Partial<EventResult> | null;
  if (!d || typeof d !== 'object') return { ok: false, errors: ['ファイルの形式が正しくありません。'] };

  const errors: string[] = [];
  if (d.type !== 'boothnote.event-result') errors.push('結果ファイルではありません(typeが不一致)。');
  if (d.schema_version !== SCHEMA_VERSION) errors.push(`未対応のバージョンです(schema_version: ${String(d.schema_version)})。`);
  if (d.event?.id !== eventId) errors.push('このイベントのファイルではありません(event.idが不一致)。');
  if (!Array.isArray(d.listings)) errors.push('listingsがありません。');
  if (errors.length > 0) return { ok: false, errors };

  const known = new Set(currentListings.map(r => r.listing.id));
  const seen = new Set<string>();
  d.listings!.forEach((l, i) => {
    if (!l || typeof l.listing_id !== 'string' || !known.has(l.listing_id)) {
      errors.push(`listings[${i}]: このイベントに存在しない出品です。`);
      return;
    }
    if (seen.has(l.listing_id)) errors.push(`listings[${i}]: 出品が重複しています。`);
    seen.add(l.listing_id);
    if (!isNonNegInt(l.sold_quantity)) errors.push(`listings[${i}]: 販売数が0以上の整数ではありません。`);
    if (!isNonNegInt(l.sell_price)) errors.push(`listings[${i}]: 販売価格が0以上の整数ではありません。`);
  });

  (d.cash_counts ?? []).forEach((c, i) => {
    if (!c || (c.phase !== 'opening' && c.phase !== 'closing')) errors.push(`cash_counts[${i}]: phaseが不正です。`);
    else if (!CASH_DENOMINATIONS.includes(c.denomination)) errors.push(`cash_counts[${i}]: 未対応の金種です(${String(c.denomination)})。`);
    else if (!isNonNegInt(c.count)) errors.push(`cash_counts[${i}]: 枚数が0以上の整数ではありません。`);
  });

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, result: d as EventResult };
};

// ─── 差分表示用 ───────────────────────────────────
export interface DiffRow {
  listingId: string;
  name: string;
  oldPrice: number;
  newPrice: number;
  oldSold: number;
  newSold: number;
}

export const buildDiff = (result: EventResult, current: ListingRow[]): DiffRow[] =>
  result.listings.map(l => {
    const cur = current.find(r => r.listing.id === l.listing_id)!;
    return {
      listingId: l.listing_id,
      name: cur.goods_name,
      oldPrice: cur.listing.sell_price,
      newPrice: l.sell_price,
      oldSold: cur.listing.sold_quantity,
      newSold: l.sold_quantity,
    };
  });

// 結果ファイルに含まれるフェーズごとの金種別枚数(全金種を補完する)
export const cashCountsByPhase = (result: EventResult): Partial<Record<CashPhase, CashCount[]>> => {
  const out: Partial<Record<CashPhase, CashCount[]>> = {};
  (['opening', 'closing'] as CashPhase[]).forEach(phase => {
    const rows = (result.cash_counts ?? []).filter(c => c.phase === phase);
    if (rows.length === 0) return;
    out[phase] = CASH_DENOMINATIONS.map(d => ({
      phase,
      denomination: d,
      count: rows.find(c => c.denomination === d)?.count ?? 0,
    }));
  });
  return out;
};
