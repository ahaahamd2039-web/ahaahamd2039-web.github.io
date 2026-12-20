import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'

const eventId = 'e2e-mobile-event'
const circleId = 'e2e-mobile-circle'
const itemId = 'e2e-mobile-item'

const viewports = [320, 375, 390, 430] as const

async function seedShoppingData(
  page: Page,
  options: { withImages?: boolean } = {},
): Promise<void> {
  await page.goto('/events')
  await page.evaluate(
    async ({ eventId, circleId, itemId, withImages }) => {
      // 単色のPNGを実際に生成する。トランザクション開始前に作成してから保存する。
      const createPng = (width: number, height: number, color: string) =>
        new Promise<Blob>((resolve, reject) => {
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const context = canvas.getContext('2d')!
          context.fillStyle = color
          context.fillRect(0, 0, width, height)
          canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('PNG生成失敗'))),
            'image/png',
          )
        })
      const largeBlob = withImages ? await createPng(1600, 1200, '#2563eb') : null
      const thumbnailBlob = withImages ? await createPng(96, 96, '#f97316') : null
      // バージョンを指定せず、アプリが作成した現在のDBをそのまま開く。
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('doujin-shopping-db')
        request.addEventListener('success', () => resolve(request.result))
        request.addEventListener('error', () => reject(request.error))
      })

      const transaction = database.transaction(
        ['events', 'circles', 'items', 'images'],
        'readwrite',
      )
      if (largeBlob && thumbnailBlob) {
        transaction.objectStore('images').put({
          id: 'e2e-circle-image',
          data: largeBlob,
          mimeType: 'image/png',
          width: 1600,
          height: 1200,
        })
        transaction.objectStore('images').put({
          id: 'e2e-circle-thumbnail',
          data: thumbnailBlob,
          mimeType: 'image/png',
          width: 96,
          height: 96,
        })
      }
      transaction.objectStore('events').put({
        id: eventId,
        name: 'スマートフォン表示確認イベント',
        eventDate: '2026-12-31',
        venueName: 'テスト会場',
        memo: '320pxから430pxまでの表示を確認するイベントです。',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
      transaction.objectStore('circles').put({
        id: circleId,
        eventId,
        name: 'アクセシビリティ確認サークル',
        spaceNumber: '東A-01a',
        priority: 'high',
        manualOrder: 0,
        memo: '',
        referenceUrl: '',
        imageId: withImages ? 'e2e-circle-image' : null,
        thumbnailImageId: withImages ? 'e2e-circle-thumbnail' : null,
      })
      transaction.objectStore('items').put({
        id: itemId,
        circleId,
        name: '購入状態を確認する頒布物',
        plannedUnitPrice: 1000,
        desiredQuantity: 1,
        memo: '',
        imageId: null,
        status: 'unprocessed',
        actualUnitPrice: null,
        purchasedQuantity: null,
      })

      await new Promise<void>((resolve, reject) => {
        transaction.addEventListener('complete', () => resolve())
        transaction.addEventListener('abort', () => reject(transaction.error))
        transaction.addEventListener('error', () => reject(transaction.error))
      })
      database.close()
    },
    { eventId, circleId, itemId, withImages: options.withImages ?? false },
  )
}

async function expectNoHorizontalPageScroll(page: Page): Promise<void> {
  const dimensions = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    pageWidth: Math.max(
      document.documentElement.scrollWidth,
      document.body.scrollWidth,
    ),
  }))
  expect(dimensions.pageWidth).toBeLessThanOrEqual(dimensions.viewportWidth)
}

