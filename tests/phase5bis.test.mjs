import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { writePsd } from 'ag-psd';
import { setupRenderer, ROOT, diffRatio } from './helpers.mjs';
import { validateSvg } from '../src/validate.mjs';
import { buildPsd } from '../src/write-psd.mjs';
import { importPsd, mapFont } from '../src/import-psd.mjs';
import { renderFull } from '../src/render.mjs';

const fonts = await setupRenderer();
const tmp = () => mkdtempSync(join(tmpdir(), 'd2p-imp-'));

/** Flatten on white, then compare (transparent pixels may carry any colour). */
function diffOnWhite(a, b) {
  const flat = (p) => { const o = new Uint8Array(p.length); for (let i = 0; i < p.length; i += 4) { const al = p[i + 3] / 255; for (let k = 0; k < 3; k++) o[i + k] = p[i + k] * al + 255 * (1 - al); o[i + 3] = 255; } return o; };
  return diffRatio(flat(a), flat(b));
}

for (const name of ['affiche-promo', 'story-multiligne']) {
  test(`P5bis aller-retour ${name} : SVG → PSD → SVG identique à l’œil`, () => {
    const svg = readFileSync(`${ROOT}/tests/svg/bons/${name}.svg`, 'utf8');
    const v = validateSvg(svg, { fonts: fonts.list });
    const psd = buildPsd(v.scene, svg).buffer;
    const r = importPsd(psd, { fontsList: fonts.list });
    const v2 = validateSvg(r.svg, { fonts: fonts.list });
    assert.ok(v2.ok, JSON.stringify(v2.errors));
    // Same layer names, texts still editable.
    const names = (ls) => ls.flatMap((l) => [l.name, ...(l.children ? names(l.children) : [])]);
    assert.deepEqual(names(v2.scene.layers), names(v.scene.layers));
    const texts = (ls) => ls.flatMap((l) => (l.type === 'text' ? [l.text.content] : []).concat(l.children ? texts(l.children) : []));
    assert.deepEqual(texts(v2.scene.layers), texts(v.scene.layers));
    const d = diffOnWhite(renderFull(r.svg).pixels, renderFull(svg).pixels);
    assert.ok(d < 0.005, `diff ${d}`);
  });
}

test('P5bis polices absentes : remplacées par une police proche', () => {
  assert.equal(mapFont('Montserrat-Bold', fonts.list).family, 'Montserrat');
  assert.equal(mapFont('Montserrat-Bold', fonts.list).replaced, false);
  assert.equal(mapFont('Montserrat-SemiBold', fonts.list).weight, 700); // nearest embedded weight
  assert.equal(mapFont('ArialMT', fonts.list).family, 'Inter');
  assert.equal(mapFont('TimesNewRomanPSMT', fonts.list).family, 'Lora');
  assert.equal(mapFont('BrushScriptMT', fonts.list).family, 'Dancing Script');
  assert.equal(mapFont('Inconnue-Regular', fonts.list).family, 'Montserrat');
});

function fakePsd() {
  const W = 200, H = 100;
  const px = (w, h, rgba) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).map((_, i) => rgba[i % 4]) });
  return new Uint8Array(writePsd({
    width: W, height: H,
    imageData: px(W, H, [255, 255, 255, 255]),
    children: [
      { name: 'Calque 0', left: 0, top: 0, right: W, bottom: H, imageData: px(W, H, [240, 240, 240, 255]) },
      { name: 'Titre', text: { text: 'Bonjour\nle monde', transform: [1, 0, 0, 1, 20, 40], style: { font: { name: 'ArialMT' }, fontSize: 20, fillColor: { r: 200, g: 0, b: 0 } } } },
      { name: 'Titre', left: 10, top: 10, right: 20, bottom: 20, imageData: px(10, 10, [0, 0, 255, 255]), hidden: true, opacity: 0.5 },
      { name: 'Réglage', adjustment: { type: 'brightness/contrast', brightness: 10, contrast: 0 } },
    ],
  }, { noBackground: true }));
}

test('P5bis PSD d’ailleurs : noms dédoublonnés, réglage ignoré, police remplacée, texte multiligne', () => {
  const r = importPsd(fakePsd(), { fontsList: fonts.list });
  const v = validateSvg(r.svg, { fonts: fonts.list });
  assert.ok(v.ok, JSON.stringify(v.errors));
  const top = v.scene.layers.map((l) => l.name);
  assert.deepEqual(top, ['Calque 0', 'Titre', 'Titre 2']);
  assert.equal(v.scene.layers[0].type, 'background');
  const t = v.scene.layers[1].text;
  assert.deepEqual(t.lines.map((l) => l.text), ['Bonjour', 'le monde']);
  assert.equal(t.fontFamily, 'Inter');
  assert.equal(v.scene.layers[2].hidden, true);
  assert.equal(v.scene.layers[2].opacity, 0.5);
  const codes = r.notes.map((n) => n.code);
  assert.ok(codes.includes('FONT_REPLACED') && codes.includes('ADJUSTMENT_SKIPPED'));
});

test('P5bis commande complète : import puis export --psd', () => {
  const dir = tmp();
  const psdPath = join(dir, 'client.psd');
  writeFileSync(psdPath, fakePsd());
  const cli = process.env.DTP_CLI ? join(ROOT, process.env.DTP_CLI) : join(ROOT, 'src', 'cli.mjs'); // DTP_CLI=skill/design-to-psd/scripts/export.mjs : tests on the shipped bundle
  const imp = spawnSync(process.execPath, [cli, 'import', psdPath, '--out', join(dir, 'imp')], { encoding: 'utf8' });
  assert.equal(imp.status, 0, imp.stderr + imp.stdout);
  assert.deepEqual(readdirSync(join(dir, 'imp')).sort(), ['client-apercu.png', 'client-original.png', 'client.svg', 'import-rapport.md']);
  const md = readFileSync(join(dir, 'imp', 'import-rapport.md'), 'utf8');
  assert.match(md, /ArialMT/);
  // Claude edits the text, then exports again.
  const svgPath = join(dir, 'imp', 'client.svg');
  writeFileSync(svgPath, readFileSync(svgPath, 'utf8').replace('Bonjour', 'Bonsoir'));
  const exp = spawnSync(process.execPath, [cli, svgPath, '--psd', '--out', join(dir, 'exp')], { encoding: 'utf8' });
  assert.equal(exp.status, 0, exp.stderr);
  const back = importPsd(readFileSync(join(dir, 'exp', 'client.psd')), { fontsList: fonts.list });
  assert.match(back.svg, /Bonsoir/);
});
