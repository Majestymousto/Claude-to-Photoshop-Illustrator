// P10 — Fidélité (crénage) et import de PDF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, setupRenderer } from './helpers.mjs';
import { renderSvgText, kerningAttrToStyle } from '../src/render.mjs';
import { readPsdNoCanvas } from '../src/import-psd.mjs';
import { PNG } from 'pngjs';
const decodePng = (buf) => { const p = PNG.sync.read(buf); return { width: p.width, height: p.height, pixels: p.data }; };

const cli = process.env.DTP_CLI ? join(ROOT, process.env.DTP_CLI) : join(ROOT, 'src', 'cli.mjs'); // DTP_CLI=skill/design-to-psd/scripts/export.mjs : tests on the shipped bundle
const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const PDF = (n) => join(ROOT, 'tests', 'pdf', `${n}.pdf`);
const tmp = () => mkdtempSync(join(tmpdir(), 'p10-'));
const REF = 'Dec 17, 2026–Jan 17, 2027';

function inkWidth({ width, height, pixels }) {
  let l = width, r = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (pixels[(y * width + x) * 4 + 3] > 127) { if (x < l) l = x; if (x > r) r = x; }
  return r - l;
}
const one = (textAttrs, gAttrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="50" viewBox="0 0 320 50"><g ${gAttrs}><text x="10" y="32" font-family="Inter" font-size="18.75" fill="#000" ${textAttrs}>${REF}</text></g></svg>`;

test('P10 font-kerning : largeurs de référence 228 px (crénage) et 233 px (sans), toutes les écritures', async () => {
  await setupRenderer();
  const w = (t, g) => inkWidth(renderSvgText(one(t, g), 1));
  assert.ok(Math.abs(w('') - 228) <= 1, `défaut ${w('')}`);
  assert.ok(Math.abs(w('font-kerning="auto"') - 228) <= 1);
  assert.ok(Math.abs(w('font-kerning="normal"') - 228) <= 1);
  for (const [t, g] of [['style="font-kerning:none"', ''], ['font-kerning="none"', ''], ['', 'font-kerning="none"'], ['', 'style="font-kerning:none"']]) {
    assert.ok(Math.abs(w(t, g) - 233) <= 1, `${t}${g} → ${w(t, g)}`);
  }
});

test('P10 kerningAttrToStyle : attribut converti en style, le style existant gagne', () => {
  assert.equal(kerningAttrToStyle('<text font-kerning="none" x="1">'), '<text x="1" style="font-kerning:none">');
  assert.equal(kerningAttrToStyle('<g font-kerning="none" style="fill:red">'), '<g style="fill:red;font-kerning:none">');
  assert.match(kerningAttrToStyle('<text font-kerning="none" style="font-kerning:normal">'), /style="font-kerning:normal"/);
});

test('P10 font-kerning dans le PSD (autoKerning, kerning 0) et retour à l’import', () => {
  const dir = tmp();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160" viewBox="0 0 400 160">
<g data-layer="Fond" data-type="background"><rect width="400" height="160" fill="#FFFFFF"/></g>
<g data-layer="Avec" data-type="text"><text x="10" y="40" font-family="Inter" font-size="18.75" fill="#000">${REF}</text></g>
<g data-layer="Sans" data-type="text" font-kerning="none"><text x="10" y="80" font-family="Inter" font-size="18.75" fill="#000">${REF}</text></g>
<g data-layer="Sans style" data-type="text"><text x="10" y="120" font-family="Inter" font-weight="700" font-size="18.75" fill="#000" style="font-kerning:none">${REF}</text></g>
</svg>`;
  writeFileSync(join(dir, 'k.svg'), svg);
  assert.equal(run(['check', join(dir, 'k.svg')]).status, 0);
  const r = run([join(dir, 'k.svg'), '--psd', '--out', join(dir, 'o')]);
  assert.equal(r.status, 0, r.stderr);
  const psd = readPsdNoCanvas(readFileSync(join(dir, 'o', 'k.psd')));
  const st = Object.fromEntries(psd.children.filter((l) => l.text).map((l) => [l.name, l.text.style]));
  assert.equal(st.Avec.autoKerning, true);
  assert.equal(st.Sans.autoKerning, false); assert.equal(st.Sans.kerning ?? 0, 0);
  assert.equal(st['Sans style'].autoKerning, false);
  assert.equal(st['Sans style'].font.name, 'Inter-Bold');
  const i = run(['import', join(dir, 'o', 'k.psd'), '--out', join(dir, 'i')]);
  assert.equal(i.status, 0, i.stdout);
  const back = readFileSync(join(dir, 'i', 'k.svg'), 'utf8');
  assert.equal((back.match(/font-kerning:none/g) || []).length, 2);
});

