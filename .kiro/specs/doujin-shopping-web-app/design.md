# Design Document

## Overview

本設計は、同人誌即売会の買い物計画と当日の記録をiPhone中心で扱う、サーバーレスのPWAを定義する。アプリは独立したReactシングルページアプリケーションとして構築し、イベント、サークル、頒布物、会場マップ、マーカー、購入結果をIndexedDBへ保存する。アプリ本体はService Workerで事前キャッシュし、初回の正常なオンライン読み込み後はオフラインで主要機能を利用できるようにする。

実装先はワークスペース直下の独立プロジェクト `doujin-shopping-web-app` を想定する。既存の `boothnote-register` で採用されているReact、TypeScript、Viteの構成とiPhone向けPWAの運用方針を踏襲するが、データやコードは共有しない。

### 主要な設計判断

- **端末内完結**: アプリケーションサーバー、認証、同期APIを設けず、利用者データはIndexedDBだけに保存する。
- **オフライン優先**: HTML、CSS、JavaScript、アイコン、オフライン案内をService Workerで事前キャッシュする。利用者データとアプリ資産の保存領域を分離する。
- **トランザクションによる整合性**: 削除や状態更新は関連するIndexedDBストアを1トランザクションで更新し、途中失敗時は全変更を取り消す。
- **正規化座標によるマーカー配置**: マーカー位置を画像の幅と高さに対する0以上1以下の比率で保存し、画面サイズや拡大率に依存させない。
- **スマートフォン優先UI**: 320～430 CSSピクセル幅で横スクロールを発生させず、買い物モードの主要操作領域を44×44 CSSピクセル以上にする。
- **保存成功後の確定表示**: 通常の編集はIndexedDBのトランザクション成功後に画面状態へ反映する。購入状態の変更中は短時間の処理中表示を出し、失敗時は以前の状態を維持する。

## 技術構成とライセンス

| 用途 | 採用技術 | ライセンス | 判断理由 |
|---|---|---|---|
| UI | React、React DOM | MIT | 既存プロジェクトと統一し、コンポーネント単位で画面を構築できる |
| 言語 | TypeScript | Apache-2.0 | ドメインモデルと永続化境界を型で検査できる |
| ビルド | Vite | MIT | 既存プロジェクトと統一し、PWAの本番ビルドを簡潔に構成できる |
| ルーティング | React Router | MIT | イベント、マップ、買い物モードのURLを分離できる |
| IndexedDBラッパー | idb | ISC | Promiseベースのトランザクションとスキーマ更新を小さな依存で扱える |
| PWA | vite-plugin-pwa、Workbox | MIT | manifest生成、事前キャッシュ、更新通知をViteへ統合できる |
| 単体・統合テスト | Vitest、React Testing Library | MIT | TypeScriptとReactのテストをVite構成内で実行できる |
| プロパティテスト | fast-check | MIT | 生成データによる不変条件、往復性、参照モデル比較を検証できる |
| E2Eテスト | Playwright | Apache-2.0 | iPhone相当の画面幅、Service Worker、オフライン動作をブラウザーで検証できる |

すべて無償ライセンスの依存だけを採用する。実装時に固定する各バージョンについて、導入前にライセンスファイルを再確認する。

## Architecture

```mermaid
flowchart TD
    U[利用者] --> UI[React UI]
    UI --> AC[Application Controller]
    AC --> DS[Domain Services]
    AC --> RP[Repositories]
    DS --> AC
    RP --> IDB[(IndexedDB)]
    IDB --> RP

    B[Browser Navigation] --> SW[Service Worker]
    SW --> PC[(Precache)]
    SW --> SHELL[App Shell]
    SHELL --> UI

    subgraph 端末内
      UI
      AC
      DS
      RP
      IDB
      SW
      PC
      SHELL
    end
```

### レイヤー責務

1. **React UI**
   - 入力、一覧、確認ダイアログ、状態通知を表示する。
   - UI固有の状態だけを保持し、永続データの変更をApplication Controllerへ委譲する。
2. **Application Controller**
   - 画面操作をユースケースへ変換する。
   - 検証、リポジトリ呼び出し、画面状態の再取得、成功・失敗通知を順序付ける。
3. **Domain Services**
   - 金額集計、並べ替え、絞り込み、状態遷移、座標変換を副作用のない関数として実装する。
