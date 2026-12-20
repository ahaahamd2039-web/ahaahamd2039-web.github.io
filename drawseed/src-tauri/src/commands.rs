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

// ─── お題カテゴリ ──────────────────────────────────
#[tauri::command]
pub fn get_categories(state: State<DbState>) -> Result<Vec<PromptCategory>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare(
        "SELECT c.id, c.name, c.color, c.sort_order, c.created_at,
                (SELECT COUNT(*) FROM prompt_items i WHERE i.category_id=c.id)
         FROM prompt_categories c ORDER BY c.sort_order, c.created_at"
    ).map_err(|e| e.to_string())?;
    stmt.query_map([], |row| Ok(PromptCategory {
        id: row.get(0)?, name: row.get(1)?, color: row.get(2)?,
        sort_order: row.get(3)?, created_at: row.get(4)?, item_count: row.get(5)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_category(
    state: State<DbState>,
    id: Option<String>,
    name: String,
    color: Option<String>,
    #[allow(non_snake_case)] sortOrder: Option<i64>,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let cid = id.unwrap_or_else(|| Uuid::new_v4().to_string());
    conn.execute(
        "INSERT INTO prompt_categories (id, name, color, sort_order, created_at) VALUES (?1,?2,?3,?4,?5)
         ON CONFLICT(id) DO UPDATE SET name=?2, color=?3, sort_order=?4",
        params![cid, name, color.unwrap_or_else(|| "#7c5cff".into()), sortOrder.unwrap_or(0), now()],
    ).map_err(|e| e.to_string())?;
    Ok(cid)
}

#[tauri::command]
pub fn delete_category(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM prompt_categories WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── お題ワード ────────────────────────────────────
#[tauri::command]
pub fn get_items(
    state: State<DbState>,
    #[allow(non_snake_case)] categoryId: String,
) -> Result<Vec<PromptItem>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare(
        "SELECT id, category_id, text, created_at FROM prompt_items WHERE category_id=?1 ORDER BY created_at"
    ).map_err(|e| e.to_string())?;
    stmt.query_map(params![categoryId], |row| Ok(PromptItem {
        id: row.get(0)?, category_id: row.get(1)?, text: row.get(2)?, created_at: row.get(3)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

// 全カテゴリのワードをまとめて返す（ガチャ用）
#[tauri::command]
pub fn get_all_items(state: State<DbState>) -> Result<Vec<PromptItem>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare(
        "SELECT id, category_id, text, created_at FROM prompt_items ORDER BY created_at"
    ).map_err(|e| e.to_string())?;
    stmt.query_map([], |row| Ok(PromptItem {
        id: row.get(0)?, category_id: row.get(1)?, text: row.get(2)?, created_at: row.get(3)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_item(
    state: State<DbState>,
    id: Option<String>,
    #[allow(non_snake_case)] categoryId: String,
    text: String,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let iid = id.unwrap_or_else(|| Uuid::new_v4().to_string());
    conn.execute(
        "INSERT INTO prompt_items (id, category_id, text, created_at) VALUES (?1,?2,?3,?4)
         ON CONFLICT(id) DO UPDATE SET text=?3",
        params![iid, categoryId, text, now()],
    ).map_err(|e| e.to_string())?;
    Ok(iid)
}

// 複数ワードを一括追加（改行区切り入力用）
#[tauri::command]
pub fn add_items_bulk(
    state: State<DbState>,
    #[allow(non_snake_case)] categoryId: String,
    texts: Vec<String>,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    for t in texts {
        let trimmed = t.trim();
        if trimmed.is_empty() { continue; }
        conn.execute(
            "INSERT INTO prompt_items (id, category_id, text, created_at) VALUES (?1,?2,?3,?4)",
            params![Uuid::new_v4().to_string(), categoryId, trimmed, now()],
        ).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn delete_item(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM prompt_items WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── ガチャ履歴 ────────────────────────────────────
#[tauri::command]
pub fn get_draw_logs(state: State<DbState>) -> Result<Vec<DrawLog>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare(
        "SELECT id, prompt_text, memo, board_id, created_at FROM draw_logs ORDER BY created_at DESC"
    ).map_err(|e| e.to_string())?;
    stmt.query_map([], |row| Ok(DrawLog {
        id: row.get(0)?, prompt_text: row.get(1)?, memo: row.get(2)?,
        board_id: row.get(3)?, created_at: row.get(4)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_draw_log(
    state: State<DbState>,
    #[allow(non_snake_case)] promptText: String,
    memo: Option<String>,
    #[allow(non_snake_case)] boardId: Option<String>,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let lid = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO draw_logs (id, prompt_text, memo, board_id, created_at) VALUES (?1,?2,?3,?4,?5)",
        params![lid, promptText, memo, boardId, now()],
    ).map_err(|e| e.to_string())?;
    Ok(lid)
}

#[tauri::command]
pub fn delete_draw_log(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM draw_logs WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── ボード ────────────────────────────────────────
#[tauri::command]
pub fn get_boards(state: State<DbState>) -> Result<Vec<Board>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare(
        "SELECT b.id, b.title, b.prompt_text, b.memo, b.created_at,
                (SELECT COUNT(*) FROM board_images i WHERE i.board_id=b.id),
                (SELECT i.data FROM board_images i WHERE i.board_id=b.id ORDER BY i.sort_order, i.created_at LIMIT 1)
         FROM boards b ORDER BY b.created_at DESC"
    ).map_err(|e| e.to_string())?;
    stmt.query_map([], |row| Ok(Board {
        id: row.get(0)?, title: row.get(1)?, prompt_text: row.get(2)?,
        memo: row.get(3)?, created_at: row.get(4)?,
        image_count: row.get(5)?, cover: row.get(6)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_board(state: State<DbState>, id: String) -> Result<Board, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.query_row(
        "SELECT b.id, b.title, b.prompt_text, b.memo, b.created_at,
                (SELECT COUNT(*) FROM board_images i WHERE i.board_id=b.id),
                (SELECT i.data FROM board_images i WHERE i.board_id=b.id ORDER BY i.sort_order, i.created_at LIMIT 1)
         FROM boards b WHERE b.id=?1",
        params![id],
        |row| Ok(Board {
            id: row.get(0)?, title: row.get(1)?, prompt_text: row.get(2)?,
            memo: row.get(3)?, created_at: row.get(4)?,
            image_count: row.get(5)?, cover: row.get(6)?,
        }),
    ).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_board(
    state: State<DbState>,
    id: Option<String>,
    title: String,
    #[allow(non_snake_case)] promptText: Option<String>,
    memo: Option<String>,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let bid = id.unwrap_or_else(|| Uuid::new_v4().to_string());
    conn.execute(
        "INSERT INTO boards (id, title, prompt_text, memo, created_at) VALUES (?1,?2,?3,?4,?5)
         ON CONFLICT(id) DO UPDATE SET title=?2, prompt_text=?3, memo=?4",
        params![bid, title, promptText, memo, now()],
    ).map_err(|e| e.to_string())?;
    Ok(bid)
}

#[tauri::command]
pub fn delete_board(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM boards WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── ボード画像 ────────────────────────────────────
#[tauri::command]
pub fn get_board_images(
    state: State<DbState>,
    #[allow(non_snake_case)] boardId: String,
) -> Result<Vec<BoardImage>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare(
        "SELECT id, board_id, data, note, source_url, palette, pos_x, pos_y, width, sort_order, z_index, created_at
         FROM board_images WHERE board_id=?1 ORDER BY z_index, sort_order, created_at"
    ).map_err(|e| e.to_string())?;
    stmt.query_map(params![boardId], |row| Ok(BoardImage {
        id: row.get(0)?, board_id: row.get(1)?, data: row.get(2)?, note: row.get(3)?,
        source_url: row.get(4)?, palette: row.get(5)?,
        pos_x: row.get(6)?, pos_y: row.get(7)?, width: row.get(8)?,
        sort_order: row.get(9)?, z_index: row.get(10)?, created_at: row.get(11)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn add_board_image(
    state: State<DbState>,
    id: Option<String>,
    #[allow(non_snake_case)] boardId: String,
    data: String,
    note: Option<String>,
    #[allow(non_snake_case)] sourceUrl: Option<String>,
    palette: Option<String>,
    #[allow(non_snake_case)] posX: f64,
    #[allow(non_snake_case)] posY: f64,
    width: f64,
) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    // 既存の最大 sort_order + 1 を採番
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order),-1)+1 FROM board_images WHERE board_id=?1",
        params![boardId], |r| r.get(0),
    ).unwrap_or(0);
    // 新規画像は最前面（最大 z_index + 1）
    let next_z: i64 = conn.query_row(
        "SELECT COALESCE(MAX(z_index),-1)+1 FROM board_images WHERE board_id=?1",
        params![boardId], |r| r.get(0),
    ).unwrap_or(0);
    // id 指定があればそれを使う（undo による復元で元idを維持するため）
    let iid = id.unwrap_or_else(|| Uuid::new_v4().to_string());
    conn.execute(
        "INSERT INTO board_images (id, board_id, data, note, source_url, palette, pos_x, pos_y, width, sort_order, z_index, created_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
        params![iid, boardId, data, note, sourceUrl, palette, posX, posY, width, next_order, next_z, now()],
    ).map_err(|e| e.to_string())?;
    Ok(iid)
}

// 指定画像を最前面に（触った画像を前面へ）
#[tauri::command]
pub fn bring_board_image_to_front(
    state: State<DbState>,
    id: String,
    #[allow(non_snake_case)] boardId: String,
) -> Result<i64, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let next_z: i64 = conn.query_row(
        "SELECT COALESCE(MAX(z_index),-1)+1 FROM board_images WHERE board_id=?1",
        params![boardId], |r| r.get(0),
    ).unwrap_or(0);
    conn.execute(
        "UPDATE board_images SET z_index=?1 WHERE id=?2",
        params![next_z, id],
    ).map_err(|e| e.to_string())?;
    Ok(next_z)
}

// 画像のメモ・参照URLを更新
#[tauri::command]
pub fn update_board_image(
    state: State<DbState>,
    id: String,
    note: Option<String>,
    #[allow(non_snake_case)] sourceUrl: Option<String>,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE board_images SET note=?1, source_url=?2 WHERE id=?3",
        params![note, sourceUrl, id],
    ).map_err(|e| e.to_string())?;
    Ok(())
}

// 画像の位置・サイズを更新（ドラッグ後の保存）
#[tauri::command]
pub fn move_board_image(
    state: State<DbState>,
    id: String,
    #[allow(non_snake_case)] posX: f64,
    #[allow(non_snake_case)] posY: f64,
    width: f64,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE board_images SET pos_x=?1, pos_y=?2, width=?3 WHERE id=?4",
        params![posX, posY, width, id],
    ).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_board_image(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM board_images WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ─── 画像URLのダウンロード ─────────────────────────
// ブラウザからのD&Dで渡された画像URLを、Rust側で取得して data URL に変換する。
// （フロントの fetch は他サイトでCORSに阻まれるため、Rust経由で取得する）
#[tauri::command]
pub fn fetch_image_as_data_url(url: String) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine};

    // http/https のみ許可
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("対応していないURL形式です".into());
    }

    let client = reqwest::blocking::Client::builder()
        .user_agent("Mozilla/5.0 (DrawSeed)")
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client.get(&url).send().map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("取得に失敗しました（HTTP {}）", resp.status().as_u16()));
    }

    // Content-Type から MIME を決定（無ければ拡張子で推定、最後は image/png）
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.split(';').next().unwrap_or(s).trim().to_string());

    let mime = match content_type {
        Some(ct) if ct.starts_with("image/") => ct,
        _ => guess_mime_from_url(&url),
    };

    let bytes = resp.bytes().map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Err("画像データが空でした".into());
    }
    // 画像以外（HTMLページ等）を弾くための軽い検査
    if !mime.starts_with("image/") {
        return Err("画像ではありませんでした".into());
    }

    let b64 = STANDARD.encode(&bytes);
    Ok(format!("data:{};base64,{}", mime, b64))
}

fn guess_mime_from_url(url: &str) -> String {
    let lower = url.split('?').next().unwrap_or(url).to_lowercase();
    if lower.ends_with(".png") { "image/png".into() }
    else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") { "image/jpeg".into() }
    else if lower.ends_with(".gif") { "image/gif".into() }
    else if lower.ends_with(".webp") { "image/webp".into() }
    else if lower.ends_with(".svg") { "image/svg+xml".into() }
    else { "image/png".into() }
}
