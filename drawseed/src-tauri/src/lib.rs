mod db;
mod models;
mod commands;

use commands::DbState;
use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let app_dir = app.path().app_data_dir()
                .expect("データディレクトリの取得に失敗");
            std::fs::create_dir_all(&app_dir)
                .expect("ディレクトリ作成に失敗");
            let db_path = app_dir.join("drawseed.db");

            let conn = db::initialize_db(&db_path)
                .expect("DBの初期化に失敗");
            app.manage(DbState(Mutex::new(conn)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_setting,
            commands::get_categories,
            commands::save_category,
            commands::delete_category,
            commands::get_items,
            commands::get_all_items,
            commands::save_item,
            commands::add_items_bulk,
            commands::delete_item,
            commands::get_draw_logs,
            commands::save_draw_log,
            commands::delete_draw_log,
            commands::get_boards,
            commands::get_board,
            commands::save_board,
            commands::delete_board,
            commands::get_board_images,
            commands::add_board_image,
            commands::bring_board_image_to_front,
            commands::update_board_image,
            commands::move_board_image,
            commands::delete_board_image,
            commands::fetch_image_as_data_url,
        ])
        .run(tauri::generate_context!())
        .expect("アプリケーションの起動に失敗");
}
