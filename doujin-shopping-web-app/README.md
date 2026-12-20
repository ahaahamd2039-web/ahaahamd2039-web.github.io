# 即売会ノート

同人誌即売会の買い物計画と購入結果を、利用者の端末内だけで管理するPWAです。

## 開発コマンド

```bash
npm install
npm run dev
```

| コマンド | 用途 |
|---|---|
| `npm run dev` | 開発サーバーを起動する |
| `npm run typecheck` | TypeScriptの型を検査する |
| `npm test` | Vitestの単体・統合テストを1回実行する |
| `npm run test:watch` | Vitestを監視モードで実行する |
| `npm run test:e2e` | PlaywrightのE2Eテストを実行する |
| `npm run build` | 型検査後に本番用資産を生成する |
| `npm run preview` | 本番ビルドをローカルで確認する |
| `npm run lint` | Oxlintでソースコードを検査する |

Playwrightのブラウザーを初めて使う場合は、事前に `npx playwright install chromium` を実行してください。E2Eテストは本番ビルドをスマートフォン相当のChromiumで開き、Service Workerを有効にして実行します。通信状態の切り替え方法は [e2e/README.md](./e2e/README.md) を参照してください。

## テスト用の依存差し替え

Application Controllerは `createApplicationDependencies` を通して、リポジトリ、時計、UUID生成器を受け取ります。テストでは `src/test/dependencies.ts` の `createTestDependencies` を使うと、差し替えリポジトリ、固定時刻、順序が決まったUUIDをまとめて注入できます。

## ソースコードの境界

- `src/ui`: Reactコンポーネント、画面、画面固有の状態
- `src/application`: UI操作をユースケースへ変換するApplication Controller
- `src/domain`: ドメイン型、検証、並べ替え、集計などの副作用がない処理
- `src/repository`: IndexedDBへの保存・復元とトランザクション
- `src/test`: テスト共通設定
- `e2e`: PlaywrightのE2Eテスト

依存方向は `ui → application → domain` とし、`application → repository → domain` も許可します。`domain` は他の層へ依存しません。

## 表示テーマ（ダークモード）

- 共通ヘッダーの「表示テーマ」で「端末設定（既定）」「ライト」「ダーク」を選べます。
- 選択は localStorage のキー `doujin-shopping-theme` に保存され、再読み込み後も維持されます。localStorage が使えない環境では、保存せず端末設定に従って動作します。IndexedDB のデータには影響しません。
- 配色は `src/index.css` のCSS変数（カラートークン）で定義しています。`prefers-color-scheme: dark` と `<html data-theme>` の両方に対応しており、新しい色を追加する場合はライト/ダーク両方の値を定義してください（本文はWCAG AAの4.5:1以上を維持します）。
- 初回描画のちらつきを防ぐため、`index.html` で外部ファイル `public/theme-init.js` を読み込み、描画前に `data-theme` を設定します（インラインスクリプトは使わないためCSPに影響しません）。`main.tsx` でも描画前に同じ反映を行います。
- ダーク時のブラウザ UI 色は、`media="(prefers-color-scheme: dark)"` 付きの `theme-color` meta で指定しています。アプリ内で端末設定と異なるテーマを選んだ場合、この色は端末設定に従います。manifest の `theme_color` は変更していません。

## サークル画像とサムネイル
- サークルには2種類の画像を登録できます。「拡大表示用の画像」（`imageId`）と、一覧用の「サムネイル画像」（`thumbnailImageId`）です。どちらもJPEG、PNG、WebPに対応し、保存前に実際にデコードして確認します。デコードに失敗した場合は何も保存せず、既存のデータを維持します。
- 買い物リストと買い物モードでは、サークル名の隣にサムネイルを約48×48 CSSピクセルで表示します。拡大画像があるサークルでは、サムネイルとサークル名の領域がボタン（アクセシブル名は「（サークル名）の画像を拡大」）になり、タップ、Enter、Spaceでダイアログを開けます。閉じるボタン、Escape、背景のタップで閉じます。拡大画像が未登録のサークルはボタンになりません。
- 拡大画像はダイアログを開いたときに初めて読み込みます。一覧の取得ではサムネイルだけを読み込みます。画像BlobのObject URLは `ObjectUrlRegistry` で生成し、ダイアログを閉じたとき、または画面を離れたときに解放します。
- サムネイルの差し替え・削除、サークル削除、イベント削除では、参照されなくなった画像を同じトランザクション内で削除し、孤立画像を残しません。サムネイルは縮小せず、選んだ画像をそのまま保存します。
- 頒布物の画像は取り込まなくなりました。頒布物フォームに画像入力欄はありません。既存データの `Item.imageId` は互換性のために残し、頒布物・サークル・イベントの削除時には従来どおり連鎖削除します。
- データの互換性: IndexedDBの版を3へ更新し、`thumbnailImageId` を持たない旧サークルへ `null` を補う前方移行を行います（既存データの削除や書き換えはありません）。読み出し時も、欠落している場合は `null` として扱います。
## アプリ名・アイコン・通知