4. **Repositories**
   - IndexedDBへの保存、検索、復元、関連データの連鎖削除を担当する。
   - UIへIndexedDB固有の型やエラーを漏らさない。
5. **Service Worker**
   - ビルド済みアプリ資産を事前キャッシュする。
   - ナビゲーション要求へアプリシェルまたはオフライン案内を返す。
   - IndexedDBの利用者データには触れない。

## 画面とナビゲーション

| ルート | 画面 | 主な責務 |
|---|---|---|
| `/events` | イベント一覧 | 開催日順表示、作成、編集、削除確認 |
| `/events/new` | イベント編集 | 必須項目検証、新規保存 |
| `/events/:eventId/edit` | イベント編集 | 既存情報編集、対象イベントだけの更新 |
| `/events/:eventId/list` | 買い物リスト | サークルと頒布物の編集、並べ替え、予定金額表示 |
| `/events/:eventId/maps` | 会場マップ | マップ登録、切り替え、拡大縮小、マーカー配置・移動 |
| `/events/:eventId/shop` | 買い物モード | 状態更新、絞り込み、件数、実績金額表示 |

イベント配下の画面は、下部ナビゲーションで「リスト」「マップ」「買い物」を切り替える。削除、保存失敗、購入実績入力はモーダルまたはダイアログで表示し、フォーカスをダイアログ内へ維持する。

## Components and Interfaces

### 主要UIコンポーネント

| コンポーネント | 責務 |
|---|---|
| `EventListPage` | イベント取得、開催日順切り替え、編集・削除導線 |
| `EventForm` | イベント名、開催日、会場名、メモの入力とフィールドエラー表示 |
| `ShoppingListPage` | サークル一覧、並べ替え、予定金額合計の表示 |
| `CircleCard` | サークル情報、頒布物、画像、編集操作の表示 |
| `CircleForm` | サークル情報、URL、画像、優先度の入力 |
| `ItemForm` | 頒布物名、予定単価、希望数、画像、メモの入力 |
| `MapPage` | 複数マップの切り替え、登録・削除、サークル詳細表示 |
| `MapCanvas` | 画像とマーカーの同一変換、パン、ズーム、ドラッグ座標変換 |
| `MarkerDetailsSheet` | 選択サークル、スペース番号、頒布物、購入状態の表示 |
| `ShoppingModePage` | 状態別フィルター、件数、実績合計、頒布物一覧 |
| `PurchaseItemCard` | 44×44 CSSピクセル以上の状態変更操作と状態ラベル表示 |
| `PurchaseResultDialog` | 実際の単価と購入数の入力・検証 |
| `ConfirmDialog` | 削除対象名を明示した確認操作 |
| `SaveStatus` | 処理中、保存成功、未保存エラーを文字で通知 |
| `OfflineFallback` | 必要資産を読み込めない場合のオンライン再試行案内 |

### Application Controllerインターフェース

```typescript
interface EventController {
  listEvents(order: "date-asc" | "date-desc"): Promise<EventRecord[]>;
  createEvent(input: EventInput): Promise<EventRecord>;
  updateEvent(eventId: Id, patch: EventPatch): Promise<EventRecord>;
  deleteEvent(eventId: Id): Promise<void>;
}

interface ShoppingController {
  getShoppingList(eventId: Id, order: CircleOrder): Promise<ShoppingListView>;
  createCircle(eventId: Id, input: CircleInput): Promise<CircleRecord>;
  updateCircle(circleId: Id, patch: CirclePatch): Promise<CircleRecord>;
  deleteCircle(circleId: Id): Promise<void>;
  createItem(circleId: Id, input: ItemInput): Promise<ItemRecord>;
  updateItem(itemId: Id, patch: ItemPatch): Promise<ItemRecord>;
  deleteItem(itemId: Id): Promise<void>;
}

interface MapController {
  addMap(eventId: Id, file: File, name: string): Promise<VenueMapRecord>;
  deleteMap(mapId: Id): Promise<void>;
  placeMarker(mapId: Id, circleId: Id, position: NormalizedPoint): Promise<MarkerRecord>;
  moveMarker(markerId: Id, position: NormalizedPoint): Promise<MarkerRecord>;
}

interface PurchaseController {
  getSummary(eventId: Id, filter: PurchaseStatus | "all"): Promise<PurchaseView>;
  changeStatus(itemId: Id, command: PurchaseStatusCommand): Promise<ItemRecord>;
}
```

