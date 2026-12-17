import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, FONTS_DIR } from './helpers.mjs';
import { validateSvg } from '../src/validate.mjs';
import { loadFonts } from '../src/fonts.mjs';

const SKILL = join(ROOT, 'skill', 'design-to-psd');
const md = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
const front = Object.fromEntries(md.split('---')[1].trim().split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));

test('P6 SKILL.md : nom et description conformes', () => {
  assert.equal(front.name, 'design-to-psd');
  assert.ok(!/claude|anthropic/i.test(front.name));
  assert.ok(front.description.length > 50 && front.description.length <= 1024);
  assert.match(front.description, /not affiliated/i);
});

test('P6 SKILL.md : chaque fichier cité existe', () => {
  for (const f of ['reference/convention-svg.md', 'reference/polices.md', 'reference/limites.md', 'scripts/export.mjs', 'scripts/calques-illustrator.jsx', 'scripts/resvg.wasm', 'fonts/fonts.json']) {
    assert.ok(existsSync(join(SKILL, f)), f);
    if (f.startsWith('reference/')) assert.ok(md.includes(f.replace('reference/', '')), `SKILL.md cite ${f}`);
  }
});

const fonts = loadFonts(FONTS_DIR, { withBuffers: false }).list;
const examples = readdirSync(join(ROOT, 'examples')).filter((f) => f.endsWith('.svg'));
test('P6 corpus : 10 designs', () => assert.equal(examples.length, 10));
for (const f of examples) {
  test(`P6 corpus ${f} : valide, sans avertissement, identique dans le skill`, () => {
    const svg = readFileSync(join(ROOT, 'examples', f), 'utf8');
    const r = validateSvg(svg, { fonts });
    assert.ok(r.ok, JSON.stringify(r.errors));
    assert.equal(r.warnings.length, 0, JSON.stringify(r.warnings));
    assert.equal(readFileSync(join(SKILL, 'examples', f), 'utf8'), svg);
  });
}

test('P6 taille du skill : moins de 30 Mo', () => {
  const size = (d) => readdirSync(d).reduce((s, f) => { const p = join(d, f); const st = statSync(p); return s + (st.isDirectory() ? size(p) : st.size); }, 0);
  assert.ok(size(SKILL) < 30 * 1024 * 1024);
});
