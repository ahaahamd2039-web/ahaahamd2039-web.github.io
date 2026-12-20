// GitHub Pages は存在しないパスに 404.html を返す。
// SPAの直接URLアクセス・再読み込みで index.html と同じ内容を返すため、ビルド後にコピーする。
// Service Worker の事前キャッシュ一覧は vite build 内で確定済みのため、404.html は含まれない。
import { copyFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const distDir = resolve(import.meta.dirname, '..', 'dist')
const source = resolve(distDir, 'index.html')

if (!existsSync(source)) {
  console.error('dist/index.html が見つかりません。先にビルドしてください。')
  process.exit(1)
}

copyFileSync(source, resolve(distDir, '404.html'))
console.log('dist/404.html を出力しました。')