### ドメインサービス

```typescript
function sortEvents(events: readonly EventRecord[], order: DateOrder): EventRecord[];
function sortCircles(circles: readonly CircleRecord[], order: CircleOrder): CircleRecord[];
function plannedAmount(item: ItemRecord): number;
function plannedTotal(items: readonly ItemRecord[]): number;
function actualAmount(item: ItemRecord): number;
function actualTotal(items: readonly ItemRecord[]): number;
function countByStatus(items: readonly ItemRecord[]): Record<PurchaseStatus, number>;
function filterByStatus(items: readonly ItemRecord[], status: PurchaseStatus): ItemRecord[];
function toScreenPoint(point: NormalizedPoint, transform: ViewTransform): ScreenPoint;
function toNormalizedPoint(point: ScreenPoint, transform: ViewTransform): NormalizedPoint;
```

## Data Models

```mermaid
erDiagram
    EVENT ||--o{ CIRCLE : contains
    EVENT ||--o{ VENUE_MAP : contains
    CIRCLE ||--o{ ITEM : offers
    CIRCLE ||--o| MARKER : located_at
    VENUE_MAP ||--o{ MARKER : displays
    CIRCLE o|--o| IMAGE : has
    ITEM o|--o| IMAGE : has
    VENUE_MAP ||--|| IMAGE : uses

    EVENT {
      string id PK
      string name
      string eventDate
      string venueName
      string memo
      string createdAt
      string updatedAt
    }
    CIRCLE {
      string id PK
      string eventId FK
      string name
      string spaceNumber
      string priority
      number manualOrder
      string memo
      string referenceUrl
      string imageId FK
    }
    ITEM {
      string id PK
      string circleId FK
      string name
      number plannedUnitPrice
      number desiredQuantity
      string memo
      string imageId FK
      string status
      number actualUnitPrice
      number purchasedQuantity
    }
    VENUE_MAP {
      string id PK
      string eventId FK
      string name
      string imageId FK
      number order
    }
    MARKER {
      string id PK
      string mapId FK
      string circleId FK
      number xRatio
      number yRatio
    }
    IMAGE {
      string id PK
      blob data
      string mimeType
      number width
      number height
    }
```

### 型と制約

```typescript
type Id = string;
type Priority = "high" | "normal" | "low";
type PurchaseStatus = "unprocessed" | "purchased" | "sold-out" | "skipped";

type NormalizedPoint = {
  xRatio: number; // 0以上1以下
  yRatio: number; // 0以上1以下
};
```

- 識別子は `crypto.randomUUID()` で生成する。
- 日付はローカル日付の `YYYY-MM-DD` として保存し、タイムゾーン変換を行わない。
- 金額は日本円の非負の安全な整数、数量は正の安全な整数として保存する。
- `actualUnitPrice` と `purchasedQuantity` は購入状態が `purchased` の場合だけ値を持つ。他状態へ変更したときは両方を `null` にする。
- `xRatio` と `yRatio` は保存前に0以上1以下へ制限する。
- 1サークルにつきマーカーは最大1件とし、別マップへ配置すると既存マーカーを移動する。
- 参照URLは空値または `https:` / `http:` URLだけを許可し、外部表示時は `noopener,noreferrer` を指定する。

### IndexedDBスキーマ

データベース名を `doujin-shopping-db` とし、次のオブジェクトストアを作る。

| ストア | キー | インデックス |
|---|---|---|
| `events` | `id` | `eventDate` |
| `circles` | `id` | `eventId`, `[eventId, manualOrder]` |
| `items` | `id` | `circleId`, `status` |
| `maps` | `id` | `eventId`, `[eventId, order]` |
| `markers` | `id` | `mapId`, `circleId`（一意） |
| `images` | `id` | なし |
| `metadata` | `key` | なし |

`metadata` にはデータスキーマの版と移行完了情報を保存する。データベースのバージョン更新は前方移行だけを行い、既存ストアを削除しない。

### 連鎖削除

- イベント削除: イベント → サークル → 頒布物 → サークル・頒布物画像、および会場マップ → マーカー → マップ画像を単一トランザクションで削除する。
- サークル削除: サークル、配下の頒布物、関連画像、関連マーカーを削除する。
- 頒布物削除: 頒布物とその画像を削除する。
- 会場マップ削除: 会場マップ、配下のマーカー、マップ画像を削除する。

