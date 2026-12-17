// Phase 2 tests: fonts (T2.1) and rendering (T2.2–T2.4).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { setupRenderer, composite, diffRatio, ROOT, FONTS_DIR } from './helpers.mjs';
import { validateSvg } from '../src/validate.mjs';
import { flattenLayers } from '../src/parse.mjs';
import { renderFull, renderLayer, renderSvgText, cropToContent } from '../src/render.mjs';

let fonts;
before(async () => { fonts = await setupRenderer(); });
const read = (p) => readFileSync(join(ROOT, 'tests', 'svg', p), 'utf8');

test('fonts.json: 12 to 15 families, every file and licence exists, PostScript names unique', () => {
  const fams = new Set(fonts.list.map((f) => f.family));
  assert.ok(fams.size >= 12 && fams.size <= 15, `${fams.size} families`);
  const ps = new Set();
  for (const f of fonts.list) {
    assert.ok(existsSync(join(FONTS_DIR, f.file)), f.file);
    assert.ok(existsSync(join(FONTS_DIR, f.license)), f.license);
    assert.match(f.postscript, /^[A-Za-z0-9-]+$/);
    assert.ok(!ps.has(f.postscript), `duplicate ${f.postscript}`);
    ps.add(f.postscript);
  }
});

test('each embedded family really renders with its own file (not the fallback)', () => {
  const widths = new Map();
  for (const fam of new Set(fonts.list.map((f) => f.family))) {
    const r = cropToContent(renderSvgText(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="120"><text x="10" y="90" font-family="${fam}" font-size="60">Hamburgefonts</text></svg>`));
    widths.set(fam, r.imageData.width);
  }
  // 14 different fonts give (almost) 14 different widths; a silent fallback would repeat Montserrat's.
  assert.ok(new Set(widths.values()).size >= widths.size - 1, JSON.stringify([...widths]));
});

for (const [file, maxDiff] of [['bons/affiche-promo.svg', 0.0001], ['bons/sans-data-layer.svg', 0.0001]]) {
  for (const scale of [1, 2]) {
    test(`${file} ×${scale}: layers rendered alone rebuild the full image (position to the pixel)`, () => {
      const svg = read(file);
      const { scene } = validateSvg(svg, { fonts: fonts.list });
      const full = renderFull(svg, scale);
      assert.equal(full.width, scene.width * scale);
      const parts = flattenLayers(scene.layers).filter((l) => l.type !== 'group')
        .map((l) => ({ ...renderLayer(svg, l, scale), opacity: l.opacity }));
      assert.ok(diffRatio(composite(full.width, full.height, parts), full.pixels) <= maxDiff);
    });
  }
}

test('effects (gradient, filter, opacity) stay in the layer pixels; opacity is left to Photoshop', () => {
  const svg = read('bons/story-multiligne.svg');
  const { scene } = validateSvg(svg, { fonts: fonts.list });
  const carte = flattenLayers(scene.layers).find((l) => l.name === 'Carte');
  const r = renderLayer(svg, carte, 1);
  // The drop shadow makes the layer larger than the 900×700 card.
  assert.ok(r.imageData.width > 900 && r.imageData.height > 700);
  // Opacity 0.9 is removed from the pixels (Photoshop applies it): card centre is fully opaque.
  const cx = 540 - r.left, cy = 950 - r.top;
  assert.equal(r.imageData.data[(cy * r.imageData.width + cx) * 4 + 3], 255);
});

test('hidden layers are still rendered (they are exported hidden, not empty)', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><g data-layer="Fond" data-type="background"><rect width="100" height="100" fill="#fff"/></g><g data-layer="Caché" data-type="shape" data-hidden="true" style="display:none"><rect x="10" y="10" width="20" height="20" fill="red"/></g></svg>`;
  const { scene } = validateSvg(svg, { fonts: fonts.list });
  const r = renderLayer(svg, scene.layers[1], 1);
  assert.deepEqual([r.left, r.top, r.right, r.bottom], [10, 10, 30, 30]);
  assert.equal(scene.layers[1].hidden, true);
});

test('a layer using a gradient defined inside another layer still renders', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><g data-layer="Fond" data-type="background"><defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs><rect width="100" height="100" fill="#fff"/></g><g data-layer="Barre" data-type="shape"><rect x="0" y="40" width="100" height="20" fill="url(#g)"/></g></svg>`;
  const { scene } = validateSvg(svg, { fonts: fonts.list });
  const r = renderLayer(svg, scene.layers[1], 1);
  assert.ok(r, 'layer must not be empty');
  const d = r.imageData.data;
  assert.ok(d[0] > 200 && d[2] < 60, 'left end is red');
});
