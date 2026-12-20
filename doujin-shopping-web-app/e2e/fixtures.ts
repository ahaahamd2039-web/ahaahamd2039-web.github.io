import { expect, test as base } from '@playwright/test'

export interface NetworkController {
  goOnline(): Promise<void>
  goOffline(): Promise<void>
  setOnline(online: boolean): Promise<void>
}

/** 各テストからオンライン・オフライン状態を明示的に切り替える。 */
export const test = base.extend<{ network: NetworkController }>({
  // 第2引数を `use` と命名するとReact Hooksの規則に誤検知されるため別名にする。
  network: async ({ context }, provideNetwork) => {
    const setOnline = async (online: boolean) => {
      await context.setOffline(!online)
    }

    await setOnline(true)
    await provideNetwork({
      goOnline: () => setOnline(true),
      goOffline: () => setOnline(false),
      setOnline,
    })
    await setOnline(true)
  },
})

export { expect }
