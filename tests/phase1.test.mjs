// Phase 1 tests: parse (T1.2), validate (T1.3), fallback (T1.4).
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSvg, matchFont } from '../src/validate.mjs';
import { parseSvg, flattenLayers, sceneToJSON } from '../src/parse.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fonts = JSON.parse(readFileSync(join(here, '..', 'skill', 'design-to-psd', 'fonts', 'fonts.json'), 'utf8')).fonts;
const read = (p) => readFileSync(join(here, 'svg', p), 'utf8');

// Each wrong SVG must give this error code (and the file must be refused).
const EXPECTED = {
  '01-hors-calque.svg': 'OUTSIDE_LAYER',
  '02-police-inconnue.svg': 'FONT_UNKNOWN',
  '03-image-liee.svg': 'IMAGE_NOT_EMBEDDED',
  '04-foreignobject.svg': 'FORBIDDEN_ELEMENT',
  '05-texte-en-traces.svg': 'TEXT_AS_PATHS',
  '06-viewbox-different.svg': 'ROOT_VIEWBOX_MISMATCH',
  '07-sans-taille.svg': 'ROOT_SIZE_MISSING',
  '08-nom-en-double.svg': 'LAYER_NAME_DUPLICATE',
  '09-fond-pas-premier.svg': 'FIRST_NOT_BACKGROUND',
  '10-type-inconnu.svg': 'LAYER_TYPE_UNKNOWN',
  '11-script.svg': 'FORBIDDEN_ELEMENT',
  '12-texte-vertical.svg': 'TEXT_VERTICAL',
  '13-deux-textes.svg': 'TEXT_COUNT',
  '14-calque-dans-forme.svg': 'LAYER_IN_LEAF',
  '15-nom-trop-long.svg': 'LAYER_NAME_TOO_LONG',
  '16-xml-casse.svg': 'XML_INVALID',
  '17-use-externe.svg': 'EXTERNAL_USE',
  '18-taille-en-mm.svg': 'ROOT_SIZE_UNIT',
  '19-css-externe.svg': 'EXTERNAL_CSS',
  '20-onclick.svg': 'EVENT_ATTRIBUTE',
};

test('every wrong SVG has an expectation', () => {
  assert.deepEqual(readdirSync(join(here, 'svg', 'faux')).filter((f) => f.endsWith('.svg')).sort(), Object.keys(EXPECTED).sort());
});

for (const [file, code] of Object.entries(EXPECTED)) {
  test(`validator refuses ${file} with ${code}`, () => {
    const r = validateSvg(read(`faux/${file}`), { fonts });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.code === code), `got ${r.errors.map((e) => e.code).join(', ')}`);
    for (const e of r.errors) assert.ok(!/\{\w+\}/.test(e.message), `unfilled placeholder in: ${e.message}`);
  });
}

test('good SVGs pass without errors', () => {
  for (const f of readdirSync(join(here, 'svg', 'bons'))) {
    const r = validateSvg(read(`bons/${f}`), { fonts });
    assert.equal(r.ok, true, `${f}: ${r.errors.map((e) => e.message).join(' | ')}`);
  }
});

test('affiche-promo gives the expected layer tree (EF-4, EF-5)', () => {
  const { scene } = validateSvg(read('bons/affiche-promo.svg'), { fonts });
  assert.equal(scene.mode, 'convention');
  assert.deepEqual([scene.width, scene.height], [1080, 1080]);
  const tree = (ls) => ls.map((l) => (l.children ? { [l.name]: tree(l.children) } : `${l.name}:${l.type}`));
  assert.deepEqual(tree(scene.layers), [
    'Fond:background', 'Photo produit:image', { Bandeau: ['Forme bandeau:shape', 'Prix:text'] }, 'Titre:text',
  ]);
  const prix = flattenLayers(scene.layers).find((l) => l.name === 'Prix');
  assert.deepEqual(prix.path, ['Bandeau', 'Prix']);
  assert.equal(prix.text.content, '5 000 FCFA');
  assert.equal(prix.text.fontSize, 96);
  assert.equal(prix.text.font.postscript, 'Montserrat-ExtraBold');
  assert.equal(prix.text.anchor, 'middle');
  assert.equal(flattenLayers(scene.layers).find((l) => l.name === 'Forme bandeau').shape.vectorCandidate, true);
  assert.equal(flattenLayers(scene.layers).find((l) => l.name === 'Photo produit').image.mime, 'image/png');
});

test('multi-line text, opacity, blend mode, lock and effects are read', () => {
  const { scene } = validateSvg(read('bons/story-multiligne.svg'), { fonts });
  const by = Object.fromEntries(flattenLayers(scene.layers).map((l) => [l.name, l]));
  assert.equal(by.Slogan.text.content, "Soldes\njusqu'à -50 %\nce week-end");
  assert.equal(by.Slogan.text.lines.length, 3);
  assert.equal(by.Slogan.text.lineHeight, 86);
  assert.deepEqual(by.Slogan.text.lines.map((l) => l.y), [820, 906, 992]);
  assert.equal(by.Carte.opacity, 0.9);
  assert.ok(by.Carte.effects.includes('filter'));
  assert.equal(by.Carte.shape.vectorCandidate, false);
  assert.ok(by.Fond.effects.includes('gradient-or-pattern'));
  assert.equal(by.Pastille.blendMode, 'multiply');
  assert.equal(by.Mention.locked, true);
  assert.equal(by.Mention.text.fontWeight, 400);
});

test('fallback mode: one layer per top-level element, readable names (EF-3)', () => {
  const r = validateSvg(read('bons/sans-data-layer.svg'), { fonts });
  assert.equal(r.ok, true);
  assert.equal(r.scene.mode, 'fallback');
  assert.ok(r.warnings.some((w) => w.code === 'FALLBACK_MODE'));
  assert.deepEqual(r.scene.layers.map((l) => `${l.name}:${l.type}`), [
    'Fond:background', 'soleil:shape', 'Forme 1:shape', 'Bienvenue au marché:text', 'Forme 2:shape',
  ]);
});

test('messages exist in English too', () => {
  const r = validateSvg(read('faux/02-police-inconnue.svg'), { fonts, lang: 'en' });
  assert.match(r.errors[0].message, /is not embedded/);
});

test('font matching picks the nearest embedded weight', () => {
  const idx = new Map([['montserrat', { family: 'Montserrat', faces: fonts.filter((f) => f.family === 'Montserrat') }]]);
  assert.equal(matchFont(idx, 'Montserrat', 600).face.postscript, 'Montserrat-Bold');
  assert.equal(matchFont(idx, 'montserrat', 900).face.postscript, 'Montserrat-ExtraBold');
  assert.equal(matchFont(idx, 'Roboto', 400), null);
});

test('scene serialises to JSON without DOM nodes', () => {
  const { scene } = parseSvg(read('bons/affiche-promo.svg'));
  const json = JSON.stringify(sceneToJSON(scene));
  assert.ok(!json.includes('ownerDocument'));
  assert.ok(flattenLayers(scene.layers).every((l) => l.node));
});
