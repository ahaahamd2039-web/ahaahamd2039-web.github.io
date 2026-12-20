use std::path::Path;
use std::process::Command;

// %LOCALAPPDATA% の実パスを返す。
// フロント側で各アプリのデフォルト exe パスを組み立てるのに使う
// （ユーザー名をハードコードせず、実行環境から解決するため）。
#[tauri::command]
fn local_app_data_dir() -> Result<String, String> {
    std::env::var("LOCALAPPDATA")
        .map_err(|_| "環境変数 LOCALAPPDATA を取得できませんでした".to_string())
}

// 指定パスの実行ファイルを起動する。
// 起動対象の exe が存在するディレクトリを作業ディレクトリにして spawn する。
#[tauri::command]
fn launch_app(exe_path: String) -> Result<(), String> {
    let path = Path::new(&exe_path);

    if !path.exists() {
        return Err(format!(
            "実行ファイルが見つかりません: {}\nアプリをビルドしているか確認してください。",
            exe_path
        ));
    }

    let mut cmd = Command::new(path);
    // exe と同じディレクトリを作業ディレクトリに設定
    if let Some(dir) = path.parent() {
        cmd.current_dir(dir);
    }

    cmd.spawn()
        .map(|_| ())
        .map_err(|e| format!("起動に失敗しました: {}", e))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![launch_app, local_app_data_dir])
        .run(tauri::generate_context!())
        .expect("アプリケーションの起動に失敗");
}
