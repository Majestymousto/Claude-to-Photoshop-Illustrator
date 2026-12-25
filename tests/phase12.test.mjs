// P12 — Corrections : import PDF (taille, graisse, images, data-dpi), taille réelle du PSD, fond perdu, pages écran.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { ROOT } from './helpers.mjs';
import { readPsdNoCanvas } from '../src/import-psd.mjs';

const cli = process.env.DTP_CLI ? join(ROOT, process.env.DTP_CLI) : join(ROOT, 'src', 'cli.mjs');
const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const tmp = () => mkdtempSync(join(tmpdir(), 'p12-'));
const RT = join(ROOT, 'tests', 'svg', 'pdf', 'aller-retour.svg');
const FACTURE = join(ROOT, 'tests', 'pdf', 'facture.pdf');

/** <text> elements: { x, y, size, weight, family, text }. */
const texts = (svg) => [...svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)].map((m) => {
  const a = (n) => (new RegExp(`${n}="([^"]*)"`).exec(m[1]) || [])[1];
  return { size: +a('font-size'), weight: +(a('font-weight') || 400), family: a('font-family'), text: m[2].replace(/&amp;/g, '&') };
});
const images = (svg) => [...svg.matchAll(/<image x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"[^>]*href="data:image\/png;base64,([^"]+)"/g)]
  .map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4], png: PNG.sync.read(Buffer.from(m[5], 'base64')) }));
const mediaPt = (buf) => { const m = /\/MediaBox \[([^\]]+)\]/.exec(buf.toString('latin1')); const v = m[1].trim().split(/\s+/).map(Number); return [v[2] - v[0], v[3] - v[1]]; };

