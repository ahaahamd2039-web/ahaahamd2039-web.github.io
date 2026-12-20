use crate::models::*;
use rusqlite::{params, Connection};
use std::sync::Mutex;
use tauri::State;
use uuid::Uuid;
use chrono::Local;

pub struct DbState(pub Mutex<Connection>);

fn now() -> String {
    Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()
}

// ─── 設定 ──────────────────────────────────────────
#[tauri::command]
pub fn get_settings(state: State<DbState>) -> Result<Vec<Setting>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare("SELECT key, value FROM settings").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |row| Ok(Setting { key: row.get(0)?, value: row.get(1)? }))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_setting(state: State<DbState>, key: String, value: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value=?2",
        params![key, value],
    ).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── 印刷会社 ──────────────────────────────────────
#[tauri::command]
pub fn get_companies(state: State<DbState>) -> Result<Vec<PrintCompany>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare(
        "SELECT id, name, reading, url, memo, color, created_at FROM print_companies ORDER BY created_at"
    ).map_err(|e| e.to_string())?;
    let companies: Vec<PrintCompany> = stmt.query_map([], |row| {
        Ok(PrintCompany {
            id: row.get(0)?, name: row.get(1)?, reading: row.get(2)?, url: row.get(3)?,
            memo: row.get(4)?, color: row.get(5)?, created_at: row.get(6)?,
            price_links: vec![],
        })
    }).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for mut c in companies {
        let mut ls = conn.prepare("SELECT id, company_id, label, reading, url FROM price_links WHERE company_id=?1")
            .map_err(|e| e.to_string())?;
        c.price_links = ls.query_map(params![c.id], |row| {
            Ok(PriceLink { id: row.get(0)?, company_id: row.get(1)?, label: row.get(2)?, reading: row.get(3)?, url: row.get(4)? })
        }).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
        result.push(c);
    }
    Ok(result)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn save_company(
    state: State<DbState>,
    id: Option<String>,
    name: String,
    reading: Option<String>,
    url: Option<String>,
    memo: Option<String>,
    color: Option<String>,
    #[allow(non_snake_case)] priceLinks: Vec<PriceLink>,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let cid = id.unwrap_or_else(|| Uuid::new_v4().to_string());
    conn.execute(
        "INSERT INTO print_companies (id, name, reading, url, memo, color, created_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7)
         ON CONFLICT(id) DO UPDATE SET name=?2, reading=?3, url=?4, memo=?5, color=?6",
        params![cid, name, reading, url, memo, color.unwrap_or_else(|| "#1e3a5f".into()), now()],
    ).map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM price_links WHERE company_id=?1", params![cid]).map_err(|e| e.to_string())?;
    for l in priceLinks {
        conn.execute("INSERT INTO price_links (id, company_id, label, reading, url) VALUES (?1,?2,?3,?4,?5)",
            params![Uuid::new_v4().to_string(), cid, l.label, l.reading, l.url]).map_err(|e| e.to_string())?;
    }
    Ok(cid)
}

