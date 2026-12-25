import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './helpers.mjs';
import { parseArgs } from '../src/cli.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'd2p-'));
const AFFICHE = join(ROOT, 'tests', 'svg', 'bons', 'affiche-promo.svg');
const run = (script, args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('P5 options : --psd, --illustrator, --all, erreurs', () => {
  assert.deepEqual([parseArgs(['a.svg']).psd, parseArgs(['a.svg']).illustrator], [false, false]);
  const all = parseArgs(['a.svg', '--all', '--scale', '2', '--lang', 'en']);
  assert.deepEqual([all.psd, all.illustrator, all.scale, all.lang], [true, true, 2, 'en']);
  assert.throws(() => parseArgs(['a.svg', '--scale', '5']));
  assert.throws(() => parseArgs(['a.svg', '--inconnu']));
});

test('P5 sans option : seulement l’aperçu et le rapport', () => {
  const out = tmp();
  const r = run(join(ROOT, 'src', 'cli.mjs'), [AFFICHE, '--out', out]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readdirSync(out).sort(), ['affiche-promo-apercu.png', 'rapport.md']);
});

test('P5 --psd seul : pas de fichiers Illustrator', () => {
  const out = tmp();
  assert.equal(run(join(ROOT, 'src', 'cli.mjs'), [AFFICHE, '--out', out, '--psd']).status, 0);
  assert.deepEqual(readdirSync(out).sort(), ['affiche-promo-apercu.png', 'affiche-promo.psd', 'rapport.md']);
});

test('P5 --illustrator seul : pas de PSD', () => {
  const out = tmp();
  assert.equal(run(join(ROOT, 'src', 'cli.mjs'), [AFFICHE, '--out', out, '--illustrator']).status, 0);
  assert.deepEqual(readdirSync(out).sort(), ['affiche-promo-apercu.png', 'affiche-promo-illustrator.svg', 'calques-illustrator.jsx', 'rapport.md']);
});

test('P5 design faux : code 1 et message clair, aucun fichier', () => {
  const out = tmp();
  const r = run(join(ROOT, 'src', 'cli.mjs'), [join(ROOT, 'tests/svg/faux/02-police-inconnue.svg'), '--out', join(out, 'x'), '--psd']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Comic Sans MS/);
  assert.ok(!existsSync(join(out, 'x')));
});

test('P5 rapport : polices à installer et calques en image expliqués', () => {
  const out = tmp();
  run(join(ROOT, 'src', 'cli.mjs'), [AFFICHE, '--out', out, '--all']);
  const md = readFileSync(join(out, 'rapport.md'), 'utf8');
  assert.match(md, /Montserrat.*fonts\.google\.com/);
  assert.match(md, /Photo produit \| image \| non/);
  assert.match(md, /Mettre à jour/);
  assert.match(md, /calques-illustrator\.jsx/);
});

const BUNDLE = join(ROOT, 'skill', 'design-to-psd', 'scripts', 'export.mjs');
test('P5 skill autonome : marche copié ailleurs, sans node_modules', { skip: !existsSync(BUNDLE) && 'lancer npm run build' }, () => {
  const dir = tmp();
  cpSync(join(ROOT, 'skill', 'design-to-psd'), join(dir, 'design-to-psd'), { recursive: true });
  const out = tmp();
  const r = run(join(dir, 'design-to-psd', 'scripts', 'export.mjs'), [AFFICHE, '--out', out, '--all']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readdirSync(out).length, 6); // --all : PSD, Illustrator (SVG + jsx), PDF, aperçu, rapport
});
