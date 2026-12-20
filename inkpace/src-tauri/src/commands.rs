use crate::models::*;
use rusqlite::{params, Connection};
use std::sync::Mutex;
use tauri::State;

pub struct DbState(pub Mutex<Connection>);

// ─── 設定 ──────────────────────────────────────────
#[tauri::command]
pub fn get_settings(state: State<DbState>) -> Result<Vec<Setting>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT key, value FROM settings")
        .map_err(|e| e.to_string())?;
    let rows: Vec<Setting> = stmt
        .query_map([], |row| {
            Ok(Setting {
                key: row.get(0)?,
                value: row.get(1)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn save_setting(state: State<DbState>, key: String, value: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value=?2",
        params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

// ─── プロジェクト ──────────────────────────────────
// 1プロジェクトを構築(ページ込み)
fn build_project(conn: &Connection, id: &str) -> Result<Project, String> {
    let (ptype, title, deadline, phase, pace_str, memo, created): (
        String,
        String,
        String,
        String,
        String,
        Option<String>,
        String,
    ) = conn
        .query_row(
            "SELECT type, title, deadline, phase, pace, memo, created_at FROM projects WHERE id=?1",
            params![id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                    row.get(5)?,
                    row.get(6)?,
                ))
            },
        )
        .map_err(|e| e.to_string())?;

    let pace = serde_json::from_str(&pace_str).map_err(|e| e.to_string())?;

    let mut stmt = conn
        .prepare("SELECT id, title, steps FROM pages WHERE project_id=?1 ORDER BY sort_order")
        .map_err(|e| e.to_string())?;
    let pages: Vec<Page> = stmt
        .query_map(params![id], |row| {
            let steps_str: String = row.get(2)?;
            // steps文字列のパースは下で行うため、一旦タプルで受ける
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, steps_str))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?
        .into_iter()
        .map(|(pid, ptitle, steps_str)| {
            let steps = serde_json::from_str(&steps_str).unwrap_or(serde_json::json!({}));
            Page { id: pid, title: ptitle, steps }
        })
        .collect();

    Ok(Project {
        id: id.to_string(),
        project_type: ptype,
        title,
        deadline,
        phase,
        pace,
        pages,
        memo,
        created_at: created,
    })
}

#[tauri::command]
pub fn get_projects(state: State<DbState>) -> Result<Vec<Project>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let ids: Vec<String> = {
        let mut stmt = conn
            .prepare("SELECT id FROM projects ORDER BY sort_order, created_at")
            .map_err(|e| e.to_string())?;
        let collected: Vec<String> = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        collected
    };
    ids.iter().map(|id| build_project(&conn, id)).collect()
}

// プロジェクトを丸ごと保存(ページも含めて置き換え)。
// フロント側で管理している完全な状態をそのまま受け取り、upsertする。
#[tauri::command]
pub fn save_project(state: State<DbState>, project: Project) -> Result<(), String> {
    let mut conn = state.0.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let pace_str = serde_json::to_string(&project.pace).map_err(|e| e.to_string())?;

    tx.execute(
        "INSERT INTO projects (id, type, title, deadline, phase, pace, memo, created_at, sort_order)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8, COALESCE((SELECT sort_order FROM projects WHERE id=?1), (SELECT COALESCE(MAX(sort_order),0)+1 FROM projects)))
         ON CONFLICT(id) DO UPDATE SET
           type=?2, title=?3, deadline=?4, phase=?5, pace=?6, memo=?7",
        params![
            project.id,
            project.project_type,
            project.title,
            project.deadline,
            project.phase,
            pace_str,
            project.memo,
            project.created_at,
        ],
    )
    .map_err(|e| e.to_string())?;

    // ページは全削除→再挿入で同期(順序も保持)
    tx.execute("DELETE FROM pages WHERE project_id=?1", params![project.id])
        .map_err(|e| e.to_string())?;
    for (i, page) in project.pages.iter().enumerate() {
        let steps_str = serde_json::to_string(&page.steps).map_err(|e| e.to_string())?;
        tx.execute(
            "INSERT INTO pages (id, project_id, title, steps, sort_order) VALUES (?1,?2,?3,?4,?5)",
            params![page.id, project.id, page.title, steps_str, i as i64],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_project(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM projects WHERE id=?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn clear_all_projects(state: State<DbState>) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM projects", [])
        .map_err(|e| e.to_string())?;
    Ok(())
}

// ─── カレンダー予定 ────────────────────────────────
#[tauri::command]
pub fn get_events(state: State<DbState>) -> Result<Vec<CalendarEvent>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id, title, start, end FROM calendar_events ORDER BY start")
        .map_err(|e| e.to_string())?;
    let rows: Vec<CalendarEvent> = stmt
        .query_map([], |row| {
            Ok(CalendarEvent {
                id: row.get(0)?,
                title: row.get(1)?,
                start: row.get(2)?,
                end: row.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn save_event(state: State<DbState>, event: CalendarEvent) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO calendar_events (id, title, start, end) VALUES (?1,?2,?3,?4)
         ON CONFLICT(id) DO UPDATE SET title=?2, start=?3, end=?4",
        params![event.id, event.title, event.start, event.end],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_event(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM calendar_events WHERE id=?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}
