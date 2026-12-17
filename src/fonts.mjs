// T2.1 — Embedded fonts: list, buffers for resvg, lookup for the validator and the PSD writer.
import { readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { readdirSync, statSync } from 'node:fs';
import { readFontInfo } from './font-file.mjs';

/** Loads fonts.json and the font files from a fonts directory. */
export function loadFonts(fontsDir, { withBuffers = true } = {}) {
  const meta = JSON.parse(readFileSync(join(fontsDir, 'fonts.json'), 'utf8'));
  const list = meta.fonts;
  const buffers = withBuffers ? list.map((f) => new Uint8Array(readFileSync(join(fontsDir, f.file)))) : [];
  return { list, buffers, dir: fontsDir, withBuffers };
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

/**
 * Adds fonts the user provides (files or folders of .ttf/.otf) to a loaded font set.
 * Returns { added: [...faces], problems: [{ file, code }] }. A user font with the same PostScript
 * name as an embedded one replaces it.
 */
export function addUserFonts(fontSet, paths = []) {
  const files = [];
  for (const p of paths) {
    const st = statSync(p);
    if (st.isDirectory()) for (const f of readdirSync(p)) { if (/\.(ttf|otf)$/i.test(f)) files.push(join(p, f)); }
    else files.push(p);
  }
  const added = [], problems = [];
  for (const file of files) {
    if (!/\.(ttf|otf)$/i.test(extname(file))) { problems.push({ file, code: 'FONT_FILE_TYPE' }); continue; }
    let info, bytes;
    try { bytes = new Uint8Array(readFileSync(file)); info = readFontInfo(bytes); }
    catch (e) { problems.push({ file, code: e.message === 'WOFF_UNSUPPORTED' ? 'FONT_FILE_WOFF' : e.message === 'TTC_UNSUPPORTED' ? 'FONT_FILE_TTC' : 'FONT_FILE_BAD' }); continue; }
    const face = { ...info, file, category: 'user', license: 'fournie', download: null, user: true };
    const i = fontSet.list.findIndex((f) => f.postscript === face.postscript);
    if (i >= 0) { fontSet.list.splice(i, 1, face); if (fontSet.withBuffers) fontSet.buffers.splice(i, 1, bytes); }
    else { fontSet.list.push(face); if (fontSet.withBuffers) fontSet.buffers.push(bytes); }
    added.push(face);
  }
  return { added, problems };
}
