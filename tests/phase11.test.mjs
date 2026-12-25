// P11 — Export PDF : texte sélectionnable, polices intégrées, vectoriel, taille réelle, fond perdu, tracés.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { ROOT, setupRenderer } from './helpers.mjs';
import { initPdfium, importPdf } from '../src/import-pdf.mjs';

const cli = process.env.DTP_CLI ? join(ROOT, process.env.DTP_CLI) : join(ROOT, 'src', 'cli.mjs'); // DTP_CLI=skill/design-to-psd/scripts/export.mjs : tests on the shipped bundle
const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const tmp = () => mkdtempSync(join(tmpdir(), 'p11-'));
const POSTER = join(ROOT, 'tests', 'svg', 'pdf', 'affiche-5-polices.svg');
const PROTECTED = join(ROOT, 'tests', 'fonts', 'MarqueProtegee-Bold.ttf');
let fontsList;

before(async () => {
  ({ list: fontsList } = await setupRenderer());
  await initPdfium(readFileSync(join(ROOT, 'node_modules', '@embedpdf', 'pdfium', 'dist', 'pdfium.wasm')));
});

const pdfText = (buf) => buf.toString('latin1');
const baseFonts = (buf) => [...new Set([...pdfText(buf).matchAll(/\/BaseFont \/(\S+)/g)].map((m) => m[1]))];
const mediaMm = (buf) => { const m = /\/MediaBox \[([^\]]+)\]/.exec(pdfText(buf)); const v = m[1].trim().split(/\s+/).map(Number); return [(v[2] - v[0]) / 72 * 25.4, (v[3] - v[1]) / 72 * 25.4]; };
const svgTexts = (svg) => [...svg.matchAll(/<(?:text|tspan)\b[^>]*>([^<]+)</g)].map((m) => m[1].replace(/&amp;/g, '&').trim()).filter(Boolean);

/** Share of pixels that differ clearly (> 64 on a channel) between the PDF page (drawn by PDFium) and the PNG preview. */
function pixelDiff(pdfBuf, pngPath, dpi) {
  const r = importPdf(new Uint8Array(pdfBuf), { fontsList, dpi });
  const ref = PNG.sync.read(readFileSync(pngPath));
  assert.equal(r.width, ref.width); assert.equal(r.height, ref.height);
  const a = r.compositePixels, b = ref.data;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const ab = b[i + 3] / 255;
    let d = 0;
    for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(a[i + k] - (b[i + k] * ab + 255 * (1 - ab))));
    if (d > 64) n++;
  }
  return { share: n / (a.length / 4), texts: r.layers.filter((l) => l.kind === 'text').map((l) => l.name), svg: r.svg };
}

test('P11 affiche 5 polices : toutes intégrées en sous-ensemble, aucune remplacée, texte identique, < 0,5 % de pixels différents', () => {
  const dir = tmp();
  const r = run([POSTER, '--pdf', '--out', dir]);
  assert.equal(r.status, 0, r.stderr);
  const pdf = readFileSync(join(dir, 'affiche-5-polices.pdf'));
  const fonts = baseFonts(pdf);
  for (const ps of ['Anton-Regular', 'Pacifico-Regular', 'Montserrat-ExtraBold', 'PlayfairDisplay-Bold', 'Inter-Regular']) {
    assert.ok(fonts.some((f) => /^[A-Z]{6}\+/.test(f) && f.endsWith('+' + ps)), `${ps} absente : ${fonts}`);
  }
  assert.equal(fonts.length, 5, fonts.join(', '));
  assert.ok(!/Helvetica|Times|Courier/.test(fonts.join()));
  assert.equal((pdfText(pdf).match(/\/FontFile2/g) || []).length, 5);
  const d = pixelDiff(pdf, join(dir, 'affiche-5-polices-apercu.png'), 300);
  assert.ok(d.share < 0.005, `${(d.share * 100).toFixed(3)} % de pixels différents`);
  assert.deepEqual(d.texts, svgTexts(readFileSync(POSTER, 'utf8')));
  const rep = readFileSync(join(dir, 'rapport.md'), 'utf8');
  assert.match(rep, /210 × 297 mm/); assert.match(rep, /RVB/); assert.match(rep, /Ombres ou effets en image.*« Titre »/);
});

