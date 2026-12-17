#!/usr/bin/env node
// Validates a design SVG and prints the scene or the errors.
// Usage: node src/check.mjs design.svg [--json] [--lang en] [--fonts path/to/fonts.json]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSvg } from './validate.mjs';
import { sceneToJSON } from './parse.mjs';
import { formatCheck } from './check-format.mjs';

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
  console.log(formatCheck(res, file, lang));
}
process.exit(res.ok ? 0 : 1);
