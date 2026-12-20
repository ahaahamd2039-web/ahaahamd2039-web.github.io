# BoothNote 連携JSON仕様(v1)

BoothNote(PC)と会場用レジPWA(iPhone)の間で受け渡すJSONの形式を定義します。ファイルはDiscord経由で往復させます。

## 全体の流れ

| 順 | 操作 | ファイル種別(`type`) |
|---|---|---|
| 1 | BoothNoteでイベントを書き出す | `boothnote.event-plan` |
| 2 | PWAで読み込み、会場で販売を記録する | |
| 3 | PWAで結果を書き出す | `boothnote.event-result` |
| 4 | BoothNoteで読み込み、販売数とレジ金を反映する | |

## 設計方針

- **上書き方式**: 結果の販売数は「加算する値」ではなく「確定した累計値」です。同じファイルを2回取り込んでも、二重加算になりません。
- **ID照合**: `event.id`と`listing_id`で照合します。IDが一致しないデータは取り込みません。
- **取り込み前に差分を表示**: BoothNoteは現在値と取り込み値の差を確認画面に出し、ユーザーが承認してから反映します。
- **バージョン管理**: `schema_version`が未対応の場合は取り込みを拒否します。
- **ファイルサイズ**: サムネイルは任意項目です。Data URLが約60,000文字以下のものだけ含めます(超える場合は省略します)。

## 1. イベント計画 `boothnote.event-plan`

BoothNote → PWA。

```json
{
  "type": "boothnote.event-plan",
  "schema_version": 1,
  "exported_at": "2025-01-01T09:00:00+09:00",
  "event": {
    "id": "uuid",
    "name": "イベント名",
    "date": "2025-01-12"
  },
  "listings": [
    {
      "listing_id": "uuid",
      "goods_id": "uuid",
      "name": "新刊",
      "sell_price": 800,
      "is_set": false,
      "thumbnail": "data:image/jpeg;base64,..."
    }
  ],
  "cash_denominations": [10000, 5000, 2000, 1000, 500, 100]
}
```

| 項目 | 型 | 必須 | 説明 |
|---|---|---|---|
| `type` | string | ○ | 固定値 |
| `schema_version` | number | ○ | 現在は`1` |
| `exported_at` | string | ○ | ISO 8601形式 |
| `event.id` | string | ○ | BoothNoteのイベントID |
| `event.name` | string | ○ | 表示用 |
| `event.date` | string | ○ | `YYYY-MM-DD` |
| `listings[].listing_id` | string | ○ | `EventListing.id` |
| `listings[].goods_id` | string | ○ | `Goods.id` |
| `listings[].name` | string | ○ | 商品名 |
| `listings[].sell_price` | number | ○ | 販売価格(円) |
| `listings[].is_set` | boolean | ○ | セット商品か |
| `listings[].thumbnail` | string | | サムネイルのData URL |
| `cash_denominations` | number[] | ○ | レジ金の金種一覧 |

## 2. イベント結果 `boothnote.event-result`

PWA → BoothNote。

```json
{
  "type": "boothnote.event-result",
  "schema_version": 1,
  "exported_at": "2025-01-12T17:30:00+09:00",
  "event": { "id": "uuid" },
  "plan_exported_at": "2025-01-01T09:00:00+09:00",
  "listings": [
    {
      "listing_id": "uuid",
      "sell_price": 800,
      "sold_quantity": 12
    }
  ],
  "cash_counts": [
    { "phase": "opening", "denomination": 1000, "count": 10 },
    { "phase": "closing", "denomination": 1000, "count": 25 }
  ]
}
```

| 項目 | 型 | 必須 | 説明 |
|---|---|---|---|
| `event.id` | string | ○ | 計画ファイルと同じID |
| `plan_exported_at` | string | ○ | 元にした計画ファイルの`exported_at` |
| `listings[].listing_id` | string | ○ | 計画ファイルと同じID |
| `listings[].sell_price` | number | ○ | 当日の販売価格(値引き等を反映) |
| `listings[].sold_quantity` | number | ○ | 確定した累計販売数(0以上の整数) |
| `cash_counts` | array | | 既存の`CashCount`(`types.ts`)と同じ形式。省略可 |

## 取り込み時の検証(BoothNote側)

1. `type`と`schema_version`が正しい。
2. `event.id`がBoothNote内に存在する。
3. 各`listing_id`が、そのイベントの出品に存在する。
4. `sold_quantity`は0以上の整数、`sell_price`は0以上の数値。
5. `phase`は`opening`または`closing`。`denomination`は計画ファイルの`cash_denominations`に含まれる値。
6. 検証に失敗した項目は、理由を表示して取り込みを中止します(一部だけ反映する形にはしません)。

## 取り込み後の反映

- 各出品に`update_listing(id, sell_price, sold_quantity)`を実行します(既存コマンド)。
- `cash_counts`があれば、`save_cash_counts(eventId, phase, counts)`を実行します(既存コマンド)。
- 在庫は`sold_quantity`から算出されるため、追加の処理は要りません。
- 既存コマンドを使うため、Rust側の変更は不要な見込みです(要確認)。
