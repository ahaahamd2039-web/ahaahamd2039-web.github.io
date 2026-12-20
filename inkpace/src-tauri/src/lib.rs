mod commands;
mod db;
mod models;

use commands::DbState;
use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let app_dir = app
                .path()
                .app_data_dir()
                .expect("データディレクトリの取得に失敗");
            std::fs::create_dir_all(&app_dir).expect("ディレクトリ作成に失敗");
            let db_path = app_dir.join("inkpace.db");
            let conn = db::initialize_db(&db_path).expect("DBの初期化に失敗");
            app.manage(DbState(Mutex::new(conn)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_setting,
            commands::get_projects,
            commands::save_project,
            commands::delete_project,
            commands::clear_all_projects,
            commands::get_events,
            commands::save_event,
            commands::delete_event,
        ])
        .run(tauri::generate_context!())
        .expect("アプリケーションの起動に失敗");
}
