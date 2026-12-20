// 自作SVGアイコンからPNGを生成する（新規依存なし。既存devDependenciesのPlaywright Chromiumを使用）。
// 実行: node scripts/gen-icons.mjs
// iOSのapple-touch-iconはSVGが使えないため、角丸なし・全面塗りのPNG（180×180）を出力する。
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'

const publicDir = resolve(import.meta.dirname, '..', 'public')

const targets = [
  { source: 'icons/app-icon-192.svg', output: 'icons/app-icon-192.png', size: 192 },
  { source: 'icons/app-icon-512.svg', output: 'icons/app-icon-512.png', size: 512 },
  { source: 'icons/app-icon-maskable.svg', output: 'icons/app-icon-maskable-512.png', size: 512 },
  { source: 'icons/app-icon-maskable.svg', output: 'apple-touch-icon.png', size: 180 },
]

const browser = await chromium.launch()
try {
  for (const target of targets) {
    const svg = readFileSync(resolve(publicDir, target.source), 'utf8')
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
    const page = await browser.newPage({
      viewport: { width: target.size, height: target.size },
    })
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}img{display:block;width:${target.size}px;height:${target.size}px}</style><img src="${dataUrl}" alt="">`,
    )
    await page.locator('img').evaluate((img) => img.decode())
    const png = await page.screenshot({ omitBackground: true })
    writeFileSync(resolve(publicDir, target.output), png)
    await page.close()
    console.log(`${target.output} を出力しました（${target.size}×${target.size}）。`)
  }
} finally {
  await browser.close()
}