- アプリ名は「即売会ノート」です。ヘッダー左上のアプリ名はイベント一覧（/events）へのリンクで、キーボード操作とフォーカス表示に対応し、44×44 CSSピクセル以上のタップ領域があります。localStorageのキー（doujin-shopping-theme）とIndexedDB名（doujin-shopping-db）は、データ互換のため変更していません。
- アイコンは自作SVG（public/favicon.svg、public/icons/*.svg）です。iOSのホーム画面用 public/apple-touch-icon.png（180×180）とmanifest用のPNGは、
ode scripts/gen-icons.mjs でSVGから生成します（既存のPlaywright Chromiumを使用し、新規依存はありません）。アイコンを変更したら、このスクリプトを再実行してください。
- 画面下部の保存成功・保存失敗の通知は10秒で自動的に消えます。処理中の通知は、処理が終わるまで表示し続けます。新しい通知が出ると10秒の計測をやり直します。

## 初期リリースの制約

初期リリースにはサーバーAPI、会員登録、ログイン、認証、グループ共有、端末間同期、同期クライアントを含めません。利用者データは、後続タスクでIndexedDBへ保存します。

PWAのmanifest、自作アイコン、アプリ資産の事前キャッシュ、オフライン案内、更新通知を構成しています。Service Workerの更新は利用者が通知から選択したときに適用し、IndexedDBの利用者データには触れません。

## GitHub Pagesへの公開（ユーザーサイト方式）

リポジトリ名を `ユーザー名.github.io` にすると、`https://ユーザー名.github.io/` のルート直下で公開できます。アプリのパス設定（`base`、manifestの `start_url` と `scope`）はルート前提のため、プロジェクトサイト方式（`/リポジトリ名/` 配下）では動作しません。

### 手順

1. GitHubで `ユーザー名.github.io` という名前のリポジトリを作成します。
2. このリポジトリのルート（`doujin-shopping-web-app` の1つ上のフォルダー）を、作成したリポジトリへ `main` ブランチでpushします。
3. GitHubのリポジトリで Settings → Pages → Build and deployment → Source を **GitHub Actions** に設定します。
4. `.github/workflows/deploy.yml` が実行され、型検査、単体テスト、ビルド、公開が行われます。完了後に `https://ユーザー名.github.io/` へアクセスできます。

### 更新方法

`main` へpushすると自動で再公開されます。Actionsタブの「Deploy to GitHub Pages」から手動実行もできます。利用者の端末では、Service Workerの更新通知から新しい版を適用します。

### 仕組みと注意点

- GitHub Pagesは存在しないパス（例: `/events/...`）に `404.html` を返します。ビルド後に `scripts/copy-404.mjs` が `dist/index.html` を `dist/404.html` へコピーするため、再読み込みや直接URLアクセスでもアプリが表示されます（HTTPステータスは404のままです）。
- `public/.nojekyll` により、Jekyll処理を無効にして `dist` をそのまま公開します。
- 公開前に `npm run typecheck`、`npm test`、`npm run build` がCIで実行され、失敗すると公開されません。E2Eテスト（`npm run test:e2e`）はCIに含めていないため、ローカルで実行してください。
- 公開リポジトリでは `.kiro` 配下の仕様書も公開されます。公開したくない場合は `.gitignore` に追加してください。
- 利用者データはIndexedDBに端末内保存されるため、公開しても他者に共有されません。

## ライセンス

直接利用する依存関係は、無償利用できるMIT、ISC、Apache-2.0ライセンスのものだけです。確認結果は [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md) に記録しています。
