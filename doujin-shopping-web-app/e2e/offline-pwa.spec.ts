import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'

test.describe.configure({ mode: 'serial' })

const eventName = 'オフライン即売会'
const circleName = '星空サークル'
const itemName = '新刊セット'

async function waitForPwaControl(page: Page): Promise<void> {
  // waitForFunctionは非同期関数のPromise自体を真値と判定するため、
  // 評価結果をポーリングしてインストール完了と制御開始を待つ。
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const registration = await navigator.serviceWorker.getRegistration('/')
          return (
            registration?.installing === null &&
            registration.active?.state === 'activated' &&
            navigator.serviceWorker.controller !== null
          )
        }),
      { timeout: 15_000 },
    )
    .toBe(true)
}

async function createShoppingPlan(page: Page): Promise<void> {
  await page.goto('/events/new')
  await page.getByLabel(/イベント名/).fill(eventName)
  await page.getByLabel(/開催日/).fill('2026-08-16')
  await page.getByLabel('会場名').fill('東展示棟')
  await page.getByRole('button', { name: '保存' }).click()

  await expect(
    page.getByRole('heading', { name: '買い物リスト' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'サークルを追加' }).click()

  const circleDialog = page.getByRole('dialog', { name: 'サークルを追加' })
  await circleDialog.getByLabel(/サークル名/).fill(circleName)
  await circleDialog.getByLabel('スペース番号').fill('東A-01a')
  await circleDialog.getByRole('button', { name: '保存' }).click()

  const circleCard = page.locator('.circle-card').filter({ hasText: circleName })
  await expect(circleCard).toBeVisible()
  await circleCard.getByRole('button', { name: '頒布物を追加' }).click()

  const itemDialog = page.getByRole('dialog', { name: '頒布物を追加' })
  await itemDialog.getByLabel(/頒布物名/).fill(itemName)
  await itemDialog.getByLabel(/予定単価/).fill('1200')
  await itemDialog.getByLabel(/希望数/).fill('1')
  await itemDialog.getByRole('button', { name: '保存' }).click()

  await expect(circleCard.getByRole('heading', { name: itemName })).toBeVisible()
}

test('PWAとして構成され、初回読み込み後はオフラインで閲覧・編集・購入状態更新・復元ができる', async ({
  page,
  network,
}) => {
  await createShoppingPlan(page)
  await waitForPwaControl(page)

  const manifest = await page.evaluate(async () => {
    const manifestUrl = document.querySelector<HTMLLinkElement>(
      'link[rel="manifest"]',
    )?.href
    if (!manifestUrl) return null
    const response = await fetch(manifestUrl)
    return response.json() as Promise<{
      display?: string
      start_url?: string
      icons?: unknown[]
    }>
  })
  expect(manifest).toMatchObject({ display: 'standalone', start_url: '/events' })
  expect(manifest?.icons?.length).toBeGreaterThan(0)

  await network.goOffline()
  await page.evaluate(() => {
    history.pushState({}, '', '/events')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })

  const eventCard = page.locator('.event-card').filter({ hasText: eventName })
  await expect(eventCard).toBeVisible()
  await eventCard.getByRole('link', { name: '編集' }).click()
  await page.getByLabel('会場名').fill('オフライン更新会場')
  await page.getByRole('button', { name: '保存' }).click()

  await expect(
    page.locator('.event-card').filter({ hasText: 'オフライン更新会場' }),
  ).toBeVisible()
  await page
    .locator('.event-card')
    .filter({ hasText: eventName })
    .getByRole('link', { name: '開く' })
    .click()

  await expect(page.getByRole('heading', { name: itemName })).toBeVisible()
  await page.getByRole('link', { name: '買い物' }).click()
  await page
    .getByRole('button', { name: `${itemName}を購入済みに変更` })
    .click()

  const purchaseDialog = page.getByRole('dialog', {
    name: `「${itemName}」の購入結果`,
  })
  await purchaseDialog.getByLabel(/実際の単価/).fill('1000')
  await purchaseDialog.getByLabel('購入数').fill('1')
  await purchaseDialog
    .getByRole('button', { name: '購入済みとして保存' })
    .click()

  await expect(
    page.getByLabel('現在の状態: 購入済み'),
  ).toBeVisible()
  await expect(page.getByText('実績合計').locator('strong')).toHaveText('1,000円')

  await page.reload()

  await expect(
    page.getByRole('heading', { name: '買い物モード' }),
  ).toBeVisible()
  await expect(page.getByLabel('現在の状態: 購入済み')).toBeVisible()
  await expect(page.getByText('実績合計').locator('strong')).toHaveText('1,000円')
})

test('アプリシェル資産が不足したオフライン起動では再試行案内を表示する', async ({
  page,
  network,
}) => {
  await page.goto('/events')
  await waitForPwaControl(page)

  await page.evaluate(async () => {
    for (const cacheName of await caches.keys()) {
      const cache = await caches.open(cacheName)
      for (const request of await cache.keys()) {
        if (new URL(request.url).pathname !== '/offline.html') {
          await cache.delete(request)
        }
      }
    }
  })

  await network.goOffline()
  await page.evaluate(() => {
    const frame = document.createElement('iframe')
    frame.title = 'オフライン起動確認'
    frame.src = `/events?asset-shortage=${crypto.randomUUID()}`
    document.body.append(frame)
  })
  const offlineFrame = page.frameLocator('iframe[title="オフライン起動確認"]')

  await expect(
    offlineFrame.getByRole('heading', {
      name: 'オフラインでは起動準備を完了できません',
    }),
  ).toBeVisible()
  await expect(
    offlineFrame.getByText(
      'インターネットへ接続し、このアプリを一度開いてから再試行してください。',
    ),
  ).toBeVisible()
  await expect(
    offlineFrame.getByRole('button', { name: '再試行' }),
  ).toBeVisible()
})

test('Service Workerを新版へ切り替えてもIndexedDBの利用者データを維持する', async ({
  page,
}) => {
  await createShoppingPlan(page)
  await waitForPwaControl(page)

  const workerUrls = await page.evaluate(async () => {
    const initialRegistration = await navigator.serviceWorker.ready
    const previousUrl = initialRegistration.active?.scriptURL ?? ''
    const controllerChanged = new Promise<void>((resolve, reject) => {
      const timeoutId = window.setTimeout(
        () => reject(new Error('新版Service Workerへの切り替えがタイムアウトしました。')),
        15_000,
      )
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          window.clearTimeout(timeoutId)
          resolve()
        },
        { once: true },
      )
    })

    const updatedRegistration = await navigator.serviceWorker.register(
      '/sw.js?app-version=e2e-updated',
      { scope: '/' },
    )
    const installingWorker =
      updatedRegistration.installing ?? updatedRegistration.waiting

    if (installingWorker && installingWorker.state !== 'installed') {
      await new Promise<void>((resolve) => {
        installingWorker.addEventListener('statechange', () => {
          if (installingWorker.state === 'installed') resolve()
        })
      })
    }

    updatedRegistration.waiting?.postMessage({ type: 'SKIP_WAITING' })
    await controllerChanged

    return {
      previousUrl,
      updatedUrl: navigator.serviceWorker.controller?.scriptURL ?? '',
    }
  })

  expect(workerUrls.previousUrl).toMatch(/\/sw\.js$/)
  expect(workerUrls.updatedUrl).toContain('/sw.js?app-version=e2e-updated')

  await page.reload()
  await page.goto('/events')

  await expect(
    page.locator('.event-card').filter({ hasText: eventName }),
  ).toBeVisible()
  await page
    .locator('.event-card')
    .filter({ hasText: eventName })
    .getByRole('link', { name: '開く' })
    .click()
  await expect(page.getByRole('heading', { name: circleName })).toBeVisible()
  await expect(page.getByRole('heading', { name: itemName })).toBeVisible()
})
