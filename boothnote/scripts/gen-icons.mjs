import sharp from 'sharp';
import { readFileSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const svgPath = resolve(__dirname, '../src-tauri/icons/app-icon.svg');
const outDir  = resolve(__dirname, '../src-tauri/icons');
const svg = readFileSync(svgPath);

const sizes = [
  { file: '32x32.png',       size: 32  },
  { file: '128x128.png',     size: 128 },
  { file: '128x128@2x.png',  size: 256 },
];

for (const { file, size } of sizes) {
  await sharp(svg)
    .resize(size, size)
    .png()
    .toFile(resolve(outDir, file));
  console.log(`✓ ${file}`);
}

// icon.ico 用に 256px PNG を生成（Windows用）
await sharp(svg)
  .resize(256, 256)
  .png()
  .toFile(resolve(outDir, 'icon.png'));
console.log('✓ icon.png (256px, for ico)');

console.log('アイコン生成完了！');