test('P11 le PDF se réimporte (import) et le SVG obtenu passe check', () => {
  const dir = tmp();
  assert.equal(run([POSTER, '--pdf', '--out', dir]).status, 0);
  const i = run(['import', join(dir, 'affiche-5-polices.pdf'), '--dpi', '300', '--out', join(dir, 'i')]);
  assert.equal(i.status, 0, i.stdout + i.stderr);
  const svg = readFileSync(join(dir, 'i', 'affiche-5-polices.svg'), 'utf8');
  assert.deepEqual(svgTexts(svg), svgTexts(readFileSync(POSTER, 'utf8')));
  for (const fam of ['Anton', 'Pacifico', 'Montserrat', 'Playfair Display', 'Inter']) assert.match(svg, new RegExp(`font-family="${fam}"`));
  assert.doesNotMatch(readFileSync(join(dir, 'i', 'import-rapport.md'), 'utf8'), /remplacée/);
  assert.equal(run(['check', join(dir, 'i', 'affiche-5-polices.svg')]).status, 0);
});

const card = (w, h, dpi, bg = '<rect width="100%" height="100%" fill="#F2E8CF"/>') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" data-dpi="${dpi}">
<defs><filter id="f"><feGaussianBlur stdDeviation="2"/></filter></defs>
<g data-layer="Fond" data-type="background">${bg.replace('100%', w).replace('100%', h)}</g>
<g data-layer="Nom" data-type="text"><text x="60" y="${Math.round(h / 3)}" font-family="Montserrat" font-weight="700" font-size="${Math.round(h / 8)}" fill="#386641">Aïcha Diallo – Éditions</text></g>
</svg>`;

test('P11 tailles exactes : carte 85 × 55 mm, A4, A3 paysage, format libre ; --scale n’agrandit pas la page', () => {
  for (const [name, w, h, dpi, mm] of [['carte', 1004, 650, 300, [85, 55]], ['a4', 2480, 3508, 300, [210, 297]], ['a3', 4961, 3508, 300, [420, 297]], ['libre', 1500, 900, 150, [254, 152.4]]]) {
    const dir = tmp();
    writeFileSync(join(dir, `${name}.svg`), card(w, h, dpi));
    const r = run([join(dir, `${name}.svg`), '--pdf', '--out', dir]);
    assert.equal(r.status, 0, r.stderr);
    const got = mediaMm(readFileSync(join(dir, `${name}.pdf`)));
    assert.ok(Math.abs(got[0] - mm[0]) < 0.01 && Math.abs(got[1] - mm[1]) < 0.01, `${name} : ${got}`);
    if (name === 'carte') {
      assert.equal(run([join(dir, `${name}.svg`), '--pdf', '--scale', '3', '--out', join(dir, 's')]).status, 0);
      const s = mediaMm(readFileSync(join(dir, 's', `${name}.pdf`)));
      assert.ok(Math.abs(s[0] - 85) < 0.01 && Math.abs(s[1] - 55) < 0.01);
    }
  }
});

test('P11 fond perdu 3 mm : page agrandie, zone de coupe, fond étendu ; avertissement si le fond ne déborde pas', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'c.svg'), card(1004, 650, 300));
  assert.equal(run([join(dir, 'c.svg'), '--pdf', '--bleed', '3mm', '--out', dir]).status, 0);
  const pdf = readFileSync(join(dir, 'c.pdf'));
  const [w, h] = mediaMm(pdf);
  assert.ok(Math.abs(w - 91) < 0.01 && Math.abs(h - 61) < 0.01, `${w} × ${h}`);
  assert.match(pdfText(pdf), /\/TrimBox \[8\.5039/);
  assert.doesNotMatch(readFileSync(join(dir, 'rapport.md'), 'utf8'), /ne déborde pas/);
  // A blurred background cannot be extended: the user is warned.
  writeFileSync(join(dir, 'b.svg'), card(1004, 650, 300, '<rect width="100%" height="100%" fill="#F2E8CF" filter="url(#f)"/>'));
  const r = run([join(dir, 'b.svg'), '--pdf', '--bleed', '3mm', '--out', join(dir, 'b')]);
  assert.equal(r.status, 0);
  assert.match(readFileSync(join(dir, 'b', 'rapport.md'), 'utf8'), /ne déborde pas de la page/);
  // Off by default.
  assert.equal(run([join(dir, 'c.svg'), '--pdf', '--out', join(dir, 'n')]).status, 0);
  assert.doesNotMatch(pdfText(readFileSync(join(dir, 'n', 'c.pdf'))), /TrimBox/);
});

test('P11 --pdf-outlines : aucune police dans le PDF, aucun texte extractible, rendu identique', () => {
  const dir = tmp();
  assert.equal(run([POSTER, '--pdf-outlines', '--out', dir]).status, 0);
  const pdf = readFileSync(join(dir, 'affiche-5-polices.pdf'));
  assert.equal(baseFonts(pdf).length, 0);
  const d = pixelDiff(pdf, join(dir, 'affiche-5-polices-apercu.png'), 300);
  assert.equal(d.texts.length, 0);
  assert.ok(d.share < 0.005, `${(d.share * 100).toFixed(3)} %`);
  assert.match(readFileSync(join(dir, 'rapport.md'), 'utf8'), /en tracés/);
});

test('P11 police dont la licence interdit l’intégration : pas de PDF, avertissement, les tracés restent possibles', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'p.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300">
<g data-layer="Fond" data-type="background"><rect width="600" height="300" fill="#102A43"/></g>
<g data-layer="Slogan" data-type="text"><text x="300" y="170" text-anchor="middle" font-family="Marque Protegee" font-weight="700" font-size="60" fill="#F0B429">Ma marque</text></g>
</svg>`);
  const r = run([join(dir, 'p.svg'), '--pdf', '--fonts', PROTECTED, '--out', dir]);
  assert.equal(r.status, 0);
  assert.ok(!existsSync(join(dir, 'p.pdf')));
  assert.match(r.stdout, /interdit son intégration.*--pdf-outlines/);
  const o = run([join(dir, 'p.svg'), '--pdf-outlines', '--fonts', PROTECTED, '--out', join(dir, 'o')]);
  assert.equal(o.status, 0);
  assert.ok(existsSync(join(dir, 'o', 'p.pdf')));
});

