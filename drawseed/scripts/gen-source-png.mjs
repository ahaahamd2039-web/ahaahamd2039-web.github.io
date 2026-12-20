import sharp from 'sharp';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// app-icon.svg から tauri icon コマンドの入力となる高解像度 PNG を書き出す。
// 生成後は `tauri icon src-tauri/icons/source-1024.png` で各サイズへ展開する。
// （npm run gen:icons でまとめて実行可能）
const __dirname = dirname(fileURLToPath(import.meta.url));
const svgPath = resolve(__dirname, '../src-tauri/icons/app-icon.svg');
const outPath = resolve(__dirname, '../src-tauri/icons/source-1024.png');
const svg = readFileSync(svgPath);

await sharp(svg, { density: 384 })
  .resize(1024, 1024)
  .png()
  .toFile(outPath);

console.log('✓ source-1024.png 生成完了（tauri icon の入力用）');