test.describe('スマートフォン表示', () => {
  for (const width of viewports) {
    test(`${width} CSSピクセルで主要画面に横ページスクロールがない`, async ({
      page,
    }) => {
      test.setTimeout(60_000)
      await page.setViewportSize({ width, height: 844 })
      await seedShoppingData(page)

      const routes = [
        { path: '/events', heading: 'イベント一覧' },
        { path: '/events/new', heading: 'イベントを作成' },
        {
          path: `/events/${eventId}/edit`,
          heading: 'イベントを編集',
        },
        {
          path: `/events/${eventId}/list`,
          heading: '買い物リスト',
        },
        { path: `/events/${eventId}/maps`, heading: '会場マップ' },
        { path: `/events/${eventId}/shop`, heading: '買い物モード' },
      ]

      for (const route of routes) {
        await page.goto(route.path, { waitUntil: 'domcontentloaded' })
        await expect(
          page.getByRole('heading', { name: route.heading, exact: true }),
        ).toBeVisible()
        await expectNoHorizontalPageScroll(page)
      }
    })
  }
})

test('買い物モードの主要操作領域と購入状態を視覚以外でも識別できる', async ({
  page,
}) => {
  await seedShoppingData(page)
  await page.goto(`/events/${eventId}/shop`)
  await expect(
    page.getByRole('heading', { name: '買い物モード' }),
  ).toBeVisible()

  const controls = page.locator('.purchase-filter, .purchase-status-action')
  await expect(controls).toHaveCount(9)
  for (const control of await controls.all()) {
    const box = await control.boundingBox()
    expect(box, '主要操作領域が表示されていること').not.toBeNull()
    expect(box!.width).toBeGreaterThanOrEqual(44)
    expect(box!.height).toBeGreaterThanOrEqual(44)
    expect((await control.getAttribute('aria-label'))?.trim()).toBeTruthy()
  }

  const statusLabels = ['未処理', '購入済み', '売り切れ', '見送り']
  for (const label of statusLabels) {
    const action = page.getByRole('button', {
      name: `購入状態を確認する頒布物を${label}に変更`,
    })
    await expect(action).toContainText(label)
  }

  const currentStatus = page.getByLabel('現在の状態: 未処理')
  await expect(currentStatus).toBeVisible()
  await expect(currentStatus).toContainText('○')
  await expect(currentStatus).toContainText('未処理')
})

test('処理中、保存成功、保存失敗の通知を文字で読み取れる', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as typeof window & {
      __e2eDelayTransaction?: boolean
      __e2eFailItemPut?: boolean
    }
    state.__e2eDelayTransaction = false
    state.__e2eFailItemPut = false

    const originalTransactionAddEventListener =
      IDBTransaction.prototype.addEventListener
    IDBTransaction.prototype.addEventListener = function (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) {
      if (type !== 'complete' || listener === null) {
        return originalTransactionAddEventListener.call(
          this,
          type,
          listener,
          options,
        )
      }

      const delayedListener: EventListener = (event) => {
        const invoke = () => {
          if (typeof listener === 'function') listener.call(this, event)
          else listener.handleEvent(event)
        }
        if (state.__e2eDelayTransaction) window.setTimeout(invoke, 400)
        else invoke()
      }
      return originalTransactionAddEventListener.call(
        this,
        type,
        delayedListener,
        options,
      )
    }

    const originalPut = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (
      value: unknown,
      key?: IDBValidKey,
    ) {
      if (state.__e2eFailItemPut && this.name === 'items') {
        throw new DOMException('E2Eで注入した保存失敗', 'UnknownError')
      }
      return key === undefined
        ? originalPut.call(this, value)
        : originalPut.call(this, value, key)
    }
  })

  await seedShoppingData(page)
  await page.goto(`/events/${eventId}/shop`)
  await expect(
    page.getByRole('heading', { name: '買い物モード' }),
  ).toBeVisible()

  await page.evaluate(() => {
    ;(window as typeof window & { __e2eDelayTransaction?: boolean })
      .__e2eDelayTransaction = true
  })
  await page
    .getByRole('button', {
      name: '購入状態を確認する頒布物を売り切れに変更',
    })
    .click()

  await expect(page.getByRole('status')).toContainText(
    '購入状態を保存しています。',
  )
  await expect(page.getByRole('status')).toContainText(
    '購入状態を保存しました。',
  )

  await page.evaluate(() => {
    const state = window as typeof window & {
      __e2eDelayTransaction?: boolean
      __e2eFailItemPut?: boolean
    }
    state.__e2eDelayTransaction = false
    state.__e2eFailItemPut = true
  })
  await page
    .getByRole('button', {
      name: '購入状態を確認する頒布物を見送りに変更',
    })
    .click()

  await expect(page.getByRole('alert')).toContainText('保存されていません。')
  await expect(page.getByRole('alert')).toContainText(
    '時間をおいてもう一度お試しください。',
  )
  await expect(page.getByLabel('現在の状態: 売り切れ')).toBeVisible()
  // 通知は10秒で自動的に消える仕様。上の検証は数秒以内に完了するため競合しない。
  // 失敗通知（alert）が消えることも確認する。
  await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 15_000 })
})