// ---------- PDF ----------
const LINES = ['Rapport annuel 2026', 'Résumé', REF, 'Chiffre d’affaires : 1 250 000 FCFA', 'Clients servis : 3 400', 'Colonne droite', 'Deuxième ligne'];
const texts = (svg) => [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1].replace(/&amp;/g, '&'));

/** Ink box of each text: original vs preview, inside the region of the line. */
function maxShift(orig, prev, svg) {
  const T = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)</g)].filter((m) => !/rotate/.test(m[0])).map((m) => ({ x: +m[1], y: +m[2], s: +m[3] }));
  const lum = (img, x, y) => { const i = (y * img.width + x) * 4; return 0.299 * img.pixels[i] + 0.587 * img.pixels[i + 1] + 0.114 * img.pixels[i + 2]; };
  let worst = 0;
  for (const t of T) {
    const right = Math.min(orig.width, ...T.filter((u) => Math.abs(u.y - t.y) < 1 && u.x > t.x + 1).map((u) => u.x - 2));
    const x0 = Math.floor(t.x - 2), y0 = Math.floor(t.y - 1.1 * t.s), y1 = Math.floor(t.y + 0.35 * t.s);
    const bg = lum(orig, x0, y0);
    const box = (img) => {
      let c = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < right; x++) c = Math.max(c, Math.abs(lum(img, x, y) - bg));
      let l = 1e9, r = -1, tp = 1e9, b = -1;
      for (let y = y0; y < y1; y++) for (let x = x0; x < right; x++) if (Math.abs(lum(img, x, y) - bg) > c / 2) { l = Math.min(l, x); r = Math.max(r, x); tp = Math.min(tp, y); b = Math.max(b, y); }
      return [l, tp, r, b];
    };
    const a = box(orig), p = box(prev);
    worst = Math.max(worst, ...a.map((v, i) => Math.abs(v - p[i])));
  }
  return worst;
}

