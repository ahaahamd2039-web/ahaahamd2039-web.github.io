# DrawSeed 引き継ぎ資料

最終更新: 2026-11-08

このドキュメントは、新しいチャットセッションで DrawSeed の開発を再開するための引き継ぎ資料です。
まず最初に `README.md` と本ファイルを読んでください。

---

## 1. プロジェクト概要

**DrawSeed** は、趣味・同人のイラストレーター向け制作支援デスクトップアプリ。
「お題ガチャ」で描くテーマを決め、「資料ボード」に参考画像を集める、という制作の入口を支援する。

- 場所: `c:\Users\ahaah\dev\kiro\drawseed`
- 姉妹アプリ `boothnote`（同じワークスペース内）と同一の技術スタック・設計パターンで作成している。
  迷ったら `boothnote` の実装を参照すると方針が揃う。

### 技術スタック
- フロント: React 19 + TypeScript + Vite + Tailwind CSS 3 + react-router-dom + lucide-react
- バックエンド: Rust + Tauri 2 + rusqlite (SQLite)
- 画像URL取得用に `reqwest`（rustls-tls, blocking）を追加済み
- ライセンス方針: 無償OSSのみ使用（有償・条件付きは導入前にユーザー確認）

### コマンド（cwd = drawseed）
- `npm run dev` … Viteのみ（ブラウザ確認用、Tauri機能=DB/URL取得は動かない）
- `npm run tauri:dev` … デスクトップアプリとして起動（Rustビルドあり、初回は長い）
- `npm run build` … `tsc -b && vite build`（フロントの型チェック＋ビルド）
- `npm run lint` … oxlint
- `npm run gen:icons` … SVGからアイコン一式を再生成
- Rustの検証: `src-tauri` で `cargo check`
  （PowerShellだとコンパイラのstderrでExitCode=1に見えるが、`--message-format=short 2>$null; Write-Output "EXIT=$LASTEXITCODE"` で確認するとEXIT=0ならOK）

### 応答・ドキュメントの言語
- ユーザーとのやり取り・ドキュメントは日本語。コードコメントも日本語。
- AWSサービス名・技術スタック名・フレームワーク名などは英語のまま。

---

## 2. ✅ 完了済み: リサイズUIの詳細パネル移設

「画像リサイズUIを右の詳細パネル（ImageInfoPanel）へ移設し、スライダー＋数値入力の両方で
調整できるようにする」作業は **2026-11-08 に完了**。`npm run build` / `npm run lint` ともに EXIT=0。

### 完了内容
- `onImageMouseDown` から削除済み `resizingRef` を参照していた行を除去（ビルドエラー解消）。
- `ImageInfoPanel` にサイズ調整UIを追加:
  - props 追加: `minW` `maxW` `onPreview(width)` `onCommit(beforeW)`。
  - スライダー(`type=range`)と数値入力(`type=number`)を併設。
  - 操作中は `onChange` で `onPreview` のみ（ローカルstate更新だけ。DB保存・履歴なし）。
  - 確定は スライダーの `onPointerUp` / 数値入力の `onBlur`・Enter で `onCommit(beforeW)`。
  - `beforeW` はパネル側 `beforeWRef` に操作開始時(`onPointerDown`/`onFocus`)の幅を保持して渡す。
- **ユーザーへの依頼: tauri:dev を再起動し、詳細パネルのサイズ調整（スライダー／数値入力の
  両方）が荒ぶらず動くか確認してほしい。**

<details><summary>（参考）当時の未完メモ</summary>

直前の作業は「画像リサイズUIを画像の上のスライダーから、右の詳細パネル（ImageInfoPanel）へ移設し、スライダー＋数値入力の両方で調整できるようにする」こと。これが**途中で中断している**。

### 現状の不整合（必ず直す）
`src/pages/BoardDetailPage.tsx` の `onImageMouseDown`（約344行目付近）に、
削除済みの `resizingRef` を参照する行が残っている:

```tsx
const onImageMouseDown = (e: React.MouseEvent, img: BoardImage) => {
  // スライダー操作中は移動を開始しない
  if (resizingRef.current) return;   // ← resizingRef はもう存在しない。この2行を削除する
  e.preventDefault();
  ...
```

`resizingRef` / `resizeStart` / 旧 `onResizeStart` `onResizeChange` `onResizeCommit` は既に削除済みで、
代わりに次の2関数を新設済み（親コンポーネント内）:
- `previewWidth(id, width)` … 操作中：ローカルstateのみ更新（DB保存・履歴なし）
- `commitWidth(id, beforeW)` … 確定：DB保存し、変化があれば undo 履歴に積む
- 定数 `MIN_W = 100`, `MAX_W = 2000` も定義済み