## 主要処理フロー

### 購入状態の更新

```mermaid
sequenceDiagram
    actor User as 利用者
    participant UI as PurchaseItemCard
    participant C as PurchaseController
    participant V as Validator
    participant R as Repository
    participant DB as IndexedDB

    User->>UI: 購入状態を選択
    alt 購入済み
      UI->>User: 実際の単価・購入数を確認
    end
    UI->>C: changeStatus(command)
    C->>V: 入力検証
    alt 不正入力
      V-->>UI: フィールドエラー
    else 正常入力
      C->>R: 状態更新
      R->>DB: 単一トランザクション
      DB-->>R: commit
      R-->>C: 更新済みレコード
      C-->>UI: 再集計結果と保存成功
    end
```

### 会場マップとマーカー

1. 画像選択時にMIMEタイプを確認し、`HTMLImageElement.decode()` で実際にデコードできることを検証する。
2. 初期対応形式はJPEG、PNG、WebPとし、SVGはスクリプトや外部参照を含み得るため受け付けない。
3. 画像Blobと寸法を `images` へ、マップ情報を `maps` へ同一トランザクションで保存する。
4. 画像とマーカーを同じ変換コンテナー内に描画し、ズームとパンのCSS変換を両方へ適用する。
5. ドラッグ終了位置は変換行列の逆変換で画像座標へ戻し、画像寸法で割って正規化座標として保存する。
6. 画像表示用のObject URLはコンポーネント破棄時に必ず解放する。

### PWAと更新

- `vite-plugin-pwa` の生成方式で、ハッシュ付きアプリ資産と `offline.html` を事前キャッシュする。
- ナビゲーションはネットワーク取得を試し、失敗時に事前キャッシュ済みアプリシェルへフォールバックする。
- 完全なアプリシェルが利用できない場合でも、Service Workerの制御下であれば `offline.html` を表示し、オンライン接続後に一度読み込むよう案内する。
- 一度もオンラインでアクセスしておらずService Worker自体が未導入の端末では、Webアプリが応答できないためブラウザー標準のオフライン画面となる。要件6.5のアプリ内案内は、Service Worker導入済みで資産キャッシュが不足する状態を対象とする。
- 新しいService Workerは待機状態に置き、利用者へ更新可能通知を表示する。利用者が再読み込みを選ぶと新資産へ切り替える。
- Service Workerのキャッシュ更新ではIndexedDBを削除・初期化しない。

## 入力検証

| 入力 | 規則 | エラー時の動作 |
|---|---|---|
| イベント名、開催日 | 空文字・空白だけを不可 | 保存せず対象項目へエラー表示 |
| サークル名、頒布物名 | 空文字・空白だけを不可 | 保存せず対象項目へエラー表示 |
| 予定単価、実際の単価 | 0以上の安全な整数 | 保存・状態変更を確定しない |
| 希望数、購入数 | 1以上の安全な整数 | 保存・状態変更を確定しない |
| 参照URL | 空値またはHTTP(S) URL | 保存せずURL項目へエラー表示 |
| 画像 | JPEG、PNG、WebPかつデコード可能 | 既存データを変更せず理由を表示 |
| マーカー座標 | 有限数 | 0以上1以下に制限して保存 |

## Error Handling

| エラー分類 | 例 | UI動作 | データ動作 |
|---|---|---|---|
| `ValidationError` | 必須項目なし、負の金額 | 項目直下に日本語メッセージ | 書き込みなし |
| `ImageDecodeError` | 非対応形式、破損画像 | 登録できない理由を通知 | 既存画像・マップを維持 |
| `NotFoundError` | 別タブ削除後の古いURL | イベント一覧へ戻る導線を表示 | 書き込みなし |
| `StorageQuotaError` | 画像保存時の容量不足 | 不要な画像やイベントの削除を案内 | トランザクションを取り消す |
| `StorageTransactionError` | IndexedDB書き込み失敗 | 「保存されていません」と再試行を表示 | トランザクションを取り消す |
| `ServiceWorkerError` | 資産キャッシュ失敗 | オンライン再試行と再読み込みを案内 | IndexedDBを維持 |

