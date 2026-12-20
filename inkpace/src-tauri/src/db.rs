use rusqlite::{Connection, Result};
use std::path::Path;

pub fn initialize_db(db_path: &Path) -> Result<Connection> {
    let conn = Connection::open(db_path)?;
    conn.execute_batch("PRAGMA foreign_keys=ON;")?;
    conn.execute_batch("PRAGMA journal_mode=WAL;")?;

    conn.execute_batch("
        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        -- プロジェクト。pace設定はJSON文字列で保持する
        CREATE TABLE IF NOT EXISTS projects (
            id          TEXT PRIMARY KEY,
            type        TEXT NOT NULL,
            title       TEXT NOT NULL,
            deadline    TEXT NOT NULL,
            phase       TEXT NOT NULL,
            pace        TEXT NOT NULL,        -- JSON
            memo        TEXT,
            created_at  TEXT NOT NULL,
            sort_order  INTEGER NOT NULL DEFAULT 0
        );

        -- ページ(同人誌) / 枚(イラスト)。steps状態はJSON文字列で保持する
        CREATE TABLE IF NOT EXISTS pages (
            id          TEXT PRIMARY KEY,
            project_id  TEXT NOT NULL,
            title       TEXT NOT NULL,
            steps       TEXT NOT NULL,        -- JSON
            sort_order  INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );

        -- カレンダーの自由予定(複数日対応)
        CREATE TABLE IF NOT EXISTS calendar_events (
            id     TEXT PRIMARY KEY,
            title  TEXT NOT NULL,
            start  TEXT NOT NULL,
            end    TEXT NOT NULL
        );
    ")?;

    conn.execute_batch("
        INSERT OR IGNORE INTO settings (key, value) VALUES ('theme', 'dark');
    ")?;

    Ok(conn)
}