test('P12 aller-retour SVG → PDF → SVG (data-dpi 150) : tailles à 0,1 px, graisses, textes, image et data-dpi identiques', () => {
  const dir = tmp();
  assert.equal(run([RT, '--pdf', '--out', dir]).status, 0);
  const r = run(['import', join(dir, 'aller-retour.pdf'), '--dpi', '150', '--out', join(dir, 'i')]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const a = readFileSync(RT, 'utf8'), b = readFileSync(join(dir, 'i', 'aller-retour.svg'), 'utf8');
  assert.match(b, /<svg [^>]*width="1240" height="1754"[^>]*data-dpi="150"/);
  const ta = texts(a), tb = texts(b);
  assert.equal(tb.length, ta.length);
  ta.forEach((t, i) => {
    assert.equal(tb[i].text, t.text);
    assert.equal(tb[i].family, t.family);
    assert.equal(tb[i].weight, t.weight, t.text);
    assert.ok(Math.abs(tb[i].size - t.size) <= 0.1, `${t.text} : ${tb[i].size} au lieu de ${t.size}`);
  });
  const [img] = images(b);
  assert.deepEqual([img.png.width, img.png.height], [337, 337]);
  for (const [k, v] of [['x', 451], ['y', 800], ['w', 337], ['h', 337]]) assert.ok(Math.abs(img[k] - v) <= 0.1, `${k} ${img[k]}`);
  assert.equal(img.png.data[3], 0); // transparent corner kept
  assert.doesNotMatch(readFileSync(join(dir, 'i', 'import-rapport.md'), 'utf8'), /remplacée/);
  // The imported SVG exports again to a PDF of the same page size.
  assert.equal(run([join(dir, 'i', 'aller-retour.svg'), '--pdf', '--out', join(dir, 'e')]).status, 0);
  const p1 = mediaPt(readFileSync(join(dir, 'aller-retour.pdf'))), p2 = mediaPt(readFileSync(join(dir, 'e', 'aller-retour.pdf')));
  assert.ok(Math.abs(p1[0] - p2[0]) < 0.01 && Math.abs(p1[1] - p2[1]) < 0.01, `${p1} / ${p2}`);
});

test('P12 PDF fictif (page à l’échelle 0,75, police « InvoiceInter-SemiBold », image transparente)', () => {
  const dir = tmp();
  const r = run(['import', FACTURE, '--out', dir]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const svg = readFileSync(join(dir, 'facture.svg'), 'utf8');
  assert.match(svg, /data-dpi="72"/);
  const t = texts(svg);
  assert.deepEqual(t.map((x) => [x.text, x.family, x.weight, x.size]), [
    ['Facture n° 2027-014', 'Inter', 600, 30],
    ['Total : 125 000 FCFA – payé', 'Inter', 500, 18],
  ]);
  const [img] = images(svg);
  assert.deepEqual([img.png.width, img.png.height], [337, 337]);
  assert.ok(Math.abs(img.w - 252.75) < 0.3 && Math.abs(img.h - 252.75) < 0.3, `${img.w} × ${img.h}`);
  assert.equal(img.png.data[3], 0);
  const c = (168 * 337 + 168) * 4;
  assert.deepEqual([...img.png.data.subarray(c, c + 4)], [6, 214, 160, 180]);
  // the resolution does not depend on --dpi
  assert.equal(run(['import', FACTURE, '--dpi', '300', '--out', join(dir, 'h')]).status, 0);
  const [img2] = images(readFileSync(join(dir, 'h', 'facture.svg'), 'utf8'));
  assert.deepEqual([img2.png.width, img2.png.height], [337, 337]);
  assert.equal(run(['check', join(dir, 'facture.svg')]).status, 0);
});

test('P12 import PSD : data-dpi écrit depuis la résolution du PSD', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'a.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754" data-dpi="150"><g data-layer="Fond" data-type="background"><rect width="1240" height="1754" fill="#EEE"/></g></svg>`);
  assert.equal(run([join(dir, 'a.svg'), '--psd', '--out', dir]).status, 0);
  assert.equal(run(['import', join(dir, 'a.psd'), '--out', join(dir, 'i')]).status, 0);
  assert.match(readFileSync(join(dir, 'i', 'a.svg'), 'utf8'), /data-dpi="150"/);
});

test('P12 PSD à --scale 1, 2 et 3 : toujours 21 × 29,7 cm, textes à la bonne taille', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'a4.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754" data-dpi="150">
<g data-layer="Fond" data-type="background"><rect width="1240" height="1754" fill="#FFFFFF"/></g>
<g data-layer="Titre" data-type="text"><text x="100" y="300" font-family="Inter" font-weight="700" font-size="120" fill="#000">A4</text></g></svg>`);
  for (const s of [1, 2, 3]) {
    const out = join(dir, `x${s}`);
    assert.equal(run([join(dir, 'a4.svg'), '--psd', '--scale', String(s), '--out', out]).status, 0);
    const psd = readPsdNoCanvas(readFileSync(join(out, 'a4.psd')), { skipCompositeImageData: true, skipLayerImageData: true });
    const dpi = psd.imageResources.resolutionInfo.horizontalResolution;
    assert.equal(dpi, 150 * s);
    assert.deepEqual([psd.width, psd.height], [1240 * s, 1754 * s]);
    const cm = [psd.width / dpi * 2.54, psd.height / dpi * 2.54];
    assert.ok(Math.abs(cm[0] - 21) < 0.01 && Math.abs(cm[1] - 29.7) < 0.01, `×${s} : ${cm}`);
    const t = psd.children.find((l) => l.name === 'Titre').text.style.fontSize;
    assert.equal(t, 120 * s); // pixels: the same size on paper (120 px at 150 dpi = 360 px at 450 dpi)
  }
});

test('P12 fond perdu : avertissement pour une forme qui touche le bord sans déborder, aucun sinon', () => {
  const dir = tmp();
  const card = (x, w) => `<svg xmlns="http://www.w3.org/2000/svg" width="1004" height="650" viewBox="0 0 1004 650" data-dpi="300">
<g data-layer="Fond" data-type="background"><rect width="1004" height="650" fill="#F2E8CF"/></g>
<g data-layer="Bandeau" data-type="shape"><rect x="${x}" y="200" width="${w}" height="120" fill="#386641"/></g>
<g data-layer="Nom" data-type="text"><text x="340" y="500" font-family="Montserrat" font-weight="700" font-size="60" fill="#386641">Aïcha Diallo</text></g></svg>`;
  writeFileSync(join(dir, 'touche.svg'), card(0, 300));
  const r = run([join(dir, 'touche.svg'), '--pdf', '--bleed', '3mm', '--out', join(dir, 't')]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /« Bandeau » touche le bord gauche mais ne déborde pas.*36 px/);
  assert.match(readFileSync(join(dir, 't', 'rapport.md'), 'utf8'), /« Bandeau » touche le bord gauche/);
  writeFileSync(join(dir, 'deborde.svg'), card(-36, 336));
  const ok = run([join(dir, 'deborde.svg'), '--pdf', '--bleed', '3mm', '--out', join(dir, 'd')]);
  assert.equal(ok.status, 0);
  assert.doesNotMatch(ok.stdout + readFileSync(join(dir, 'd', 'rapport.md'), 'utf8'), /fond perdu :/);
  // without --bleed: no warning at all
  assert.doesNotMatch(run([join(dir, 'touche.svg'), '--pdf', '--out', join(dir, 'n')]).stdout, /fond perdu/);
});

test('P12 page écran sans data-dpi : pas d’arrondi au demi-millimètre (1280 × 720 px reste 1280 × 720 pt, et non 1279,84)', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'yt.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><g data-layer="Fond" data-type="background"><rect width="1280" height="720" fill="#111"/></g></svg>`);
  assert.equal(run([join(dir, 'yt.svg'), '--pdf', '--out', dir]).status, 0);
  const [w, h] = mediaPt(readFileSync(join(dir, 'yt.pdf')));
  assert.ok(Math.abs(w - 1280) < 0.01 && Math.abs(h - 720) < 0.01, `${w} × ${h}`);
});
