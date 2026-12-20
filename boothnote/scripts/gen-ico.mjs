import pngToIco from 'png-to-ico';
import { writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconDir = resolve(__dirname, '../src-tauri/icons');

const buf = await pngToIco(resolve(iconDir, 'icon.png'));
writeFileSync(resolve(iconDir, 'icon.ico'), buf);
console.log('✓ icon.ico 生成完了');
