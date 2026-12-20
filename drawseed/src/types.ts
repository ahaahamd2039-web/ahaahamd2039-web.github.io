export interface Setting {
  key: string;
  value: string;
}

// ─── お題カテゴリ ─────────────────────────────────
export interface PromptCategory {
  id: string;
  name: string;
  color?: string;
  sort_order: number;
  created_at: string;
  item_count: number;
}

// ─── お題ワード ───────────────────────────────────
export interface PromptItem {
  id: string;
  category_id: string;
  text: string;
  created_at: string;
}

// ─── ガチャ履歴 ───────────────────────────────────
export interface DrawLog {
  id: string;
  prompt_text: string;
  memo?: string;
  board_id?: string;
  created_at: string;
}

// ─── 参考資料ボード ───────────────────────────────
export interface Board {
  id: string;
  title: string;
  prompt_text?: string;
  memo?: string;
  created_at: string;
  image_count: number;
  cover?: string;
}

// ─── ボード上の画像 ───────────────────────────────
export interface BoardImage {
  id: string;
  board_id: string;
  data: string;
  note?: string;
  source_url?: string;
  palette?: string;
  pos_x: number;
  pos_y: number;
  width: number;
  sort_order: number;
  z_index: number;
  created_at: string;
}

// ─── サイトショートカット（ヘッダーのジャンプボタン） ───
export interface ShortcutSite {
  title: string;
  url: string;
}
