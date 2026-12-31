// P16 — Retours : le style s'enrichit de ce que l'utilisateur retient, refuse ou fait corriger.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './helpers.mjs';

const cli = process.env.DTP_CLI ? join(ROOT, process.env.DTP_CLI) : join(ROOT, 'src', 'cli.mjs');
const design = (font, bg) => `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
<g data-layer="Fond" data-type="background"><rect width="1080" height="1080" fill="${bg}"/></g>
<g data-layer="Titre" data-type="text"><text x="80" y="400" font-family="${font}" font-size="120" fill="#FFFFFF">Titre</text></g>
<g data-layer="Texte" data-type="text"><text x="80" y="560" font-family="Inter" font-size="36" fill="#FFFFFF">Une phrase courte ici</text></g>
</svg>`;
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'p16-')), lib = join(dir, 'lib');
  writeFileSync(join(dir, 'a.svg'), design('Anton', '#1B2A41'));
  writeFileSync(join(dir, 'b.svg'), design('Pacifico', '#8A1C1C'));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args, '--dossier', lib], { encoding: 'utf8' });
  const read = () => JSON.parse(run('style', 'Ma marque', '--json').stdout);
  return { dir, lib, run, read, a: join(dir, 'a.svg'), b: join(dir, 'b.svg') };
}

test('P16 retenu est mesuré, refusé ne l’est jamais, le style est créé tout seul', () => {
  const { run, read, a, b } = setup();
  const r = run('retour', 'Ma marque', a, '--verdict', 'retenu', '--type', 'Vœux', '--idee', 'titre seul sur fond bleu');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(run('retour', 'Ma marque', b, '--verdict', 'refusé', '--type', 'Vœux', '--remarque', 'ce n’est pas bon').status, 0);
  const s = read();
  assert.deepEqual(s.sources.map((x) => x.file), ['a.svg']);
  assert.equal(s.summary.fonts.title.family, 'Anton');
  assert.deepEqual(s.retours.map((e) => [e.design, e.verdict]), [['a.svg', 'retenu'], ['b.svg', 'refuse']]);
  const md = run('style', 'Ma marque').stdout;
  assert.match(md, /### Vœux\n\n- \*\*Retenu\*\* \([\d-]+\) : a\.svg : titre seul sur fond bleu\n- \*\*Refusé\*\* \([\d-]+\) : b\.svg\. « ce n’est pas bon »/);
  assert.ok(md.indexOf('## Ce qui a été retenu') < md.indexOf('## Polices'));
});

test('P16 un nouvel avis remplace l’ancien, garde les remarques, et retire le design des mesures', () => {
  const { run, read, a, b } = setup();
  run('retour', 'Ma marque', a, b, '--verdict', 'retenu', '--type', 'citation');
  run('retour', 'Ma marque', b, '--verdict', 'corriger', '--remarque', 'titre trop petit');
  assert.equal(read().sources.length, 2, 'corriger ne change pas les mesures');
  run('retour', 'Ma marque', b, '--verdict', 'refuse', '--remarque', 'finalement non');
  const s = read();
  assert.deepEqual(s.sources.map((x) => x.file), ['a.svg']);
  assert.equal(s.retours.length, 2);
  const e = s.retours.find((x) => x.design === 'b.svg');
  assert.deepEqual([e.verdict, e.type, e.remarques], ['refuse', 'citation', ['titre trop petit', 'finalement non']]);
});

test('P16 règles : ajouter, oublier sans ambiguïté, et analyser-style garde les retours', () => {
  const { run, read, a } = setup();
  assert.equal(run('retour', 'Ma marque', '--note', 'Fonds sombres', '--note', 'Titres sombres').status, 0);
  assert.equal(run('retour', 'Ma marque', '--oublier', 'sombres').status, 2, 'ambigu : rien ne change');
  assert.equal(run('retour', 'Ma marque', '--oublier', 'absent').status, 2);
  assert.equal(read().notes.length, 2);
  assert.equal(run('retour', 'Ma marque', '--oublier', 'fonds sombres', '--note', 'Fonds clairs').status, 0);
  assert.deepEqual(read().notes, ['Titres sombres', 'Fonds clairs']);
  run('retour', 'Ma marque', '--verdict', 'refuse', '--idee', 'confettis plats');
  run('analyser-style', a, '--nom', 'Ma marque');
  assert.equal(read().retours.length, 1);
});

test('P16 commandes incomplètes : message clair, rien n’est écrit', () => {
  const { lib, run, a } = setup();
  for (const args of [['retour'], ['retour', 'X', a], ['retour', 'X', a, '--verdict', 'bof'], ['retour', 'X', '--verdict', 'retenu'], ['retour', 'X', 'absent.psd', '--verdict', 'retenu']]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.ok(r.stderr.trim());
  }
  assert.ok(!existsSync(join(lib, 'styles')));
});

test('P16 coins et ombres d’un PSD : inconnus, donc jamais annoncés comme absents', () => {
  const { dir, run, a } = setup();
  assert.equal(spawnSync(process.execPath, [cli, a, '--psd', '--out', join(dir, 'x')]).status, 0);
  assert.equal(run('retour', 'Ma marque', join(dir, 'x', 'a.psd'), '--verdict', 'retenu').status, 0);
  assert.doesNotMatch(run('style', 'Ma marque').stdout, /Coins droits|Ombres dans/);
});
