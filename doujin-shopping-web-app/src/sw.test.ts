import { describe, expect, it } from 'vitest'

import serviceWorkerSource from './sw.js?raw'

describe('Service Worker更新処理', () => {
  it('アプリ資産だけを更新しIndexedDBへアクセスしない', () => {
    expect(serviceWorkerSource).not.toMatch(/indexedDB/i)
    expect(serviceWorkerSource).not.toContain('doujin-shopping-db')
    expect(serviceWorkerSource).not.toMatch(/deleteDatabase/i)
  })
})