予期しない例外は画面全体を白画面にせず、エラー境界で再読み込み導線を表示する。ログへはエラー種別と操作名だけを出し、利用者が入力したメモ、URL、画像内容は出力しない。

## Correctness Properties

プロパティベーステストにはfast-checkを用い、各プロパティを最低100回の生成ケースで検証する。日時やID生成などの非決定要素はテスト用依存として注入する。

### Property 1: イベント識別子の一意性

任意の有限回の正常なイベント作成列について、作成された全イベントの識別子は互いに異なり、作成回数と保存件数が一致する。

**Validates: Requirements 1.1**

### Property 2: 対象更新の分離

任意の有効な複数イベント、サークル、頒布物データと任意の1件の更新について、更新後は指定された対象項目だけが新しい値となり、対象外のイベントおよび買い物リストは更新前と深く同値である。

**Validates: Requirements 1.2, 2.4, 5.5**

### Property 3: イベント削除の参照整合性

任意の複数イベントと関連データ集合について、1イベントを削除した後はそのイベント、配下のサークル、頒布物、会場マップ、マーカー、画像が存在せず、他イベントの全データは更新前と深く同値である。

**Validates: Requirements 1.4**

### Property 4: イベント日付順の単調性

任意のイベント列について、昇順結果の開催日は単調非減少、降順結果の開催日は単調非増加であり、どちらの結果も入力と同じイベントを重複や欠落なく含む。

**Validates: Requirements 1.6**

### Property 5: 頒布物の所属

任意の有効なサークルと頒布物入力について、保存された頒布物の `circleId` は指定サークルの識別子と一致し、他サークルの頒布物集合には現れない。

**Validates: Requirements 2.3**

### Property 6: 買い物リスト削除の参照整合性

任意の買い物リストについて、サークルを削除するとそのサークル、配下の頒布物、関連画像、関連マーカーだけが削除され、頒布物を削除するとその頒布物と画像だけが削除され、いずれも非対象データは変化しない。

**Validates: Requirements 2.5**

### Property 7: サークル並べ替えの正当性

任意のサークル列と優先度、スペース番号、手動順のいずれかの並べ替え指定について、結果は指定比較規則に従って単調であり、入力と同じサークルを重複や欠落なく含み、同順位の元の順序を維持する。

**Validates: Requirements 2.8**

### Property 8: 予定金額の参照計算一致

任意の有効な非負の予定単価と正の希望数を持つ頒布物集合について、各予定金額は予定単価と希望数の積に等しく、イベント合計は全頒布物の予定金額を加算した参照計算と一致する。

**Validates: Requirements 2.9**

### Property 9: マーカー配置と移動の局所性

任意の有効な会場マップ、サークル、0以上1以下の正規化座標について、配置後のマーカーは指定マップとサークルに関連付き、移動後は対象マーカーの座標だけが指定座標へ変わり、他マーカーは変化しない。

**Validates: Requirements 3.3, 3.4**

### Property 10: マーカー座標変換の往復性

任意の正の画像寸法、有効な正規化座標、有効な拡大率と移動量について、正規化座標を画面座標へ変換してから逆変換した結果は、浮動小数点許容誤差内で元の正規化座標と一致する。

**Validates: Requirements 3.6**

### Property 11: 会場マップ削除の参照整合性

任意の複数会場マップとマーカー集合について、1会場マップを削除した後は対象マップ、対象画像、配下マーカーだけが存在せず、他マップとそのマーカーは変化しない。

**Validates: Requirements 3.8**

### Property 12: 購入状態更新の最終値

任意の頒布物と1件以上の有効な購入状態変更列について、変更を順番に適用した後の購入状態は最後に指定した状態と一致し、購入済み以外の最終状態では実際の単価と購入数が `null` である。

**Validates: Requirements 4.4**

### Property 13: 購入状態フィルターの完全性

任意の頒布物集合と任意の購入状態について、絞り込み結果の全要素は指定状態であり、入力集合に含まれる指定状態の全要素が結果へ過不足なく含まれる。

**Validates: Requirements 4.5**

### Property 14: 購入状態別件数の保存則

任意の頒布物集合について、各購入状態の表示件数は参照集計と一致し、全状態の件数合計は頒布物総数と一致する。

**Validates: Requirements 4.6**

