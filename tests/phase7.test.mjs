// Cahier des charges §6.2: structure, text, fidelity, offline, size and time — on the 10 designs of the corpus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readPsdNoCanvas } from '../src/import-psd.mjs';
import { setupRenderer, ROOT, composite, diffRatio } from './helpers.mjs';
import { validateSvg } from '../src/validate.mjs';
import { buildPsd } from '../src/write-psd.mjs';
import { flattenLayers } from '../src/parse.mjs';

const fonts = await setupRenderer();
const MB = 1024 * 1024;
const examples = readdirSync(join(ROOT, 'examples')).filter((f) => f.endsWith('.svg')).sort();

for (const f of examples) {
  const svg = readFileSync(join(ROOT, 'examples', f), 'utf8');
  const { scene } = validateSvg(svg, { fonts: fonts.list });
  const t0 = Date.now();
  const out = buildPsd(scene, svg, { scale: 1 });
  const ms = Date.now() - t0;
  const psd = readPsdNoCanvas(out.buffer);

  test(`P7 ${f} : structure (nombre, noms, ordre, types, positions)`, () => {
    const walk = (svgLayers, psdLayers) => {
      assert.equal(psdLayers.length, svgLayers.length);
      svgLayers.forEach((l, i) => {
        const p = psdLayers[i];
        assert.equal(p.name, l.name);
        if (l.type === 'group') { assert.ok(p.children); walk(l.children, p.children); return; }
        assert.ok(!p.children);
        if (l.type === 'text') assert.ok(p.text, `${l.name} doit être un calque texte`);
        // Position: the layer's pixels stay inside the canvas.
        assert.ok(p.left >= 0 && p.top >= 0 && p.right <= psd.width && p.bottom <= psd.height, `${l.name} hors du document`);
      });
    };
    assert.equal(psd.width, scene.width);
    assert.equal(psd.height, scene.height);
    walk(scene.layers, psd.children);
  });

  test(`P7 ${f} : textes (contenu, police PostScript, taille)`, () => {
    const texts = flattenLayers(scene.layers).filter((l) => l.type === 'text');
    const psdTexts = [];
    const collect = (ls) => ls.forEach((l) => (l.children ? collect(l.children) : l.text && psdTexts.push(l)));
    collect(psd.children);
    assert.equal(psdTexts.length, texts.length);
    texts.forEach((t, i) => {
      const p = psdTexts[i].text;
      assert.equal(p.text.replace(/\r/g, '\n'), t.text.lines.map((l) => l.text).join('\n'));
      assert.equal(p.style.font.name, t.text.font.postscript);
      assert.ok(Math.abs(p.style.fontSize - t.text.fontSize) < 0.01);
    });
  });

  test(`P7 ${f} : fidélité, calques recomposés ≈ image du PSD (< 1 %)`, () => {
    const parts = [];
    const collect = (ls, op = 1) => ls.forEach((l) => {
      if (l.hidden) return;
      if (l.children) return collect(l.children, op * (l.opacity ?? 1));
      if (l.imageData) parts.push({ left: l.left, top: l.top, imageData: l.imageData, opacity: op * (l.opacity ?? 1) });
    });
    collect(psd.children);
    const recomposed = composite(psd.width, psd.height, parts);
    const d = diffRatio(recomposed, new Uint8Array(psd.imageData.data.buffer));
    assert.ok(d < 0.01, `${(d * 100).toFixed(2)} % de pixels différents`);
  });

  test(`P7 ${f} : taille < 30 Mo et temps < 30 s`, () => {
    assert.ok(out.buffer.byteLength < 30 * MB);
    assert.ok(ms < 30000, `${ms} ms`);
  });
}

test('P7 le plus gros design à ×2 reste sous 30 Mo et 30 s', () => {
  for (const f of ['06-banniere-large.svg', '10-couverture-ebook.svg']) {
    const svg = readFileSync(join(ROOT, 'examples', f), 'utf8');
    const { scene } = validateSvg(svg, { fonts: fonts.list });
    const t0 = Date.now();
    const out = buildPsd(scene, svg, { scale: 2 });
    assert.ok(out.buffer.byteLength < 30 * MB, `${f} ${(out.buffer.byteLength / MB).toFixed(1)} Mo`);
    assert.ok(Date.now() - t0 < 30000);
  }
});

test('P7 hors ligne : le skill autonome exporte et importe sans aucun accès réseau', () => {
  const dir = mkdtempSync(join(tmpdir(), 'd2p-off-'));
  cpSync(join(ROOT, 'skill', 'design-to-psd'), join(dir, 'skill'), { recursive: true });
  const run = (args) => spawnSync(process.execPath, ['--import', join(ROOT, 'tests', 'support', 'no-network.mjs'), join(dir, 'skill', 'scripts', 'export.mjs'), ...args], { encoding: 'utf8' });
  const e = run([join(ROOT, 'examples', '01-affiche-promo.svg'), '--all', '--out', join(dir, 'out')]);
  assert.equal(e.status, 0, e.stderr);
  const i = run(['import', join(dir, 'out', '01-affiche-promo.psd'), '--out', join(dir, 'imp')]);
  assert.equal(i.status, 0, i.stderr + i.stdout);
  // The guard really blocks the network.
  const probe = spawnSync(process.execPath, ['--import', join(ROOT, 'tests', 'support', 'no-network.mjs'), '-e', "require('node:net').connect(80,'example.com')"], { encoding: 'utf8' });
  assert.notEqual(probe.status, 0);
});
