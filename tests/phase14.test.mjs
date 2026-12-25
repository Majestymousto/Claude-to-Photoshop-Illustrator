// P14 — Profil de style : apprendre les habitudes de l'utilisateur à partir de ses designs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { ROOT } from './helpers.mjs';
import { parseColor } from '../src/svg-utils.mjs';

const cli = process.env.DTP_CLI ? join(ROOT, process.env.DTP_CLI) : join(ROOT, 'src', 'cli.mjs');
const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const tmp = () => mkdtempSync(join(tmpdir(), 'p14-'));
const near = (a, b, tol = 30) => { const x = parseColor(a), y = parseColor(b); return x && y && Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b) <= tol; };

/** A design in "my style": dark navy background, red band, yellow accent, Anton title in capitals, Inter body, centred. */
function myDesign(title, body, w = 1080, h = 1350) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<g data-layer="Fond" data-type="background"><rect width="${w}" height="${h}" fill="#1B2A41"/></g>
<g data-layer="Bande" data-type="shape"><rect x="0" y="${h * 0.62}" width="${w}" height="${h * 0.2}" fill="#E63946"/></g>
<g data-layer="Pastille" data-type="shape"><circle cx="${w * 0.8}" cy="${h * 0.2}" r="${w * 0.09}" fill="#F1C453"/></g>
<g data-layer="Titre" data-type="text"><text x="${w / 2}" y="${h * 0.4}" font-family="Anton" font-size="120" fill="#FFFFFF" text-anchor="middle">${title}</text></g>
<g data-layer="Texte" data-type="text"><text x="${w / 2}" y="${h * 0.5}" font-family="Inter" font-size="36" fill="#F5F5F5" text-anchor="middle">${body}</text></g>
<g data-layer="Pied" data-type="text"><text x="${w / 2}" y="${h * 0.93}" font-family="Inter" font-size="30" fill="#F5F5F5" text-anchor="middle">www.exemple.ne</text></g>
</svg>`;
}

function setup() {
  const dir = tmp();
  writeFileSync(join(dir, 'a.svg'), myDesign('SOLDES D’ÉTÉ', 'Toute la boutique à moitié prix'));
  writeFileSync(join(dir, 'b.svg'), myDesign('NOUVEAUTÉS', 'Arrivage de la semaine en magasin', 1080, 1920));
  return dir;
}

test('P14 deux designs SVG : polices par rôle, majuscules, proportions, couleurs par rôle, alignement', () => {
  const dir = setup(), lib = join(dir, 'lib');
  const r = run(['analyser-style', join(dir, 'a.svg'), join(dir, 'b.svg'), '--nom', 'Mon style', '--dossier', lib, '--json']);
  assert.equal(r.status, 0, r.stderr);
  const p = JSON.parse(r.stdout).profile.summary;
  assert.deepEqual([p.fonts.title.family, p.fonts.title.weight, p.fonts.title.upper, p.fonts.title.of], ['Anton', 400, 2, 2]);
  assert.deepEqual([p.fonts.body.family, p.fonts.body.weight], ['Inter', 400]);
  assert.equal(p.fonts.ratio, 3.3);
  assert.ok(near(p.colors.fond, '#1B2A41'), p.colors.fond);
  assert.ok(near(p.colors.principale, '#E63946'), p.colors.principale);
  assert.ok(near(p.colors.secondaire, '#F1C453'), p.colors.secondaire);
  assert.ok(near(p.colors.texte, '#FFFFFF', 20), p.colors.texte);
  assert.equal(p.colors.dark, true);
  assert.equal(p.layout.align, 'middle');
  assert.ok(existsSync(join(lib, 'styles', 'mon-style.md')) && existsSync(join(lib, 'styles', 'mon-style.json')));
  const md = readFileSync(join(lib, 'styles', 'mon-style.md'), 'utf8');
  assert.match(md, /Titres : Anton 400, en MAJUSCULES dans 2 design\(s\) sur 2/);
  assert.match(md, /3,3 × la taille du texte courant/);
  assert.match(md, /Alignement : centré/);
});

test('P14 le même design donné en PSD, en PDF et en image donne le même style', () => {
  const dir = setup(), lib = join(dir, 'lib');
  assert.equal(run([join(dir, 'a.svg'), '--psd', '--pdf', '--out', join(dir, 'x')]).status, 0);
  for (const [f, kind] of [['a.psd', 'psd'], ['a.pdf', 'pdf'], ['a-apercu.png', 'image']]) {
    const r = run(['analyser-style', join(dir, 'x', f), '--nom', `t-${kind}`, '--dossier', lib, '--json']);
    assert.equal(r.status, 0, r.stderr);
    const prof = JSON.parse(r.stdout).profile;
    assert.equal(prof.sources[0].kind, kind);
    assert.ok(near(prof.summary.colors.fond, '#1B2A41'), `${kind} fond ${prof.summary.colors.fond}`);
    assert.ok(near(prof.summary.colors.principale, '#E63946'), `${kind} principale ${prof.summary.colors.principale}`);
    if (kind !== 'image') assert.deepEqual([prof.summary.fonts.title.family, prof.summary.fonts.body.family], ['Anton', 'Inter'], kind);
    else assert.equal(prof.summary.fonts.title, null);
  }
});

test('P14 mes règles passent en premier ; ajouter des designs ou des règles plus tard', () => {
  const dir = setup(), lib = join(dir, 'lib');
  assert.equal(run(['analyser-style', join(dir, 'a.svg'), '--nom', 'Mon style', '--note', 'Titres toujours en gras', '--dossier', lib]).status, 0);
  // A rule alone: the designs already learnt stay.
  assert.equal(run(['analyser-style', '--nom', 'Mon style', '--note', 'Jamais plus de 3 couleurs', '--dossier', lib]).status, 0);
  // --ajouter: one more design, the first one stays.
  assert.equal(run(['analyser-style', join(dir, 'b.svg'), '--nom', 'Mon style', '--ajouter', '--dossier', lib]).status, 0);
  const s = JSON.parse(run(['style', 'Mon style', '--dossier', lib, '--json']).stdout);
  assert.deepEqual(s.notes, ['Titres toujours en gras', 'Jamais plus de 3 couleurs']);
  assert.deepEqual(s.sources.map((x) => x.file), ['a.svg', 'b.svg']);
  const md = run(['style', 'Mon style', '--dossier', lib]).stdout;
  assert.ok(md.indexOf('## Mes règles') < md.indexOf('## Polices'), 'les règles avant le reste');
  assert.match(md, /- Titres toujours en gras\n- Jamais plus de 3 couleurs/);
  const list = JSON.parse(run(['styles', '--dossier', lib, '--json']).stdout).styles;
  assert.deepEqual(list.map((x) => [x.nom, x.designs, x.notes]), [['Mon style', 2, 2]]);
  // Without --ajouter, new designs replace the old ones (rules stay).
  run(['analyser-style', join(dir, 'b.svg'), '--nom', 'Mon style', '--dossier', lib]);
  const s2 = JSON.parse(run(['style', 'Mon style', '--dossier', lib, '--json']).stdout);
  assert.deepEqual(s2.sources.map((x) => x.file), ['b.svg']);
  assert.equal(s2.notes.length, 2);
});

test('P14 un modèle rempli avec mon style prend mes couleurs et mes polices ; une fiche client passe avant', () => {
  const dir = setup(), lib = join(dir, 'lib');
  run(['analyser-style', join(dir, 'a.svg'), join(dir, 'b.svg'), '--nom', 'Mon style', '--dossier', lib]);
  const prof = JSON.parse(run(['style', 'Mon style', '--dossier', lib, '--json']).stdout).summary;
  writeFileSync(join(dir, 'v.json'), JSON.stringify({ titre: 'Fête des mères', prix: '7 500 FCFA', photo: join(ROOT, 'tests', 'modeles', 'paysage.jpg') }));
  const r = run(['remplir', 'promo', '--donnees', join(dir, 'v.json'), '--style', 'Mon style', '--dossier', lib, '--out', join(dir, 'o')]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const svg = readFileSync(join(dir, 'o', 'promo.svg'), 'utf8');
  assert.match(svg, new RegExp(`<polygon[^>]*fill="${prof.colors.principale}"`));
  assert.match(svg, new RegExp(`<rect width="1080" height="1080" fill="${prof.colors.fond}"`));
  assert.match(svg, /data-layer="Titre"[^>]*><text[^>]*font-family="Anton"/);
  assert.match(svg, /data-layer="Sous-titre"|data-layer="Contact"|data-layer="Prix"/);
  const c = run(['remplir', 'promo', '--donnees', join(dir, 'v.json'), '--style', 'Mon style', '--client', join(ROOT, 'tests', 'modeles', 'soleil.json'), '--dossier', lib, '--out', join(dir, 'o2')]);
  assert.equal(c.status, 0, c.stdout + c.stderr);
  const svg2 = readFileSync(join(dir, 'o2', 'promo-boulangerie-soleil.svg'), 'utf8');
  assert.match(svg2, /<polygon[^>]*fill="#FFD23F"/, 'couleur du client');
  assert.match(svg2, /data-layer="Titre"[^>]*><text[^>]*font-family="Playfair Display"/, 'police du client');
  assert.equal(run(['remplir', 'promo', '--style', 'Inconnu', '--dossier', lib]).status, 2);
});

test('P14 entrées refusées avec un message clair', () => {
  const dir = setup(), lib = join(dir, 'lib');
  writeFileSync(join(dir, 'notes.txt'), 'bonjour');
  const png = new PNG({ width: 4, height: 4 }); png.data.fill(200);
  writeFileSync(join(dir, 'p.png'), PNG.sync.write(png));
  assert.equal(run(['analyser-style', join(dir, 'a.svg'), '--dossier', lib]).status, 2, 'sans nom');
  assert.equal(run(['analyser-style', '--nom', 'X', '--dossier', lib]).status, 2, 'ni design ni règle');
  const r = run(['analyser-style', join(dir, 'notes.txt'), join(dir, 'p.png'), '--nom', 'X', '--dossier', lib]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /notes\.txt : format non lu/);
});
