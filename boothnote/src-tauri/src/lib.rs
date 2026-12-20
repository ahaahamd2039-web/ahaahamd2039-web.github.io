mod db;
mod models;
mod commands;

use commands::DbState;
use std::path::Path;
use std::sync::Mutex;
use tauri::Manager;

/// 旧identifier(com.doujin.goods-manager)のフォルダにあるDBを、
/// 新フォルダへコピーして移行する。見つからなければ何もしない。
fn migrate_legacy_db(new_dir: &Path, new_db_path: &Path) {
    // 新フォルダの親 = %APPDATA% 等。その直下に旧identifierフォルダがある想定
    let Some(parent) = new_dir.parent() else { return };
    let legacy_dir = parent.join("com.doujin.goods-manager");
    let legacy_db = legacy_dir.join("doujin_goods.db");
    if !legacy_db.exists() {
        return; // 旧データが無ければ新規作成に任せる
    }

    // WALモードのため付随ファイル(-wal / -shm)も取りこぼさずコピーする
    for suffix in ["", "-wal", "-shm"] {
        let from = legacy_dir.join(format!("doujin_goods.db{}", suffix));
        let to = new_dir.join(format!("doujin_goods.db{}", suffix));
        if from.exists() {
            if let Err(e) = std::fs::copy(&from, &to) {
                eprintln!("旧DBの移行コピーに失敗({}): {}", suffix, e);
                // メインDB本体のコピーに失敗した場合、
                // 中途半端な状態を避けるため移行を中断する
                if suffix.is_empty() {
                    let _ = std::fs::remove_file(new_db_path);
                    return;
                }
            }
        }
    }
    eprintln!("旧フォルダからデータを移行しました: {:?}", legacy_dir);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let app_dir = app.path().app_data_dir()
                .expect("データディレクトリの取得に失敗");
            std::fs::create_dir_all(&app_dir)
                .expect("ディレクトリ作成に失敗");
            let db_path = app_dir.join("doujin_goods.db");

            // ─── 旧identifierからのデータ移行 ───
            // identifier を com.doujin.goods-manager → com.boothnote.manager に
            // 変更したため、旧フォルダに残るDBを初回起動時に引き継ぐ。
            // 新フォルダにDBが無く、旧フォルダにDBがある場合のみコピーする
            // （コピーのみ・旧データは削除しないので安全。1度移行すれば以降はスキップ）。
            if !db_path.exists() {
                migrate_legacy_db(&app_dir, &db_path);
            }

            let conn = db::initialize_db(&db_path)
                .expect("DBの初期化に失敗");
            app.manage(DbState(Mutex::new(conn)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_setting,
            commands::get_companies,
            commands::save_company,
            commands::delete_company,
            commands::get_events,
            commands::save_event,
            commands::delete_event,
            commands::get_categories,
            commands::save_category,
            commands::delete_category,
            commands::get_all_goods,
            commands::get_goods,
            commands::save_goods,
            commands::delete_goods,
            commands::get_event_listings,
            commands::add_listing,
            commands::update_listing,
            commands::remove_listing,
            commands::get_goods_sales_history,
            commands::get_cash_counts,
            commands::save_cash_counts,
        ])
        .run(tauri::generate_context!())
        .expect("アプリケーションの起動に失敗");
}