また、画像div内のリサイズスライダーのJSXは削除済み（削除ボタンだけ残っている状態）。

### 次にやること（この順で）
1. `onImageMouseDown` から `if (resizingRef.current) return;` とその上のコメント行を削除。
2. `ImageInfoPanel` コンポーネントに、サイズ調整UI（スライダー＋数値入力）を追加する。
   - props を追加して親から次を渡す:
     - 現在の幅（`image.width`）は既に `image` 経由で取得できる
     - `onPreview: (width: number) => void` → 中で `previewWidth(image.id, width)` を呼ぶ
     - `onCommit: (beforeW: number) => void` → 中で `commitWidth(image.id, beforeW)` を呼ぶ
   - UIの作り（荒ぶり対策の肝）:
     - スライダー（`type=range`, min=MIN_W, max=MAX_W）と、数値入力（`type=number`）を併設。
     - 操作中は `onChange`/`onInput` で **`onPreview` のみ**（＝ローカルstate更新だけ。DB保存や履歴記録をしない）。
     - 確定は `onPointerUp` と `onBlur` で **`onCommit(beforeW)`**。`beforeW` は操作開始時の幅を
       パネル側の `useRef` で保持してから渡す（スライダー `onPointerDown` と input `onFocus` で記録）。
     - 数値入力はEnterキー（`onKeyDown` の `Enter`）でも確定する。
   - 詳細パネルは独立した `<aside>` なので、ここでstateを更新しても画像div自体は再描画されにくく、
     以前の「バーを動かすと画像が荒ぶる」問題が起きない想定。
3. `npm run build` と `npm run lint` でエラーがないことを確認。
4. ユーザーに「tauri:dev を再起動して、詳細パネルのサイズ調整を試してほしい」と伝える。

### 「荒ぶり」問題の背景（再発防止のため）
- 元々スライダーが**画像divの内側**にあり、値変更のたびに画像divごと再レンダー＆レイアウトが走って
  ドラッグ処理と干渉していたのが主因と推定。詳細パネル（別の<aside>）へ移すことで切り離す狙い。
- 操作中にDB保存や履歴push を毎回やると重く・不安定になるので、**確定時に1回だけ**行うこと。

</details>

---

## 3. 実装済みの機能（動作確認はユーザー側で進行中）

### お題ガチャ (`src/pages/GachaPage.tsx`)
- カテゴリを選んで合成お題を生成（ガチャ演出あり）。
- 「ログに保存」「このお題で資料ボードを作る」で他機能へ連携。

### 資料ボード一覧 (`src/pages/BoardsPage.tsx`)
- ボードの新規作成・削除・詳細へ遷移。カバー画像とサムネ枚数表示。

### 資料ボード詳細 (`src/pages/BoardDetailPage.tsx`) ← 現在編集中のファイル
実装済み:
- 画像の追加: ファイル選択 / OSファイルD&D / クリップボード貼り付け(Ctrl+V) / ブラウザからのD&D(URL) / URL貼り付け
  - ブラウザD&DやURLは Rust の `fetch_image_as_data_url` で取得（CORS回避）。
  - 取り込み時に `shrinkDataUrl`（長辺1600pxへ縮小）＋ `extractPalette`（配色抽出）。
- 画像の自由配置（ドラッグ移動）、触った画像を最前面化（z_index、undo対象外）。
- Undo/Redo（Ctrl+Z / Ctrl+Y、ヘッダーボタンも）。対象は「追加・削除・移動・リサイズ」。
- Delキーで選択画像削除。
- サイズ揃えボタン（選択画像の幅に統一）、グリッド整列ボタン。
- サイトショートカット（ヘッダー）: +ボタンでタイトル＋URLを登録しジャンプボタン追加、鉛筆で編集/削除。
  設定は `settings.shortcut_sites`（JSON文字列）にDB保存。初期値に Pinterest。
- 右の詳細パネル `ImageInfoPanel`: 配色パレット（クリックでhexコピー）、サイズ調整（スライダー＋
  数値入力）、メモ、参照元URL。サイズ調整は確定時のみDB保存＆undo履歴に積む（セクション2参照）。

### 制作ログ (`src/pages/LogsPage.tsx`)
- 引いたお題を日付ごとに表示。お題から作ったボードへジャンプ。削除可能。