### Property 15: 実績金額の参照計算一致

任意の購入状態が混在する頒布物集合について、各実績金額は購入済みの場合だけ実際の単価と購入数の積に等しく、イベント合計は購入済み頒布物だけを加算した参照計算と一致する。

**Validates: Requirements 4.7**

### Property 16: 端末内保存の往復性

任意の有効なアプリデータ集合について、IndexedDBへ保存した後に新しいリポジトリ実体から復元したデータは、Blob内容を含め保存前のデータと意味的に同値である。

**Validates: Requirements 5.2**

## Testing Strategy

### 単体テスト

- 入力検証: 必須項目、空白、数値境界、URL、正規化座標。
- ドメイン関数: 金額、集計、絞り込み、並べ替え、状態遷移、座標変換。
- エラー変換: IndexedDB例外を利用者向けエラーへ変換する処理。

### プロパティベーステスト対応表

| プロパティ | テストファイル | 主な手法 |
|---|---|---|
| 1 | `event-identity.property.test.ts` | 一意性 |
| 2 | `targeted-update.property.test.ts` | 不変条件 |
| 3 | `event-delete.property.test.ts` | 参照モデル比較 |
| 4 | `event-sort.property.test.ts` | 単調性・順列保存 |
| 5 | `item-association.property.test.ts` | 不変条件 |
| 6 | `shopping-delete.property.test.ts` | 参照モデル比較 |
| 7 | `circle-sort.property.test.ts` | 単調性・安定性・順列保存 |
| 8 | `planned-amount.property.test.ts` | 参照計算一致 |
| 9 | `marker-mutation.property.test.ts` | 局所更新不変条件 |
| 10 | `coordinate-transform.property.test.ts` | 往復性 |
| 11 | `map-delete.property.test.ts` | 参照モデル比較 |
| 12 | `purchase-transition.property.test.ts` | 最終値・不変条件 |
| 13 | `purchase-filter.property.test.ts` | 完全性 |
| 14 | `purchase-count.property.test.ts` | 保存則 |
| 15 | `actual-amount.property.test.ts` | 参照計算一致 |
| 16 | `persistence-roundtrip.property.test.ts` | 往復性 |

### コンポーネント統合テスト

- イベント、サークル、頒布物フォームの保存とエラー表示。
- 削除対象名を含む確認ダイアログと、確認前に削除しないこと。
- 画像デコード成功・失敗、複数マップ保存、Object URL解放。
- マーカー選択時のサークル、スペース番号、頒布物、購入状態表示。
- 購入済み入力ダイアログ、保存中表示、保存成功通知、失敗時の未保存通知。
- IndexedDBトランザクション失敗と容量超過を注入したロールバック。

### E2E・PWAテスト

- 本番ビルドでmanifest、Service Worker、アイコン、事前キャッシュを確認する。
- オンラインで初回読み込み後にオフラインへ切り替え、全主要画面の閲覧、状態更新、再読み込み後の復元を確認する。
- Service Worker制御下でアプリシェルを利用不能にし、オフライン案内が表示されることを確認する。
- アプリ資産の旧版から新版へ切り替えてもIndexedDBデータが残ることを確認する。
- 320、375、390、430 CSSピクセルの画面幅で横ページスクロールがないことを確認する。
- 買い物モードの主要ボタンの境界矩形が44×44 CSSピクセル以上であることを確認する。
- 購入状態が色だけでなく文字とアクセシブル名で識別できることを確認する。

## 要件トレーサビリティ

| 要件 | 設計上の対応 |
|---|---|
| 1.1～1.6 | `EventController`、イベント画面、`events` ストア、Property 1～4 |
| 2.1～2.9 | `ShoppingController`、買い物リスト画面、`circles`・`items` ストア、Property 2・5～8 |
| 3.1～3.8 | `MapController`、`MapCanvas`、画像検証、正規化座標、Property 9～11 |
| 4.1～4.8 | `PurchaseController`、買い物モード、状態遷移と集計、Property 12～15 |
| 5.1～5.5 | IndexedDBリポジトリ、トランザクション、エラー処理、Property 2・16 |
| 6.1～6.6 | PWA manifest、Service Worker、事前キャッシュ、オフラインE2E |
| 7.1～7.5 | モバイルレイアウト、44px操作領域、`SaveStatus`、アクセシビリティE2E |
