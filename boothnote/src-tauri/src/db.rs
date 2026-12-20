use rusqlite::{Connection, Result};
use std::path::Path;

// 指定テーブルに列が無ければ追加する（既存DBのマイグレーション用）
fn add_column_if_missing(conn: &Connection, table: &str, column: &str, col_type: &str) -> Result<()> {
    let exists = conn
        .prepare(&format!("PRAGMA table_info({})", table))?
        .query_map([], |row| row.get::<_, String>(1))?
        .filter_map(|r| r.ok())
        .any(|name| name == column);
    if !exists {
        conn.execute_batch(&format!("ALTER TABLE {} ADD COLUMN {} {};", table, column, col_type))?;
    }
    Ok(())
}

pub fn initialize_db(db_path: &Path) -> Result<Connection> {
    let conn = Connection::open(db_path)?;
    conn.execute_batch("PRAGMA foreign_keys=ON;")?;
    conn.execute_batch("PRAGMA journal_mode=WAL;")?;

    conn.execute_batch("
        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS print_companies (
            id         TEXT PRIMARY KEY,
            name       TEXT NOT NULL,
            reading    TEXT,
            url        TEXT,
            memo       TEXT,
            color      TEXT DEFAULT '#1e3a5f',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS price_links (
            id         TEXT PRIMARY KEY,
            company_id TEXT NOT NULL,
            label      TEXT NOT NULL,
            reading    TEXT,
            url        TEXT NOT NULL,
            FOREIGN KEY (company_id) REFERENCES print_companies(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS goods_categories (
            id         TEXT PRIMARY KEY,
            name       TEXT NOT NULL,
            reading    TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS events (
            id         TEXT PRIMARY KEY,
            name       TEXT NOT NULL,
            date       TEXT NOT NULL,
            memo       TEXT,
            status     TEXT NOT NULL DEFAULT 'preparing',
            created_at TEXT NOT NULL
        );

        -- グッズマスター（イベントに依存しない）
        CREATE TABLE IF NOT EXISTS goods (
            id                TEXT PRIMARY KEY,
            name              TEXT NOT NULL,
            company_id        TEXT,
            category_id       TEXT,
            is_single_sale    INTEGER NOT NULL DEFAULT 1,
            single_sell_price INTEGER NOT NULL DEFAULT 0,
            is_set            INTEGER NOT NULL DEFAULT 0,
            thumbnail         TEXT,
            memo              TEXT,
            created_at        TEXT NOT NULL,
            FOREIGN KEY (company_id)  REFERENCES print_companies(id) ON DELETE SET NULL,
            FOREIGN KEY (category_id) REFERENCES goods_categories(id) ON DELETE SET NULL
        );

        -- 発注ロット（1グッズに複数＝追加発注）
        CREATE TABLE IF NOT EXISTS order_lots (
            id           TEXT PRIMARY KEY,
            goods_id     TEXT NOT NULL,
            label        TEXT,
            unit_price   INTEGER NOT NULL DEFAULT 0,
            quantity     INTEGER NOT NULL DEFAULT 0,
            ordered_date TEXT,
            created_at   TEXT NOT NULL,
            FOREIGN KEY (goods_id) REFERENCES goods(id) ON DELETE CASCADE
        );

        -- イベント出品（どのイベントで何個売ったか）
        CREATE TABLE IF NOT EXISTS event_listings (
            id            TEXT PRIMARY KEY,
            event_id      TEXT NOT NULL,
            goods_id      TEXT NOT NULL,
            sell_price    INTEGER NOT NULL DEFAULT 0,
            sold_quantity INTEGER NOT NULL DEFAULT 0,
            created_at    TEXT NOT NULL,
            FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
            FOREIGN KEY (goods_id) REFERENCES goods(id) ON DELETE CASCADE,
            UNIQUE(event_id, goods_id)
        );

        -- レジ金（開始釣り銭 / 終了時の金種別枚数）
        CREATE TABLE IF NOT EXISTS event_cash_counts (
            event_id     TEXT NOT NULL,
            phase        TEXT NOT NULL,
            denomination INTEGER NOT NULL,
            count        INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (event_id, phase, denomination),
            FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
        );

        -- セット構成
        CREATE TABLE IF NOT EXISTS set_members (
            id              TEXT PRIMARY KEY,
            set_goods_id    TEXT NOT NULL,
            member_goods_id TEXT NOT NULL,
            FOREIGN KEY (set_goods_id)    REFERENCES goods(id) ON DELETE CASCADE,
            FOREIGN KEY (member_goods_id) REFERENCES goods(id) ON DELETE CASCADE
        );
    ")?;

    // マイグレーション：既存DBに reading 列がなければ追加
    add_column_if_missing(&conn, "goods_categories", "reading", "TEXT")?;
    add_column_if_missing(&conn, "print_companies", "reading", "TEXT")?;
    add_column_if_missing(&conn, "price_links", "reading", "TEXT")?;

    conn.execute_batch("
        INSERT OR IGNORE INTO settings (key, value) VALUES ('circle_name',         '');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('author_name',          '');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('contact',              '');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('profit_alert_rate',    '40');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('stock_alert_pct',      '20');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('theme',                'dark');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('pdf_include_thumbnail', 'true');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('pdf_include_stock',     'true');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('pdf_include_detail',    'true');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('pdf_include_circle',    'true');
    ")?;

    Ok(conn)
}
