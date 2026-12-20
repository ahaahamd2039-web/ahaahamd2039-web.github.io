import { expect, test } from './fixtures'

test('スマートフォン表示と通信状態の切り替えを利用できる', async ({
  page,
  network,
}) => {
  await page.goto('/events')

  expect(page.viewportSize()).toEqual({ width: 390, height: 844 })
  expect(
    await page.evaluate(() => 'serviceWorker' in navigator),
  ).toBe(true)

  await network.goOffline()
  await expect
    .poll(() => page.evaluate(() => navigator.onLine))
    .toBe(false)

  await network.goOnline()
  await expect
    .poll(() => page.evaluate(() => navigator.onLine))
    .toBe(true)
})
