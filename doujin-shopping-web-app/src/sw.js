/* global self, caches, fetch */

const manifestEntries = self.__WB_MANIFEST
const cachePrefix = 'doujin-shopping-app-shell'
const offlineUrl = '/offline.html'
const appShellUrl = '/index.html'

function toAbsoluteUrl(url) {
  return new URL(url, self.location.origin).href
}

// manifestのリビジョンから短いキャッシュ版を作り、旧資産と分離する。
const cacheRevision = manifestEntries
  .map((entry) => entry.revision ?? entry.url)
  .join('|')
  .split('')
  .reduce((hash, character) => ((hash << 5) - hash + character.charCodeAt(0)) | 0, 0)
const shellCacheName = `${cachePrefix}-${Math.abs(cacheRevision)}`
const fallbackCacheName = `${cachePrefix}-offline-fallback`

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const fallbackCache = await caches.open(fallbackCacheName)
      await fallbackCache.add(toAbsoluteUrl(offlineUrl))

      const shellCache = await caches.open(shellCacheName)
      const assetUrls = [
        ...new Set(
          manifestEntries
            .map((entry) => toAbsoluteUrl(entry.url))
            .filter((url) => url !== toAbsoluteUrl(offlineUrl)),
        ),
      ]

      // 1資産の取得失敗でオフライン案内まで失わないよう、資産ごとに保存する。
      await Promise.allSettled(
        assetUrls.map(async (url) => {
          const response = await fetch(url, { cache: 'reload' })
          if (!response.ok) {
            throw new Error(`アプリ資産を取得できませんでした: ${response.status}`)
          }
          await shellCache.put(url, response)
        }),
      )
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys()
      await Promise.all(
        cacheNames
          .filter(
            (name) =>
              name.startsWith(cachePrefix) &&
              name !== shellCacheName &&
              name !== fallbackCacheName,
          )
          .map((name) => caches.delete(name)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    void self.skipWaiting()
  }
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return
  }

  if (event.request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          return await fetch(event.request)
        } catch {
          const appShell = await caches.match(toAbsoluteUrl(appShellUrl))
          if (appShell) {
            return appShell
          }

          const offlinePage = await caches.match(toAbsoluteUrl(offlineUrl))
          return (
            offlinePage ??
            new Response('オフラインでは起動準備を完了できません。', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          )
        }
      })(),
    )
    return
  }

  event.respondWith(
    (async () => {
      const cachedResponse =
        (await caches.match(event.request)) ??
        (await caches.match(toAbsoluteUrl(new URL(event.request.url).pathname)))
      return cachedResponse ?? fetch(event.request)
    })(),
  )
})