test('P10 PDF natif : textes identiques, positions à 1 px près, check et export PSD sans retouche', () => {
  for (const dpi of ['72', '150']) {
    const dir = tmp();
    const r = run(['import', PDF('natif'), '--dpi', dpi, '--out', dir]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const svg = readFileSync(join(dir, 'natif.svg'), 'utf8');
    assert.deepEqual(texts(svg), LINES);
    const orig = decodePng(readFileSync(join(dir, 'natif-original.png')));
    const prev = decodePng(readFileSync(join(dir, 'natif-apercu.png')));
    assert.equal(orig.width, Math.round(595.28 * +dpi / 72));
    assert.ok(maxShift(orig, prev, svg) <= 1, `décalage ${maxShift(orig, prev, svg)} px à ${dpi} dpi`);
    assert.match(svg, /font-family="Inter" font-size="[\d.]+" font-weight="700"/);
    assert.match(svg, /data-layer="Filet 1" data-type="shape"><rect /);
    assert.equal(run(['check', join(dir, 'natif.svg')]).status, 0);
    const e = run([join(dir, 'natif.svg'), '--psd', '--out', join(dir, 'psd')]);
    assert.equal(e.status, 0, e.stderr);
    const psd = readPsdNoCanvas(readFileSync(join(dir, 'psd', 'natif.psd')));
    assert.equal(psd.children.filter((l) => l.text).length, 7);
    const rep = readFileSync(join(dir, 'import-rapport.md'), 'utf8');
    assert.match(rep, /Page 1 sur 1/);
  }
});

test('P10 PDF de plusieurs pages : --page, nombre de pages, page hors limites', () => {
  const dir = tmp();
  const r = run(['import', PDF('multi'), '--page', '3', '--out', dir]);
  assert.equal(r.status, 0);
  assert.ok(texts(readFileSync(join(dir, 'multi.svg'), 'utf8')).includes('Page trois'));
  assert.match(readFileSync(join(dir, 'import-rapport.md'), 'utf8'), /Page 3 sur 3/);
  const bad = run(['import', PDF('multi'), '--page', '9', '--out', tmp()]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /ce PDF a 3 page/);
});

test('P10 PDF pivoté : orientation affichée, textes et check', () => {
  const dir = tmp();
  assert.equal(run(['import', PDF('pivote'), '--out', dir]).status, 0);
  const svg = readFileSync(join(dir, 'pivote.svg'), 'utf8');
  assert.match(svg, /width="842" height="595"/);
  assert.deepEqual(texts(svg), LINES);
  assert.equal(run(['check', join(dir, 'pivote.svg')]).status, 0);
  const o = decodePng(readFileSync(join(dir, 'pivote-original.png'))), p = decodePng(readFileSync(join(dir, 'pivote-apercu.png')));
  let diff = 0;
  for (let i = 0; i < o.pixels.length; i += 4) if (Math.max(...[0, 1, 2].map((k) => Math.abs(o.pixels[i + k] - p.pixels[i + k]))) > 64) diff++;
  assert.ok(diff / (o.width * o.height) < 0.01, `${(100 * diff / (o.width * o.height)).toFixed(2)} % de pixels différents`);
});

test('P10 PDF scanné : seulement l’original, renvoi vers la méthode de reproduction', () => {
  const dir = tmp();
  const r = run(['import', PDF('scan'), '--out', dir]);
  assert.equal(r.status, 0);
  assert.ok(existsSync(join(dir, 'scan-original.png')));
  assert.ok(!existsSync(join(dir, 'scan.svg')));
  assert.match(readFileSync(join(dir, 'import-rapport.md'), 'utf8'), /PDF scanné.*reproduire une image existante/);
});

test('P10 PDF protégé : message clair, rien de produit', () => {
  const dir = join(tmp(), 'o');
  const r = run(['import', PDF('protege'), '--out', dir]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /protégé par un mot de passe/);
  assert.ok(!existsSync(join(dir, 'protege.svg')));
});

test('P10 Inter 400, 500, 600, 700 : bon fichier dans l’aperçu, bon nom PostScript dans le PSD, conservés à l’import', () => {
  const dir = tmp();
  const W = [400, 500, 600, 700];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="420" viewBox="0 0 900 420">
<g data-layer="Fond" data-type="background"><rect width="900" height="420" fill="#FFFFFF"/></g>
${W.map((w, i) => `<g data-layer="Inter ${w}" data-type="text"><text x="10" y="${40 + i * 50}" font-family="Inter" font-weight="${w}" font-size="18.75" fill="#000">${REF}</text></g>
<g data-layer="Inter ${w} sans crénage" data-type="text"><text x="450" y="${40 + i * 50}" font-family="Inter" font-weight="${w}" font-size="18.75" fill="#000" font-kerning="none">${REF}</text></g>`).join('\n')}
</svg>`;
  writeFileSync(join(dir, 'w.svg'), svg);
  assert.equal(run(['check', join(dir, 'w.svg')]).status, 0);
  const r = run([join(dir, 'w.svg'), '--psd', '--out', join(dir, 'o')]);
  assert.equal(r.status, 0, r.stderr);
  const psd = readPsdNoCanvas(readFileSync(join(dir, 'o', 'w.psd')));
  const ps = Object.fromEntries(psd.children.filter((l) => l.text).map((l) => [l.name, [l.text.style.font.name, l.text.style.autoKerning]]));
  const NAME = { 400: 'Inter-Regular', 500: 'Inter-Medium', 600: 'Inter-SemiBold', 700: 'Inter-Bold' };
  for (const w of W) {
    assert.deepEqual(ps[`Inter ${w}`], [NAME[w], true]);
    assert.deepEqual(ps[`Inter ${w} sans crénage`], [NAME[w], false]);
  }
  // Preview: each weight is a different file (ink widths strictly increase with the weight).
  const widths = W.map((w) => inkWidth(renderSvgText(one(`font-weight="${w}"`), 1)));
  for (let i = 1; i < 4; i++) assert.ok(widths[i] > widths[i - 1], widths.join(' < '));
  const i = run(['import', join(dir, 'o', 'w.psd'), '--out', join(dir, 'i')]);
  assert.equal(i.status, 0);
  const back = readFileSync(join(dir, 'i', 'w.svg'), 'utf8');
  for (const w of [500, 600, 700]) assert.equal((back.match(new RegExp(`font-family="Inter"[^>]*font-weight="${w}"`, 'g')) || []).length, 2, `poids ${w}`);
  assert.equal((back.match(/font-kerning:none/g) || []).length, 4);
});
