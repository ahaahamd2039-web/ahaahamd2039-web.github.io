use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Setting {
    pub key: String,
    pub value: String,
}

// ─── お題カテゴリ ───────────────────────────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PromptCategory {
    pub id: String,
    pub name: String,
    pub color: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    // 集計値
    pub item_count: i64,
}

// ─── お題ワード ─────────────────────────────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PromptItem {
    pub id: String,
    pub category_id: String,
    pub text: String,
    pub created_at: String,
}

// ─── ガチャ履歴（お題の記録） ───────────────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct DrawLog {
    pub id: String,
    pub prompt_text: String,   // 生成されたお題（カテゴリ合成済みの文字列）
    pub memo: Option<String>,
    pub board_id: Option<String>, // 連携して作ったボード
    pub created_at: String,
}

// ─── 参考資料ボード ─────────────────────────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Board {
    pub id: String,
    pub title: String,
    pub prompt_text: Option<String>, // お題から作られた場合の元お題
    pub memo: Option<String>,
    pub created_at: String,
    // 集計値
    pub image_count: i64,
    pub cover: Option<String>, // 代表画像（最初の1枚のdata URL）
}

// ─── ボード上の画像 ─────────────────────────────
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct BoardImage {
    pub id: String,
    pub board_id: String,
    pub data: String,          // data URL（画像本体）
    pub note: Option<String>,  // 画像メモ
    pub source_url: Option<String>, // 参照元URL
    pub palette: Option<String>,    // 抽出した配色（カンマ区切りのhex）
    pub pos_x: f64,
    pub pos_y: f64,
    pub width: f64,
    pub sort_order: i64,
    pub z_index: i64,          // 重なり順（大きいほど前面）
    pub created_at: String,
}
