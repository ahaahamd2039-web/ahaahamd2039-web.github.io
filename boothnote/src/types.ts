export interface Setting {
  key: string;
  value: string;
}

export interface PriceLink {
  id: string;
  company_id: string;
  label: string;
  reading?: string;
  url: string;
}

export interface PrintCompany {
  id: string;
  name: string;
  reading?: string;
  url?: string;
  memo?: string;
  color?: string;
  created_at: string;
  price_links: PriceLink[];
}

export interface GoodsCategory {
  id: string;
  name: string;
  reading?: string;
  created_at: string;
}

export interface Event {
  id: string;
  name: string;
  date: string;
  memo?: string;
  status: 'preparing' | 'done';
  created_at: string;
}

// ─── 発注ロット ───────────────────────────────────
export interface OrderLot {
  id: string;
  goods_id: string;
  label?: string;
  unit_price: number;
  quantity: number;
  ordered_date?: string;
}

// ─── イベント出品 ─────────────────────────────────
export interface EventListing {
  id: string;
  event_id: string;
  goods_id: string;
  sell_price: number;
  sold_quantity: number;
}

// ─── セット構成 ───────────────────────────────────
export interface SetMember {
  id: string;
  set_goods_id: string;
  member_goods_id: string;
  member_name: string;
}

// ─── グッズマスター（集計値込み） ─────────────────
export interface Goods {
  id: string;
  name: string;
  company_id?: string;
  company_name?: string;
  category_id?: string;
  category_name?: string;
  is_single_sale: boolean;
  single_sell_price: number;
  is_set: boolean;
  thumbnail?: string;
  memo?: string;
  created_at: string;
  total_ordered: number;
  total_order_cost: number;
  total_sold: number;
  stock: number;
  lots: OrderLot[];
  set_members: SetMember[];
}

// ─── イベント内の出品行 ───────────────────────────
export interface ListingRow {
  listing: EventListing;
  goods_name: string;
  goods_thumbnail?: string;
  is_set: boolean;
  is_single_sale: boolean;
  unit_cost: number;
}

export interface EventSummary {
  event: Event;
  listing_count: number;
  total_sales: number;
  total_sold_qty: number;
  estimated_profit: number;
}

export type CashPhase = 'opening' | 'closing';

export interface CashCount {
  phase: CashPhase;
  denomination: number;
  count: number;
}

export interface GoodsSalesRow {
  event_name: string;
  event_date: string;
  sell_price: number;
  sold_quantity: number;
}

// ─── 在庫アラート判定（発注数の何%以下か）────────
export const isStockAlert = (g: Goods, alertPct: number): boolean => {
  if (g.total_ordered <= 0) return false;
  if (g.stock <= 0) return false;
  return (g.stock / g.total_ordered) * 100 <= alertPct;
};

// ─── グッズの利益率（単品販売） ───────────────────
export const goodsProfitRate = (g: Goods): number => {
  if (!g.is_single_sale || g.single_sell_price <= 0) return 0;
  const avgCost = g.total_ordered > 0 ? g.total_order_cost / g.total_ordered : 0;
  return ((g.single_sell_price - avgCost) / g.single_sell_price) * 100;
};
