// 画像ファイルを data URL（base64）に変換する
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// data URL の画像を縮小して再エンコードする（DB肥大化を防ぐ）。
// 長辺を maxSize に収め、JPEG品質 quality で出力する。
export function shrinkDataUrl(dataUrl: string, maxSize = 1600, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      const scale = Math.min(1, maxSize / Math.max(width, height));
      width = Math.round(width * scale);
      height = Math.round(height * scale);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) { resolve(dataUrl); return; }
      ctx.drawImage(img, 0, 0, width, height);

      // 透過PNGはそのまま、それ以外はJPEGで圧縮
      const isPng = dataUrl.startsWith('data:image/png');
      const out = isPng
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/jpeg', quality);
      resolve(out);
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

// 画像から代表的な配色を抽出する（簡易版）。
// ピクセルをサンプリングし、色空間を粗い格子に量子化して
// 出現頻度の高い順に count 色を hex で返す。
export function extractPalette(dataUrl: string, count = 5): Promise<string[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = 64; // 小さく描いて十分
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) { resolve([]); return; }
      ctx.drawImage(img, 0, 0, size, size);

      let data: Uint8ClampedArray;
      try {
        data = ctx.getImageData(0, 0, size, size).data;
      } catch {
        resolve([]);
        return;
      }

      const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
      const step = 32; // 量子化の粗さ
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 125) continue; // 透明はスキップ
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const key = `${Math.round(r / step)}-${Math.round(g / step)}-${Math.round(b / step)}`;
        const cur = buckets.get(key);
        if (cur) {
          cur.r += r; cur.g += g; cur.b += b; cur.n++;
        } else {
          buckets.set(key, { r, g, b, n: 1 });
        }
      }

      const sorted = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, count);
      const toHex = (v: number) => Math.round(v).toString(16).padStart(2, '0');
      const colors = sorted.map(c =>
        `#${toHex(c.r / c.n)}${toHex(c.g / c.n)}${toHex(c.b / c.n)}`
      );
      resolve(colors);
    };
    img.onerror = () => resolve([]);
    img.src = dataUrl;
  });
}