#[tauri::command]
pub fn delete_company(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM print_companies WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── グッズ種別 ────────────────────────────────────
#[tauri::command]
pub fn get_categories(state: State<DbState>) -> Result<Vec<GoodsCategory>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare("SELECT id, name, reading, created_at FROM goods_categories ORDER BY created_at")
        .map_err(|e| e.to_string())?;
    stmt.query_map([], |row| Ok(GoodsCategory {
        id: row.get(0)?, name: row.get(1)?, reading: row.get(2)?, created_at: row.get(3)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_category(
    state: State<DbState>,
    id: Option<String>,
    name: String,
    reading: Option<String>,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let cid = id.unwrap_or_else(|| Uuid::new_v4().to_string());
    conn.execute(
        "INSERT INTO goods_categories (id, name, reading, created_at) VALUES (?1,?2,?3,?4)
         ON CONFLICT(id) DO UPDATE SET name=?2, reading=?3",
        params![cid, name, reading, now()],
    ).map_err(|e| e.to_string())?;
    Ok(cid)
}

#[tauri::command]
pub fn delete_category(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM goods_categories WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── グッズマスター（内部集計ヘルパー）─────────────
#[allow(clippy::type_complexity)]
fn build_goods(conn: &Connection, id: &str) -> Result<Goods, String> {
    let (name, company_id, category_id, is_single, single_price, is_set, thumb, memo, created, company_name, category_name):
        (String, Option<String>, Option<String>, i64, i64, i64, Option<String>, Option<String>, String, Option<String>, Option<String>) =
        conn.query_row(
            "SELECT g.name, g.company_id, g.category_id, g.is_single_sale, g.single_sell_price, g.is_set,
                    g.thumbnail, g.memo, g.created_at, p.name, c.name
             FROM goods g
             LEFT JOIN print_companies p ON g.company_id=p.id
             LEFT JOIN goods_categories c ON g.category_id=c.id
             WHERE g.id=?1",
            params![id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?,
                      row.get(6)?, row.get(7)?, row.get(8)?, row.get(9)?, row.get(10)?)),
        ).map_err(|e| e.to_string())?;

    // ロット
    let mut lstmt = conn.prepare(
        "SELECT id, goods_id, label, unit_price, quantity, ordered_date FROM order_lots WHERE goods_id=?1 ORDER BY created_at"
    ).map_err(|e| e.to_string())?;
    let lots: Vec<OrderLot> = lstmt.query_map(params![id], |row| {
        Ok(OrderLot {
            id: row.get(0)?, goods_id: row.get(1)?, label: row.get(2)?,
            unit_price: row.get(3)?, quantity: row.get(4)?, ordered_date: row.get(5)?,
        })
    }).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;

    let total_ordered: i64 = lots.iter().map(|l| l.quantity).sum();
    let total_order_cost: i64 = lots.iter().map(|l| l.unit_price * l.quantity).sum();

    // 全イベント販売合計（このグッズ自身の直接販売）
    let direct_sold: i64 = conn.query_row(
        "SELECT COALESCE(SUM(sold_quantity),0) FROM event_listings WHERE goods_id=?1",
        params![id], |row| row.get(0),
    ).map_err(|e| e.to_string())?;

    // このグッズを構成員に含むセットの販売数も在庫から消費する
    // （セットを1個売る = 構成グッズを1個ずつ消費）
    let set_consumed: i64 = conn.query_row(
        "SELECT COALESCE(SUM(el.sold_quantity),0)
         FROM set_members m
         JOIN event_listings el ON el.goods_id = m.set_goods_id
         WHERE m.member_goods_id = ?1",
        params![id], |row| row.get(0),
    ).map_err(|e| e.to_string())?;

    let total_sold = direct_sold + set_consumed;

    // セット構成
    let mut sstmt = conn.prepare(
        "SELECT m.id, m.set_goods_id, m.member_goods_id, g.name
         FROM set_members m JOIN goods g ON m.member_goods_id=g.id WHERE m.set_goods_id=?1"
    ).map_err(|e| e.to_string())?;
    let set_members: Vec<SetMember> = sstmt.query_map(params![id], |row| {
        Ok(SetMember { id: row.get(0)?, set_goods_id: row.get(1)?, member_goods_id: row.get(2)?, member_name: row.get(3)? })
    }).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;

    let is_set_b = is_set != 0;
    // セットの在庫は「構成グッズの在庫の最小値」＝あと何セット作れるか。
    // 構成グッズが未設定なら0。
    let stock = if is_set_b {
        if set_members.is_empty() {
            0
        } else {
            set_members.iter()
                .map(|m| member_stock(conn, &m.member_goods_id))
                .min()
                .unwrap_or(0)
        }
    } else {
        total_ordered - total_sold
    };

    Ok(Goods {
        id: id.to_string(),
        name, company_id, company_name,
        category_id, category_name,
        is_single_sale: is_single != 0,
        single_sell_price: single_price,
        is_set: is_set_b,
        thumbnail: thumb, memo, created_at: created,
        total_ordered, total_order_cost, total_sold,
        stock,
        lots, set_members,
    })
}

// 指定グッズ（単品前提）の在庫残を軽量に算出する。
// stock = 発注計 - (直接販売 + セット経由の消費)
fn member_stock(conn: &Connection, goods_id: &str) -> i64 {
    let ordered: i64 = conn.query_row(
        "SELECT COALESCE(SUM(quantity),0) FROM order_lots WHERE goods_id=?1",
        params![goods_id], |row| row.get(0),
    ).unwrap_or(0);
    let direct: i64 = conn.query_row(
        "SELECT COALESCE(SUM(sold_quantity),0) FROM event_listings WHERE goods_id=?1",
        params![goods_id], |row| row.get(0),
    ).unwrap_or(0);
    let via_set: i64 = conn.query_row(
        "SELECT COALESCE(SUM(el.sold_quantity),0)
         FROM set_members m
         JOIN event_listings el ON el.goods_id = m.set_goods_id
         WHERE m.member_goods_id = ?1",
        params![goods_id], |row| row.get(0),
    ).unwrap_or(0);
    ordered - direct - via_set
}

#[tauri::command]
pub fn get_all_goods(state: State<DbState>) -> Result<Vec<Goods>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let ids: Vec<String> = {
        let mut stmt = conn.prepare("SELECT id FROM goods ORDER BY created_at DESC").map_err(|e| e.to_string())?;
        stmt.query_map([], |row| row.get::<_, String>(0)).map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?
    };
    ids.iter().map(|id| build_goods(&conn, id)).collect()
}

#[tauri::command]
pub fn get_goods(state: State<DbState>, id: String) -> Result<Goods, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    build_goods(&conn, &id)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn save_goods(
    state: State<DbState>,
    id: Option<String>,
    name: String,
    #[allow(non_snake_case)] companyId: Option<String>,
    #[allow(non_snake_case)] categoryId: Option<String>,
    #[allow(non_snake_case)] isSingleSale: bool,
    #[allow(non_snake_case)] singleSellPrice: i64,
    #[allow(non_snake_case)] isSet: bool,
    thumbnail: Option<String>,
    memo: Option<String>,
    lots: Vec<OrderLot>,
    #[allow(non_snake_case)] setMembers: Vec<SetMember>,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let gid = id.unwrap_or_else(|| Uuid::new_v4().to_string());
    conn.execute(
        "INSERT INTO goods (id, name, company_id, category_id, is_single_sale, single_sell_price, is_set, thumbnail, memo, created_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)
         ON CONFLICT(id) DO UPDATE SET
           name=?2, company_id=?3, category_id=?4, is_single_sale=?5, single_sell_price=?6, is_set=?7, thumbnail=?8, memo=?9",
        params![gid, name, companyId, categoryId, isSingleSale as i64, singleSellPrice, isSet as i64, thumbnail, memo, now()],
    ).map_err(|e| e.to_string())?;

    // ロット再登録
    conn.execute("DELETE FROM order_lots WHERE goods_id=?1", params![gid]).map_err(|e| e.to_string())?;
    for l in lots {
        conn.execute(
            "INSERT INTO order_lots (id, goods_id, label, unit_price, quantity, ordered_date, created_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7)",
            params![Uuid::new_v4().to_string(), gid, l.label, l.unit_price, l.quantity, l.ordered_date, now()],
        ).map_err(|e| e.to_string())?;
    }

    // セット構成再登録
    conn.execute("DELETE FROM set_members WHERE set_goods_id=?1", params![gid]).map_err(|e| e.to_string())?;
    for m in setMembers {
        conn.execute(
            "INSERT INTO set_members (id, set_goods_id, member_goods_id) VALUES (?1,?2,?3)",
            params![Uuid::new_v4().to_string(), gid, m.member_goods_id],
        ).map_err(|e| e.to_string())?;
    }
    Ok(gid)
}

#[tauri::command]
pub fn delete_goods(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM goods WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── イベント ──────────────────────────────────────
#[tauri::command]
pub fn get_events(state: State<DbState>) -> Result<Vec<EventSummary>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let events: Vec<Event> = {
        let mut stmt = conn.prepare(
            "SELECT id, name, date, memo, status, created_at FROM events ORDER BY date DESC"
        ).map_err(|e| e.to_string())?;
        stmt.query_map([], |row| Ok(Event {
            id: row.get(0)?, name: row.get(1)?, date: row.get(2)?,
            memo: row.get(3)?, status: row.get(4)?, created_at: row.get(5)?,
        })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?
    };

    let mut summaries = Vec::new();
    for ev in events {
        let rows = get_listings_inner(&conn, &ev.id)?;
        let listing_count = rows.len() as i64;
        let total_sales: i64 = rows.iter().map(|r| r.listing.sell_price * r.listing.sold_quantity).sum();
        let total_sold_qty: i64 = rows.iter().map(|r| r.listing.sold_quantity).sum();
        let estimated_profit: i64 = rows.iter()
            .map(|r| (r.listing.sell_price - r.unit_cost) * r.listing.sold_quantity).sum();
        summaries.push(EventSummary { event: ev, listing_count, total_sales, total_sold_qty, estimated_profit });
    }
    Ok(summaries)
}

#[tauri::command]
pub fn save_event(
    state: State<DbState>,
    id: Option<String>,
    name: String,
    date: String,
    memo: Option<String>,
    status: String,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let eid = id.unwrap_or_else(|| Uuid::new_v4().to_string());
    conn.execute(
        "INSERT INTO events (id, name, date, memo, status, created_at)
         VALUES (?1,?2,?3,?4,?5,?6)
         ON CONFLICT(id) DO UPDATE SET name=?2, date=?3, memo=?4, status=?5",
        params![eid, name, date, memo, status, now()],
    ).map_err(|e| e.to_string())?;
    Ok(eid)
}

#[tauri::command]
pub fn delete_event(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM events WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── イベント出品 ──────────────────────────────────
fn avg_unit_cost(conn: &Connection, goods_id: &str) -> i64 {
    let r: Result<(i64, i64), _> = conn.query_row(
        "SELECT COALESCE(SUM(unit_price*quantity),0), COALESCE(SUM(quantity),0) FROM order_lots WHERE goods_id=?1",
        params![goods_id], |row| Ok((row.get(0)?, row.get(1)?)),
    );
    match r {
        Ok((cost, qty)) if qty > 0 => cost / qty,
        _ => 0,
    }
}

fn get_listings_inner(conn: &Connection, event_id: &str) -> Result<Vec<ListingRow>, String> {
    let mut stmt = conn.prepare(
        "SELECT l.id, l.event_id, l.goods_id, l.sell_price, l.sold_quantity,
                g.name, g.thumbnail, g.is_set, g.is_single_sale
         FROM event_listings l JOIN goods g ON l.goods_id=g.id
         WHERE l.event_id=?1 ORDER BY l.created_at"
    ).map_err(|e| e.to_string())?;
    let rows: Vec<(EventListing, String, Option<String>, i64, i64)> = stmt.query_map(params![event_id], |row| {
        Ok((
            EventListing {
                id: row.get(0)?, event_id: row.get(1)?, goods_id: row.get(2)?,
                sell_price: row.get(3)?, sold_quantity: row.get(4)?,
            },
            row.get(5)?, row.get(6)?, row.get::<_, i64>(7)?, row.get::<_, i64>(8)?,
        ))
    }).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;

    Ok(rows.into_iter().map(|(listing, name, thumb, is_set, is_single)| {
        let unit_cost = avg_unit_cost(conn, &listing.goods_id);
        ListingRow {
            listing, goods_name: name, goods_thumbnail: thumb,
            is_set: is_set != 0, is_single_sale: is_single != 0, unit_cost,
        }
    }).collect())
}

#[tauri::command]
pub fn get_event_listings(
    state: State<DbState>,
    #[allow(non_snake_case)] eventId: String,
) -> Result<Vec<ListingRow>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    get_listings_inner(&conn, &eventId)
}

#[tauri::command]
pub fn add_listing(
    state: State<DbState>,
    #[allow(non_snake_case)] eventId: String,
    #[allow(non_snake_case)] goodsId: String,
    #[allow(non_snake_case)] sellPrice: i64,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let lid = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO event_listings (id, event_id, goods_id, sell_price, sold_quantity, created_at)
         VALUES (?1,?2,?3,?4,0,?5)
         ON CONFLICT(event_id, goods_id) DO UPDATE SET sell_price=?4",
        params![lid, eventId, goodsId, sellPrice, now()],
    ).map_err(|e| e.to_string())?;
    Ok(lid)
}

#[tauri::command]
pub fn update_listing(
    state: State<DbState>,
    id: String,
    #[allow(non_snake_case)] sellPrice: i64,
    #[allow(non_snake_case)] soldQuantity: i64,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE event_listings SET sell_price=?1, sold_quantity=?2 WHERE id=?3",
        params![sellPrice, soldQuantity, id],
    ).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn remove_listing(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM event_listings WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── グッズの出品履歴（どのイベントで何個売れたか）──
#[tauri::command]
pub fn get_goods_sales_history(
    state: State<DbState>,
    #[allow(non_snake_case)] goodsId: String,
) -> Result<Vec<GoodsSalesRow>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare(
        "SELECT e.name, e.date, l.sell_price, l.sold_quantity
         FROM event_listings l JOIN events e ON l.event_id = e.id
         WHERE l.goods_id = ?1
         ORDER BY e.date DESC"
    ).map_err(|e| e.to_string())?;
    stmt.query_map(params![goodsId], |row| {
        Ok(GoodsSalesRow {
            event_name: row.get(0)?,
            event_date: row.get(1)?,
            sell_price: row.get(2)?,
            sold_quantity: row.get(3)?,
        })
    }).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

// ─── レジ金 ────────────────────────────────────────
#[tauri::command]
pub fn get_cash_counts(
    state: State<DbState>,
    #[allow(non_snake_case)] eventId: String,
) -> Result<Vec<CashCount>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare(
        "SELECT phase, denomination, count FROM event_cash_counts WHERE event_id=?1"
    ).map_err(|e| e.to_string())?;
    stmt.query_map(params![eventId], |row| {
        Ok(CashCount { phase: row.get(0)?, denomination: row.get(1)?, count: row.get(2)? })
    }).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

// 指定フェーズ（開始/終了）の金種別枚数を全置換で保存する
#[tauri::command]
pub fn save_cash_counts(
    state: State<DbState>,
    #[allow(non_snake_case)] eventId: String,
    phase: String,
    counts: Vec<CashCount>,
) -> Result<(), String> {
    if phase != "opening" && phase != "closing" {
        return Err("phase が不正です".to_string());
    }
    let mut conn = state.0.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "DELETE FROM event_cash_counts WHERE event_id=?1 AND phase=?2",
        params![eventId, phase],
    ).map_err(|e| e.to_string())?;
    for c in counts.iter().filter(|c| c.count > 0) {
        tx.execute(
            "INSERT INTO event_cash_counts (event_id, phase, denomination, count) VALUES (?1,?2,?3,?4)",
            params![eventId, phase, c.denomination, c.count],
        ).map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}
