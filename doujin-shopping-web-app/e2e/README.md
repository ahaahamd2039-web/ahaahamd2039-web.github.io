# E2Eテスト

Playwrightによる利用者操作とPWA動作のE2Eテストを配置します。

## 実行環境

- Chromiumを幅390、高さ844 CSSピクセル、タッチ操作ありのスマートフォン相当で実行します。
- 本番ビルドをViteのプレビューサーバーから配信し、Service Workerを有効にします。
- `fixtures.ts` の `network` を使うと、同じテスト内で通信状態を切り替えられます。

```typescript
import { expect, test } from './fixtures'

test('オフラインでも画面を開ける', async ({ page, network }) => {
  await page.goto('/events')
  await network.goOffline()
  await page.reload()
  await expect(page).toHaveURL(/\/events$/)
})
```

オフラインへ切り替える前に、オンライン状態で必要なアプリ資産を読み込んでください。各テストの終了時には、共通フィクスチャが通信状態をオンラインへ戻します。

## PWA統合テスト

`offline-pwa.spec.ts` では、次の動作を本番ビルドと実際のIndexedDB・Service Workerで検証します。

- 初回オンライン読み込み後のオフライン閲覧、編集、購入状態更新、再読み込み後の復元
- アプリシェル資産が不足する場合のオフライン再試行案内
- Service Workerを新版へ切り替えた後のIndexedDBデータ維持

新版への切り替えでは、同じスコープへ版付きURLのService Workerを登録し、待機中のWorkerへ更新メッセージを送ります。アプリ資産の更新とIndexedDBの利用者データが独立していることを、更新前に作成したイベント、サークル、頒布物の再表示で確認します。
