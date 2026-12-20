use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Setting {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PrintCompany {
    pub id: String,
    pub name: String,
    pub reading: Option<String>,
    pub url: Option<String>,
    pub memo: Option<String>,
    pub color: Option<String>,
    pub created_at: String,
    pub price_links: Vec<PriceLink>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PriceLink {
    pub id: String,
    pub company_id: String,
    pub label: String,
    pub reading: Option<String>,
    pub url: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct GoodsCategory {
    pub id: String,
    pub name: String,
    pub reading: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Event {
    pub id: String,
    pub name: String,
    pub date: String,
    pub memo: Option<String>,
    pub status: String,
    pub created_at: String,
}

// ─── 発注ロット ─────────────────────────────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct OrderLot {
    pub id: String,
    pub goods_id: String,
    pub label: Option<String>,
    pub unit_price: i64,
    pub quantity: i64,
    pub ordered_date: Option<String>,
}

// ─── イベント出品 ───────────────────────────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct EventListing {
    pub id: String,
    pub event_id: String,
    pub goods_id: String,
    pub sell_price: i64,
    pub sold_quantity: i64,
}

// ─── セット構成 ─────────────────────────────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SetMember {
    pub id: String,
    pub set_goods_id: String,
    pub member_goods_id: String,
    pub member_name: String,
}

// ─── グッズマスター（集計値を含む） ──────────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Goods {
    pub id: String,
    pub name: String,
    pub company_id: Option<String>,
    pub company_name: Option<String>,
    pub category_id: Option<String>,
    pub category_name: Option<String>,
    pub is_single_sale: bool,
    pub single_sell_price: i64,
    pub is_set: bool,
    pub thumbnail: Option<String>,
    pub memo: Option<String>,
    pub created_at: String,
    // 集計値
    pub total_ordered: i64,      // 発注合計数
    pub total_order_cost: i64,   // 発注費合計
    pub total_sold: i64,         // 全イベント販売合計
    pub stock: i64,              // 在庫残（合算）
    pub lots: Vec<OrderLot>,
    pub set_members: Vec<SetMember>,
}

// ─── イベント内の出品行（グッズ情報込み） ─────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ListingRow {
    pub listing: EventListing,
    pub goods_name: String,
    pub goods_thumbnail: Option<String>,
    pub is_set: bool,
    pub is_single_sale: bool,
    pub unit_cost: i64, // 平均発注単価（利益計算用）
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct GoodsSalesRow {
    pub event_name: String,
    pub event_date: String,
    pub sell_price: i64,
    pub sold_quantity: i64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct EventSummary {
    pub event: Event,
    pub listing_count: i64,
    pub total_sales: i64,       // 売上合計
    pub total_sold_qty: i64,    // 販売個数合計
    pub estimated_profit: i64,  // 推定利益（売上 − 販売分の発注原価）
}

// ─── レジ金 ─────────────────────────────────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct CashCount {
    pub phase: String,        // "opening"（開始）または "closing"（終了）
    pub denomination: i64,    // 金種（円）
    pub count: i64,           // 枚数
}