test('P11 les 10 exemples : PDF à moins de 0,5 % de pixels différents, images à leur résolution d’origine ; --all inclut le PDF', () => {
  const ex = join(ROOT, 'skill', 'design-to-psd', 'examples');
  for (const f of readdirSync(ex).filter((x) => x.endsWith('.svg'))) {
    const dir = tmp(), n = f.replace('.svg', '');
    const r = run([join(ex, f), '--pdf', '--out', dir]);
    assert.equal(r.status, 0, r.stderr);
    const pdf = readFileSync(join(dir, `${n}.pdf`));
    const d = pixelDiff(pdf, join(dir, `${n}-apercu.png`), 72);
    assert.ok(d.share < 0.005, `${n} : ${(d.share * 100).toFixed(3)} %`);
  }
  const dir = tmp();
  assert.equal(run([join(ex, '01-affiche-promo.svg'), '--all', '--out', dir]).status, 0);
  for (const f of ['01-affiche-promo.psd', '01-affiche-promo.pdf', '01-affiche-promo-illustrator.svg', 'calques-illustrator.jsx']) assert.ok(existsSync(join(dir, f)), f);
  // The photo of example 01 is a 200 × 200 PNG: it is embedded as is.
  assert.deepEqual([...pdfText(readFileSync(join(dir, '01-affiche-promo.pdf'))).matchAll(/\/Subtype \/Image[\s\S]{0,200}?\/Width (\d+)/g)].map((m) => m[1]).slice(0, 1), ['200']);
});

test('P11 le script assemblé du skill fait le PDF hors ligne, sans fichier à côté (Node seul)', () => {
  const dir = tmp();
  const bundle = join(ROOT, 'skill', 'design-to-psd', 'scripts', 'export.mjs');
  const r = spawnSync(process.execPath, ['--import', join(ROOT, 'tests', 'support', 'no-network.mjs'), bundle, POSTER, '--pdf', '--out', dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(baseFonts(readFileSync(join(dir, 'affiche-5-polices.pdf'))).length, 5);
});
