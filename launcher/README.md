# アプリランチャー (AppLauncher)

BoothNote / DrawSeed / InkPace の 3 アプリをまとめて起動するためのランチャーです。
既存 3 アプリと同じ技術スタック（Tauri + React + Vite + TypeScript + Tailwind CSS）で作られています。

## できること

- 3 アプリをアイコン付きカードで一覧表示
- カードをクリックすると、対応するアプリの実行ファイル（`app.exe`）を起動
- 起動中・起動完了・起動失敗の状態を表示

## 起動対象のパス

各アプリのビルド済み実行ファイルを起動します。起動対象のパスは
`src/apps.ts` の `APPS` 配列で管理しています。

初期設定では、各アプリの開発用リリースビルドを指しています。

```
<リポジトリルート>\boothnote\src-tauri\target\release\app.exe
<リポジトリルート>\drawseed\src-tauri\target\release\app.exe
<リポジトリルート>\inkpace\src-tauri\target\release\app.exe
```

起動対象を変えたい場合（例: インストール済みの exe を起動したい場合）は、
`src/apps.ts` の `exePath` を書き換えてください。

## 前提: 各アプリをビルドしておくこと

ランチャーは「ビルド済みの `app.exe`」を起動します。各アプリで事前に本番ビルドが必要です。

```powershell
# 各アプリのフォルダで実行
npm run tauri:build
```

ビルドすると `src-tauri\target\release\app.exe` が生成されます。

## 開発・ビルド

```powershell
# 依存インストール
npm install

# 開発モード（ホットリロード）
npm run tauri:dev

# 本番ビルド（配布用 exe / インストーラを生成）
npm run tauri:build
```

本番ビルドの成果物:

- 実行ファイル: `src-tauri\target\release\app.exe`
- インストーラ: `src-tauri\target\release\bundle\nsis\AppLauncher_0.1.0_x64-setup.exe`

## アイコンの再生成

ランチャーのアイコンは `src-tauri/icons/app-icon.svg` が元データです。
デザインを変えたら、以下で全サイズを再生成できます。

```powershell
# SVG から 1024px PNG を作成（sharp が必要。drawseed の sharp を流用可）
# その後 tauri icon で各サイズへ展開
npx tauri icon src-tauri/icons/source-1024.png
```

カードに表示する各アプリのアイコンは `src/assets/*.png`（各アプリの 128x128.png を流用）です。

## 仕組み

- フロント（React）がクリックを受け取り、Rust 側の `launch_app` コマンドを呼びます。
- Rust 側（`src-tauri/src/lib.rs`）は、受け取ったパスの実行ファイルを
  `std::process::Command` で起動します。exe が無い場合はエラーメッセージを返します。
