// Test helpers: load renderer with embedded fonts, composite layers back together.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadFonts } from '../src/fonts.mjs';
import { initRenderer } from '../src/render.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, '..');
export const FONTS_DIR = join(ROOT, 'skill', 'design-to-psd', 'fonts');
const require = createRequire(import.meta.url);

export async function setupRenderer() {
  const fonts = loadFonts(FONTS_DIR);
  await initRenderer(readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')), fonts.buffers);
  return fonts;
}

/** Normal "over" compositing of cropped layers onto a W×H canvas (straight RGBA). */
export function composite(width, height, parts) {
  const out = new Float64Array(width * height * 4);
  for (const { left, top, imageData, opacity = 1 } of parts) {
    const { width: w, height: h, data } = imageData;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = left + x, Y = top + y;
      if (X < 0 || Y < 0 || X >= width || Y >= height) continue;
      const s = (y * w + x) * 4, d = (Y * width + X) * 4;
      const a = (data[s + 3] / 255) * opacity;
      if (!a) continue;
      const da = out[d + 3];
      const oa = a + da * (1 - a);
      for (let k = 0; k < 3; k++) out[d + k] = (data[s + k] * a + out[d + k] * da * (1 - a)) / oa;
      out[d + 3] = oa;
    }
  }
  const px = new Uint8Array(width * height * 4);
  for (let i = 0; i < px.length; i += 4) { px[i] = out[i]; px[i + 1] = out[i + 1]; px[i + 2] = out[i + 2]; px[i + 3] = Math.round(out[i + 3] * 255); }
  return px;
}

/** Share of pixels whose colour differs by more than `tol` on any channel. */
export function diffRatio(a, b, tol = 8) {
  let bad = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) > tol || Math.abs(a[i + 1] - b[i + 1]) > tol || Math.abs(a[i + 2] - b[i + 2]) > tol || Math.abs(a[i + 3] - b[i + 3]) > tol) bad++;
  }
  return bad / (a.length / 4);
}