### 設定 (`src/pages/SettingsPage.tsx`)
- お題カテゴリの追加/改名/色変更/削除、お題ワードの一括追加/編集/削除。

### テーマ・共通
- ダーク/ライト切替（Sidebar下）。アクセントカラーは紫 `#7c5cff`。
- 状態管理は `src/store/AppContext.tsx`（settings, categories, boards, logs, shortcutSites）。

---

## 4. バックエンド構成 (`src-tauri/src`)

- `db.rs`:
  - テーブル: `settings`, `prompt_categories`, `prompt_items`, `boards`, `draw_logs`, `board_images`
  - `board_images` に `z_index`（重なり順）あり。`add_column_if_missing` でマイグレーション対応。
  - `seed_default_prompts`: デフォルトお題を投入。**「同名カテゴリが未登録のものだけ投入」**する方式
    （既存DBには不足カテゴリを補充、ユーザーが消したものは復活させない）。
  - デフォルトお題は7カテゴリ×約20語（モチーフ/シチュエーション/構図・アングル/ライティング/
    配色テーマ/雰囲気・テーマ/季節・時間）。
  - `settings.shortcut_sites` の初期値に Pinterest を投入。
- `models.rs`: 各構造体。`BoardImage` に `z_index: i64` あり。
- `commands.rs`: Tauriコマンド群。主なもの:
  - 設定: `get_settings` / `save_setting`
  - カテゴリ: `get_categories` / `save_category` / `delete_category`
  - お題: `get_items` / `get_all_items` / `save_item` / `add_items_bulk` / `delete_item`
  - ログ: `get_draw_logs` / `save_draw_log` / `delete_draw_log`
  - ボード: `get_boards` / `get_board` / `save_board` / `delete_board`
  - ボード画像: `get_board_images` / `add_board_image`(id任意・undo復元用) /
    `bring_board_image_to_front` / `update_board_image` / `move_board_image` / `delete_board_image`
  - 画像取得: `fetch_image_as_data_url`（http/httpsのみ、画像MIME検査あり）
- `lib.rs`: 上記コマンドを `invoke_handler` に登録。DBは `drawseed.db`（アプリデータフォルダ）。

### フロントAPIラッパー
- `src/api.ts`: 上記コマンドの呼び出し関数。`addBoardImage` は `id?` を受けられる（undo復元用）。
- `src/types.ts`: 型定義。`BoardImage.z_index`, `ShortcutSite` あり。
- `src/utils/image.ts`: `fileToDataUrl` / `shrinkDataUrl`(既定長辺1600) / `extractPalette`。

---

## 5. Tauri 設定の重要ポイント

- `src-tauri/tauri.conf.json` のウィンドウ設定に **`"dragDropEnabled": false`** を入れている。
  これが無いと Tauri v2 が OS ネイティブのドロップを横取りし、ブラウザ画像のHTML5 D&Dが
  Webviewに届かない。**この設定は消さないこと。** 変更は tauri:dev の再起動で反映。
- アイコンは `src-tauri/icons/`。元デザインは `app-icon.svg`（紫背景＋新芽＝種から育つ）。
  `npm run gen:icons` で再生成（`scripts/gen-source-png.mjs` が1024px PNGを作り `tauri icon` が展開）。

---

## 6. ユーザーから出ている要望・未対応/確認中のもの

- （今まさに対応中）リサイズUIを詳細パネルへ、スライダー＋数値入力。← セクション2
- D&Dできない件: `dragDropEnabled: false` を入れて修正したが、ユーザーは **tauri:dev 再起動後の
  再確認がまだ**。もし特定サイトの画像が取り込めない場合、そのサイトを聞いて追加対応する想定
  （Edgeが画像URLを渡さない形式など）。
- 「画像をもっと大きく」: MAX_W を 2000 まで拡大、デフォルト幅320、縮小上限1600に対応済み。

### 既知の lint 警告（エラーではない・許容）
- `react(set-state-in-effect)` や `exhaustive-deps`, `only-export-components` の警告が数件出るが、
  boothnote と同じ設計パターン由来で機能に影響なし。エラー（Exit!=0）が出たら対応する。

---

## 7. 作業の進め方メモ
- 変更後は必ず `npm run build`（フロント）／必要なら `cargo check`（Rust）で検証してから報告。
- まず動く状態に戻す（セクション2の未完了を完了させる）ことを最優先に。
- 大きめのUI変更は boothnote の同種コンポーネントの作法に合わせると一貫性が出る。
