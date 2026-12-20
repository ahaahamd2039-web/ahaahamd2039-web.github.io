import sharp from 'sharp';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const svgPath = resolve(__dirname, '../src-tauri/icons/app-icon.svg');
const outDir  = resolve(__dirname, '../src-tauri/icons');
const svg = readFileSync(svgPath);

const sizes = [
  { file: '32x32.png',              size: 32  },
  { file: '128x128.png',            size: 128 },
  { file: '128x128@2x.png',         size: 256 },
  { file: 'icon.png',               size: 256 },
  { file: 'Square30x30Logo.png',    size: 30  },
  { file: 'Square44x44Logo.png',    size: 44  },
  { file: 'Square71x71Logo.png',    size: 71  },
  { file: 'Square89x89Logo.png',    size: 89  },
  { file: 'Square107x107Logo.png',  size: 107 },
  { file: 'Square142x142Logo.png',  size: 142 },
  { file: 'Square150x150Logo.png',  size: 150 },
  { file: 'Square284x284Logo.png',  size: 284 },
  { file: 'Square310x310Logo.png',  size: 310 },
  { file: 'StoreLogo.png',          size: 50  },
];

for (const { file, size } of sizes) {
  await sharp(svg).resize(size, size).png().toFile(resolve(outDir, file));
  console.log(`✓ ${file}`);
}
console.log('全アイコン生成完了！');
