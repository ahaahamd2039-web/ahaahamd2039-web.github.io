import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-shell';
import type {
  Setting, PrintCompany, PriceLink, EventSummary,
  Goods, OrderLot, SetMember, ListingRow, GoodsSalesRow, GoodsCategory,
  CashCount, CashPhase,
} from './types';

// ─── 設定 ─────────────────────────────────────────
export const getSettings = () => invoke<Setting[]>('get_settings');
export const saveSetting = (key: string, value: string) =>
  invoke<void>('save_setting', { key, value });

// ─── 印刷会社 ─────────────────────────────────────
export const getCompanies = () => invoke<PrintCompany[]>('get_companies');
export const saveCompany = (params: {
  id?: string; name: string; reading?: string; url?: string; memo?: string; color?: string; priceLinks: PriceLink[];
}) =>
  invoke<string>('save_company', {
    id: params.id ?? null,
    name: params.name,
    reading: params.reading ?? null,
    url: params.url ?? null,
    memo: params.memo ?? null,
    color: params.color ?? null,
    priceLinks: params.priceLinks,
  });
export const deleteCompany = (id: string) => invoke<void>('delete_company', { id });

// ─── イベント ─────────────────────────────────────
export const getEvents = () => invoke<EventSummary[]>('get_events');
export const saveEvent = (params: {
  id?: string; name: string; date: string; memo?: string; status: string;
}) =>
  invoke<string>('save_event', {
    id: params.id ?? null,
    name: params.name,
    date: params.date,
    memo: params.memo ?? null,
    status: params.status,
  });
export const deleteEvent = (id: string) => invoke<void>('delete_event', { id });

// ─── グッズ種別 ───────────────────────────────────
export const getCategories = () => invoke<GoodsCategory[]>('get_categories');
export const saveCategory = (name: string, reading?: string, id?: string) =>
  invoke<string>('save_category', { id: id ?? null, name, reading: reading ?? null });
export const deleteCategory = (id: string) => invoke<void>('delete_category', { id });

// ─── グッズマスター ───────────────────────────────
export const getAllGoods = () => invoke<Goods[]>('get_all_goods');
export const getGoods = (id: string) => invoke<Goods>('get_goods', { id });

export const saveGoods = (params: {
  id?: string;
  name: string;
  company_id?: string;
  category_id?: string;
  is_single_sale: boolean;
  single_sell_price: number;
  is_set: boolean;
  thumbnail?: string;
  memo?: string;
  lots: OrderLot[];
  setMembers: SetMember[];
}) =>
  invoke<string>('save_goods', {
    id: params.id ?? null,
    name: params.name,
    companyId: params.company_id ?? null,
    categoryId: params.category_id ?? null,
    isSingleSale: params.is_single_sale,
    singleSellPrice: params.single_sell_price,
    isSet: params.is_set,
    thumbnail: params.thumbnail ?? null,
    memo: params.memo ?? null,
    lots: params.lots,
    setMembers: params.setMembers,
  });
export const deleteGoods = (id: string) => invoke<void>('delete_goods', { id });

// ─── イベント出品 ─────────────────────────────────
export const getEventListings = (eventId: string) =>
  invoke<ListingRow[]>('get_event_listings', { eventId });

export const addListing = (eventId: string, goodsId: string, sellPrice: number) =>
  invoke<string>('add_listing', { eventId, goodsId, sellPrice });

export const updateListing = (id: string, sellPrice: number, soldQuantity: number) =>
  invoke<void>('update_listing', { id, sellPrice, soldQuantity });

export const removeListing = (id: string) =>
  invoke<void>('remove_listing', { id });

export const getGoodsSalesHistory = (goodsId: string) =>
  invoke<GoodsSalesRow[]>('get_goods_sales_history', { goodsId });

// ─── レジ金 ───────────────────────────────────────
export const getCashCounts = (eventId: string) =>
  invoke<CashCount[]>('get_cash_counts', { eventId });

export const saveCashCounts = (eventId: string, phase: CashPhase, counts: CashCount[]) =>
  invoke<void>('save_cash_counts', { eventId, phase, counts });

// ─── 外部URL ──────────────────────────────────────
export const openUrl = (url: string) => open(url);