test('ヘッダーのアプリ名から44px以上のタップ領域でイベント一覧へ戻れる', async ({
  page,
}) => {
  await seedShoppingData(page)
  await page.goto(`/events/${eventId}/shop`)
  const link = page.getByRole('link', { name: '即売会ノート イベント一覧へ' })
  const box = await link.boundingBox()
  expect(box!.width).toBeGreaterThanOrEqual(44)
  expect(box!.height).toBeGreaterThanOrEqual(44)
  await link.click()
  await expect(page).toHaveURL(/\/events$/)
  await expect(link).toHaveAttribute('aria-current', 'page')
})

test('テーマ切り替えは44px以上で、選択が再読み込み後も維持され、横スクロールがない', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/events')
  const select = page.getByRole('combobox', { name: '表示テーマ' })
  const box = await select.boundingBox()
  expect(box!.width).toBeGreaterThanOrEqual(44)
  expect(box!.height).toBeGreaterThanOrEqual(44)
  await expect(select).toHaveValue('system')

  await select.selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expectNoHorizontalPageScroll(page)

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('combobox', { name: '表示テーマ' })).toHaveValue(
    'dark',
  )
  const background = await page.evaluate(
    () => getComputedStyle(document.querySelector('.app-shell')!).backgroundColor,
  )
  expect(background).toBe('rgb(15, 23, 42)')
})

for (const route of ['list', 'shop'] as const) {
  test(`サークル画像: ${route}画面でサムネイルから拡大でき、320pxでも44px以上・横スクロールなしで収まる`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await seedShoppingData(page, { withImages: true })
    await page.goto(`/events/${eventId}/${route}`)

    const trigger = page.getByRole('button', {
      name: 'アクセシビリティ確認サークルの画像を拡大',
    })
    await expect(trigger).toBeVisible()
    const triggerBox = await trigger.boundingBox()
    expect(triggerBox!.width).toBeGreaterThanOrEqual(44)
    expect(triggerBox!.height).toBeGreaterThanOrEqual(44)
    const thumbnail = trigger.locator('img')
    await expect(thumbnail).toBeVisible()
    const thumbnailBox = await thumbnail.boundingBox()
    expect(thumbnailBox!.width).toBeLessThanOrEqual(64)
    await expectNoHorizontalPageScroll(page)

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value
      }, theme)
      await trigger.click()
      const dialog = page.getByRole('dialog', {
        name: 'アクセシビリティ確認サークルの画像',
      })
      const largeImage = dialog.getByRole('img', {
        name: 'アクセシビリティ確認サークルの画像',
      })
      await expect(largeImage).toBeVisible()
      await expect
        .poll(() => largeImage.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBe(1600)
      const imageBox = await largeImage.boundingBox()
      expect(imageBox!.x).toBeGreaterThanOrEqual(0)
      expect(imageBox!.x + imageBox!.width).toBeLessThanOrEqual(320)
      expect(imageBox!.y + imageBox!.height).toBeLessThanOrEqual(640)
      await expectNoHorizontalPageScroll(page)

      const closeBox = await dialog.getByRole('button', { name: '閉じる' }).boundingBox()
      expect(closeBox!.height).toBeGreaterThanOrEqual(44)
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(trigger).toBeFocused()
    }
  })
}
