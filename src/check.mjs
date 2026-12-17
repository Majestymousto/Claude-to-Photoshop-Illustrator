#!/usr/bin/env node
// Validates a design SVG and prints the scene or the errors.
// Usage: node src/check.mjs design.svg [--json] [--lang en] [--fonts path/to/fonts.json]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSvg } from './validate.mjs';
import { flattenLayers, sceneToJSON } from './parse.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.match(/^--(lang|fonts)$/));
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
if (!file) { console.error('Usage: node src/check.mjs design.svg [--json] [--lang fr|en] [--fonts fonts.json]'); process.exit(2); }
const here = dirname(fileURLToPath(import.meta.url));
const fontsPath = opt('fonts', join(here, '..', 'skill', 'design-to-psd', 'fonts', 'fonts.json'));
const fonts = JSON.parse(readFileSync(fontsPath, 'utf8')).fonts;
const lang = opt('lang', 'fr');
const res = validateSvg(readFileSync(file, 'utf8'), { fonts, lang });

if (args.includes('--json')) {
  console.log(JSON.stringify({ ok: res.ok, errors: res.errors, warnings: res.warnings, scene: res.scene && sceneToJSON(res.scene) }, null, 2));
} else {
  const T = lang === 'en' ? { ok: 'Valid', ko: 'Invalid', e: 'Errors', w: 'Warnings', l: 'Layers' } : { ok: 'Valide', ko: 'Invalide', e: 'Erreurs', w: 'Avertissements', l: 'Calques' };
  console.log(`${res.ok ? '✔ ' + T.ok : '✘ ' + T.ko} — ${file}`);
  if (res.errors.length) { console.log(`\n${T.e} (${res.errors.length}) :`); res.errors.forEach((e) => console.log(`  • [${e.code}] ${e.message}`)); }
  if (res.warnings.length) { console.log(`\n${T.w} (${res.warnings.length}) :`); res.warnings.forEach((e) => console.log(`  • [${e.code}] ${e.message}`)); }
  if (res.scene) {
    console.log(`\n${T.l} (${res.scene.mode}, ${res.scene.width}×${res.scene.height}) :`);
    const print = (layers, depth) => layers.forEach((l) => {
      const extra = l.text ? ` « ${l.text.content.replace(/\n/g, ' / ')} » ${l.text.fontFamily ?? '?'} ${l.text.fontWeight} ${l.text.fontSize}px` : l.shape?.vectorCandidate ? ' (forme vectorielle)' : '';
      console.log(`  ${'  '.repeat(depth)}- ${l.name} [${l.type}]${extra}${l.effects?.length ? ' {' + l.effects.join(', ') + '}' : ''}`);
      if (l.children) print(l.children, depth + 1);
    });
    print(res.scene.layers, 0);
  }
}
process.exit(res.ok ? 0 : 1);
