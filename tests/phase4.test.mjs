import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setupRenderer, ROOT, diffRatio } from './helpers.mjs';
import { validateSvg } from '../src/validate.mjs';
import { buildIllustratorSvg, slug } from '../src/write-ai-svg.mjs';
import { renderFull } from '../src/render.mjs';
import { parseXml, descendants, tag } from '../src/svg-utils.mjs';

const fonts = await setupRenderer();
const CASES = ['affiche-promo', 'story-multiligne', 'sans-data-layer'];

for (const name of CASES) {
  const svg = readFileSync(`${ROOT}/tests/svg/bons/${name}.svg`, 'utf8');
  const { scene } = validateSvg(svg, { fonts: fonts.list });
  const ai = buildIllustratorSvg(svg, scene);

  test(`P4 ${name} : plus aucun attribut data-layer/data-type`, () => {
    assert.ok(!/data-layer|data-type/.test(ai));
    assert.ok(ai.startsWith('<?xml'));
  });

  test(`P4 ${name} : ids uniques et noms conservés`, () => {
    const { root } = parseXml(ai);
    const ids = descendants(root).map((e) => e.getAttribute('id')).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(id, /^[A-Za-z_][\w.-]*$/);
    const names = descendants(root).filter((e) => tag(e) === 'g' && e.getAttribute('data-name')).map((e) => e.getAttribute('data-name'));
    const expected = [];
    const walk = (ls) => ls.forEach((l) => { expected.push(l.name); if (l.children) walk(l.children); });
    walk(scene.layers);
    assert.deepEqual(names.sort(), expected.sort());
  });

  test(`P4 ${name} : rendu identique à l'original`, () => {
    const d = diffRatio(renderFull(svg).pixels, renderFull(ai).pixels);
    assert.ok(d < 0.001, `diff ${d}`);
  });
}

test('P4 slug : noms français et caractères spéciaux', () => {
  assert.match(slug('Titre « Promo » été'), /^[A-Za-z_][\w.-]*$/);
  assert.match(slug('3 cercles'), /^[A-Za-z_]/);
});

test('P4 script Illustrator : syntaxe JavaScript valide', () => {
  const jsx = readFileSync(`${ROOT}/skill/design-to-psd/scripts/calques-illustrator.jsx`, 'utf8');
  assert.doesNotThrow(() => new Function(jsx.replace(/^#target.*$/m, '')));
  assert.match(jsx, /layers\.add\(\)/);
});
