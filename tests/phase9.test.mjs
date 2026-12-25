// Fonts provided by the user (brand fonts): --fonts file.ttf or folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, FONTS_DIR } from './helpers.mjs';
import { readFontInfo } from '../src/font-file.mjs';
import { readPsdNoCanvas } from '../src/import-psd.mjs';

const MARQUE = join(ROOT, 'tests', 'fonts', 'MarqueTest-Bold.ttf');
const cli = process.env.DTP_CLI ? join(ROOT, process.env.DTP_CLI) : join(ROOT, 'src', 'cli.mjs'); // DTP_CLI=skill/design-to-psd/scripts/export.mjs : tests on the shipped bundle
const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300">
<g data-layer="Fond" data-type="background"><rect width="600" height="300" fill="#102A43"/></g>
<g data-layer="Slogan" data-type="text"><text x="300" y="170" text-anchor="middle" font-family="Marque Test" font-weight="700" font-size="60" fill="#F0B429">Ma marque</text></g>
</svg>`;

test('P9 lecture d’une police : les 25 polices embarquées sont reconnues exactement', () => {
  const meta = JSON.parse(readFileSync(join(FONTS_DIR, 'fonts.json'), 'utf8')).fonts;
  for (const f of meta) {
    const i = readFontInfo(new Uint8Array(readFileSync(join(FONTS_DIR, f.file))));
    assert.deepEqual([i.family, i.weight, i.style, i.postscript], [f.family, f.weight, f.style, f.postscript], f.file);
  }
  assert.deepEqual(readFontInfo(new Uint8Array(readFileSync(MARQUE))).postscript, 'MarqueTest-Bold');
});

test('P9 sans la police : refus clair qui propose --fonts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'd2p-f-'));
  writeFileSync(join(dir, 'm.svg'), SVG);
  const r = run([join(dir, 'm.svg'), '--psd', '--out', join(dir, 'o')]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Marque Test.*--fonts/s);
});

test('P9 avec --fonts : PSD avec la police de marque et rapport qui la signale', () => {
  const dir = mkdtempSync(join(tmpdir(), 'd2p-f-'));
  writeFileSync(join(dir, 'm.svg'), SVG);
  const r = run([join(dir, 'm.svg'), '--psd', '--fonts', join(ROOT, 'tests', 'fonts'), '--out', join(dir, 'o')]);
  assert.equal(r.status, 0, r.stderr);
  const psd = readPsdNoCanvas(readFileSync(join(dir, 'o', 'm.psd')));
  assert.equal(psd.children[1].text.style.font.name, 'MarqueTest-Bold');
  const md = readFileSync(join(dir, 'o', 'rapport.md'), 'utf8');
  assert.match(md, /Marque Test.*fournie/);
});

test('P9 fichier qui n’est pas une police : avertissement, pas de plantage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'd2p-f-'));
  writeFileSync(join(dir, 'm.svg'), SVG.replace('Marque Test', 'Montserrat'));
  writeFileSync(join(dir, 'faux.ttf'), 'pas une police');
  writeFileSync(join(dir, 'web.woff2'), 'wOF2xxxx');
  const r = run([join(dir, 'm.svg'), '--fonts', join(dir, 'faux.ttf'), '--fonts', join(dir, 'web.woff2'), '--out', join(dir, 'o')]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /faux\.ttf n’est pas une police lisible/);
  assert.match(r.stdout, /web\.woff2 n’est pas un fichier \.ttf/);
});

test('P9 sens inverse : un PSD qui utilise la police fournie la garde', () => {
  const dir = mkdtempSync(join(tmpdir(), 'd2p-f-'));
  writeFileSync(join(dir, 'm.svg'), SVG);
  run([join(dir, 'm.svg'), '--psd', '--fonts', MARQUE, '--out', join(dir, 'o')]);
  const r = run(['import', join(dir, 'o', 'm.psd'), '--fonts', MARQUE, '--out', join(dir, 'i')]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(readFileSync(join(dir, 'i', 'm.svg'), 'utf8'), /font-family="Marque Test"/);
  assert.ok(!/FONT_REPLACED|remplacée/.test(r.stdout));
});
