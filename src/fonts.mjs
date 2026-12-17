// T2.1 — Embedded fonts: list, buffers for resvg, lookup for the validator and the PSD writer.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Loads fonts.json and the font files from a fonts directory. */
export function loadFonts(fontsDir, { withBuffers = true } = {}) {
  const meta = JSON.parse(readFileSync(join(fontsDir, 'fonts.json'), 'utf8'));
  const list = meta.fonts;
  const buffers = withBuffers ? list.map((f) => new Uint8Array(readFileSync(join(fontsDir, f.file)))) : [];
  return { list, buffers, dir: fontsDir };
}

/** Distinct families with their download links, for the report (EF-17). */
export function usedFamilies(list, postscriptNames) {
  const set = new Set(postscriptNames);
  const out = new Map();
  for (const f of list) {
    if (!set.has(f.postscript)) continue;
    if (!out.has(f.family)) out.set(f.family, { family: f.family, download: f.download, faces: [] });
    out.get(f.family).faces.push(f.postscript);
  }
  return [...out.values()];
}
