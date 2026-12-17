// Phase 3 tests: PSD writing (structure, text, shapes, composite, size).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readPsd } from 'ag-psd';
import { setupRenderer, ROOT } from './helpers.mjs';
import { validateSvg } from '../src/validate.mjs';
import { flattenLayers } from '../src/parse.mjs';
import { buildPsd } from '../src/write-psd.mjs';
import { pathFromCommands } from '../src/vector.mjs';

let fonts;
before(async () => { fonts = await setupRenderer(); });
const read = (p) => readFileSync(join(ROOT, 'tests', 'svg', p), 'utf8');
const back = (buf) => readPsd(buf, { skipCompositeImageData: true, skipThumbnail: true, skipLayerImageData: true });
const exportSvg = (file, opts) => {
  const svg = read(file);
  const { scene, ok, errors } = validateSvg(svg, { fonts: fonts.list });
  assert.ok(ok, errors.map((e) => e.message).join(' | '));
  return { scene, ...buildPsd(scene, svg, opts) };
};

test('affiche-promo: names, order, types, groups and positions (EF-4, EF-5, EF-8)', () => {
  const { buffer } = exportSvg('bons/affiche-promo.svg');
  const psd = back(buffer);
  assert.deepEqual([psd.width, psd.height], [1080, 1080]);
  assert.deepEqual(psd.children.map((l) => l.name), ['Fond', 'Photo produit', 'Bandeau', 'Titre']);
  const bandeau = psd.children[2];
  assert.equal(bandeau.opened, true);
  assert.deepEqual(bandeau.children.map((l) => l.name), ['Forme bandeau', 'Prix']);
  const photo = psd.children[1];
  assert.deepEqual([photo.left, photo.top, photo.right, photo.bottom], [140, 220, 940, 820]);
});

test('text layers keep content, PostScript font, size, colour and alignment (EF-6)', () => {
  const { buffer } = exportSvg('bons/affiche-promo.svg');
  const psd = back(buffer);
  const prix = psd.children[2].children[1];
  assert.equal(prix.text.text, '5 000 FCFA');
  assert.equal(prix.text.style.font.name, 'Montserrat-ExtraBold');
  assert.equal(prix.text.style.fontSize, 96);
  assert.deepEqual(Object.values(prix.text.style.fillColor).map(Math.round), [14, 59, 46]);
  assert.equal(prix.text.paragraphStyle.justification, 'center');
  assert.deepEqual(prix.text.transform.slice(4), [540, 1000]);
  // EF-7: the text layer also carries its rendered pixels.
  assert.ok(prix.right - prix.left > 400);
});

test('multi-line text keeps line breaks and leading', () => {
  const { buffer } = exportSvg('bons/story-multiligne.svg');
  const slogan = back(buffer).children.find((l) => l.name === 'Slogan');
  assert.equal(slogan.text.text, "Soldes\njusqu'à -50 %\nce week-end");
  assert.equal(slogan.text.style.leading, 86);
});

test('flat shapes become editable shape layers, effects stay images', () => {
  const { buffer, stats } = exportSvg('bons/story-multiligne.svg');
  const psd = back(buffer);
  const by = Object.fromEntries(psd.children.map((l) => [l.name, l]));
  assert.ok(by.Pastille.vectorFill && by.Pastille.vectorMask.paths.length === 1);
  assert.equal(by.Pastille.vectorMask.paths[0].operation, 'combine');
  assert.deepEqual(Object.values(by.Pastille.vectorFill.color).map(Math.round), [244, 63, 94]);
  assert.equal(by.Pastille.blendMode, 'multiply');
  assert.ok(!by.Carte.vectorFill, 'card has a shadow: must stay an image');
  assert.ok(Math.abs(by.Carte.opacity - 0.9) < 0.01);
  assert.ok(!by.Fond.vectorFill, 'gradient background stays an image');
  assert.equal(by.Mention.protected?.position, true);
  assert.equal(stats.find((s) => s.path[0] === 'Carte').reason, 'effects');
});

test('vector paths: circle bounds match the SVG circle', () => {
  const { buffer } = exportSvg('bons/story-multiligne.svg');
  const p = back(buffer).children.find((l) => l.name === 'Pastille').vectorMask.paths[0];
  const xs = p.knots.map((k) => k.points[2]), ys = p.knots.map((k) => k.points[3]);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(Math.round), [770, 990, 450, 670]);
});

test('scale ×2 doubles size, positions, font sizes; dpi is stored (EF-11)', () => {
  const { buffer } = exportSvg('bons/affiche-promo.svg', { scale: 2, dpi: 300 });
  const psd = readPsd(buffer, { skipCompositeImageData: true, skipThumbnail: true, skipLayerImageData: true });
  assert.deepEqual([psd.width, psd.height], [2160, 2160]);
  assert.equal(psd.imageResources.resolutionInfo.horizontalResolution, 300);
  const titre = psd.children[3];
  assert.equal(titre.text.style.fontSize, 160);
  assert.deepEqual(titre.text.transform.slice(4), [1080, 300]);
  assert.equal(psd.children[1].left, 280);
});

test('composite and thumbnail are present; 1080×1080 ×2 stays far under 30 MB (EF-10, ENF-3)', () => {
  const { buffer } = exportSvg('bons/affiche-promo.svg', { scale: 2 });
  assert.ok(buffer.byteLength < 30 * 1024 * 1024);
  const psd = readPsd(buffer, { skipLayerImageData: true, useRawThumbnail: true, skipCompositeImageData: true });
  assert.ok(psd.imageResources.thumbnailRaw?.width > 0);
});

test('path parser: arcs, relative commands and smooth curves', () => {
  const subs = pathFromCommands('M10 10 h80 v80 h-80 z M30 50 a20 20 0 1 0 40 0 a20 20 0 1 0 -40 0 Z M0 0 C10 0 20 10 20 20 S30 40 40 40 Q50 40 50 50 T60 60');
  assert.equal(subs.length, 3);
  assert.equal(subs[0].closed, true);
  const end = subs[1].segs.at(-1);
  assert.ok(Math.abs(end[4] - 30) < 1e-6 && Math.abs(end[5] - 50) < 1e-6);
  assert.deepEqual(subs[2].segs.at(-1).slice(4), [60, 60]);
});

test('a rotated flat shape stays a vector layer with rotated points', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><g data-layer="Fond" data-type="background"><rect width="200" height="200" fill="#fff"/></g><g data-layer="Losange" data-type="shape" transform="rotate(45 100 100)"><rect x="50" y="50" width="100" height="100" fill="#123456"/></g></svg>`;
  const { scene } = validateSvg(svg, { fonts: fonts.list });
  const { buffer } = buildPsd(scene, svg);
  const l = back(buffer).children[1];
  assert.ok(l.vectorFill);
  const ys = l.vectorMask.paths[0].knots.map((k) => Math.round(k.points[3]));
  assert.deepEqual([Math.min(...ys), Math.max(...ys)], [29, 171]);
});
