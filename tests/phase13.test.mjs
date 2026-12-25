// P13 — Modèles à remplir et fiches clients.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { ROOT, setupRenderer } from './helpers.mjs';
import { renderSvgText } from '../src/render.mjs';
import { readFields, checkLegibility, contrastRatio } from '../src/templates.mjs';
import { parseXml, parseColor } from '../src/svg-utils.mjs';
import { readPsdNoCanvas } from '../src/import-psd.mjs';

const cli = process.env.DTP_CLI ? join(ROOT, process.env.DTP_CLI) : join(ROOT, 'src', 'cli.mjs');
const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const tmp = () => mkdtempSync(join(tmpdir(), 'p13-'));
const FIX = join(ROOT, 'tests', 'modeles');
const MODELES = join(ROOT, 'skill', 'design-to-psd', 'modeles');
const NAMES = ['promo', 'menu', 'evenement', 'carte-de-visite', 'story'];
const fieldsOf = (n) => readFields(parseXml(readFileSync(join(MODELES, `${n}.svg`), 'utf8')).root);

/** Fills a template; returns { status, out, svg, json, files }. */
function fill(name, values, extra = []) {
  const dir = tmp();
  const data = join(dir, 'valeurs.json');
  writeFileSync(data, JSON.stringify(values));
  const r = run(['remplir', name, '--donnees', data, '--out', join(dir, 'o'), '--dossier', join(dir, 'lib'), '--json', ...extra]);
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* not JSON */ }
  const base = values._nom || null;
  const o = join(dir, 'o');
  const files = existsSync(o) ? readdirSync(o) : [];
  const svgFile = files.find((f) => f.endsWith('.svg') && !f.includes('illustrator'));
  return { status: r.status, stderr: r.stderr, stdout: r.stdout, json, out: o, files, svg: svgFile ? readFileSync(join(o, svgFile), 'utf8') : null, base };
}

/** Text of a layer as written in the SVG (lines joined by a space). */
function layerText(svg, layer) {
  const i = svg.indexOf(`data-layer="${layer}"`);
  if (i < 0) return null;
  const g = svg.slice(i, svg.indexOf('</g>', i));
  const t = /<text[^>]*>([\s\S]*?)<\/text>/.exec(g);
  if (!t) return null;
  const spans = [...t[1].matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((m) => m[1]);
  const raw = spans.length ? spans.join(' ') : t[1];
  return raw.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&apos;/g, '\'');
}
const lineCount = (svg, layer) => { const i = svg.indexOf(`data-layer="${layer}"`); const g = svg.slice(i, svg.indexOf('</g>', i)); return Math.max(1, (g.match(/<tspan/g) || []).length); };

/** Ink box of one layer: render with and without it. */
function inkBox(svg, layer) {
  const without = svg.replace(new RegExp(`<g data-layer="${layer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>[\\s\\S]*?</text></g>`), '');
  const a = renderSvgText(svg, 1), b = renderSvgText(without, 1);
  let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
    const i = (y * a.width + x) * 4;
    if (Math.abs(a.pixels[i] - b.pixels[i]) + Math.abs(a.pixels[i + 1] - b.pixels[i + 1]) + Math.abs(a.pixels[i + 2] - b.pixels[i + 2]) > 90) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  return x1 < 0 ? null : { w: x1 - x0 + 1, h: y1 - y0 + 1, x0, x1, y0, y1 };
}

/** Bounding box of the pure green test square in a PNG. */
function greenBox(pngFile) {
  const p = PNG.sync.read(readFileSync(pngFile));
  let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const i = (y * p.width + x) * 4;
    if (p.data[i] < 50 && p.data[i + 1] > 170 && p.data[i + 2] < 90) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  return x1 < 0 ? null : { w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const SHORT = { titre: 'Promo', nom: 'Awa', nom_contact: 'Ali Sow', prix: '500 F', date: 'Lundi 3 mai', lieu: 'Niamey', telephone: '+227 90 11 22 33', plat_1: 'Riz', prix_1: '1 000 F' };
const LONG = {
  titre: 'Grande vente exceptionnelle de fin d’année sur toute la boutique, en magasin comme sur le site, pendant trois semaines',
  sous_titre: 'Des centaines d’articles à prix cassés, livraison gratuite dès deux articles achetés dans toute la ville',
  nom: 'Restaurant traditionnel familial de la grande place du marché central',
  nom_contact: 'Mariama Abdoulaye Ousmane Diallo-Traoré',
  prix: '1 250 000 FCFA TTC', date: 'Du samedi 14 février au dimanche 22 février 2027',
  lieu: 'Grand Palais des Congrès et des Expositions, salle Kountché, Niamey', telephone: '+227 90 11 22 33 / +227 96 44 55 66',
  plat_1: 'Thiéboudienne au poisson frais et légumes de saison du jardin', prix_1: '3 500 FCFA',
  description_1: 'Riz cuit dans un bouillon de tomates, poisson farci au persil, carottes, chou, manioc et aubergine, servi avec du citron vert et du piment',
  texte: 'Pain frais, confiture maison, beurre fermier, jus d’orange pressé et salade de fruits de saison, livrés chez vous chaque matin avant huit heures, sept jours sur sept, partout en ville.',
  accroche: 'Nouveau chaque semaine dans votre quartier', bouton: 'Commander tout de suite sur WhatsApp ou par téléphone',
  fonction: 'Directrice artistique et responsable de la communication', adresse: 'Quartier Plateau, avenue de la République, immeuble Sahel, 3e étage, porte 12, Niamey',
};
const ACCENTS = { titre: 'Élégance d’été à Noël : œufs, ça, déjà ! Ñandú über', nom: 'Crêperie Ñoël & Çà', nom_contact: 'Hélène Bœuf-Ünal', prix: '9 999 €', date: 'Août 2027 — 1ᵉʳ jour', lieu: 'Hôtel Gaweye, Niamey', telephone: '+227 90 00 00 00', plat_1: 'Crème brûlée à l’œuf', prix_1: '2 000 F' };
const NEVER_CUT = (v, f) => (f.upper ? v.toLocaleUpperCase('fr') : v).replace(/\s+/g, ' ');

before(async () => { await setupRenderer(); });

test('P13 les 5 modèles sont valides et listés, avec leurs champs', () => {
  const r = run(['modeles', '--dossier', tmp(), '--json']);
  assert.equal(r.status, 0, r.stderr);
  const names = JSON.parse(r.stdout).templates.map((t) => t.name).sort();
  assert.deepEqual(names, [...NAMES].sort());
  for (const n of NAMES) {
    assert.equal(run(['check', join(MODELES, `${n}.svg`)]).status, 0, n);
    const f = run(['champs', n, '--dossier', tmp(), '--json']);
    const j = JSON.parse(f.stdout);
    assert.ok(j.fields.length >= 5, n);
    for (const fl of j.fields) { assert.ok(fl.label, `${n}/${fl.name} libellé`); if (fl.kind === 'text') assert.ok(fl.example, `${n}/${fl.name} exemple`); }
    assert.ok(j.fields.some((fl) => fl.required), `${n} a des champs obligatoires`);
  }
});

for (const n of NAMES) {
  test(`P13 ${n} : texte court, texte long, accents — rien n’est coupé, rien ne déborde sans avertissement`, () => {
    const fields = fieldsOf(n).filter((f) => f.kind === 'text');
    for (const [label, set] of [['court', SHORT], ['long', LONG], ['accents', ACCENTS]]) {
      const values = {};
      for (const f of fields) values[f.name] = set[f.name] ?? (label === 'long' ? `${f.example} ${f.example} ${f.example}` : f.example);
      for (const f of fieldsOf(n).filter((x) => x.kind === 'image' && x.required)) values[f.name] = join(FIX, 'paysage.jpg');
      const r = fill(n, values);
      assert.equal(r.status, 0, `${n}/${label} : ${r.stdout}${r.stderr}`);
      const tooLong = new Set(r.json.notes.filter((x) => x.code === 'TEXT_TOO_LONG').map((x) => x.layer));
      for (const f of fields) {
        const got = layerText(r.svg, f.layer);
        assert.equal(got, NEVER_CUT(values[f.name], f), `${n}/${label}/${f.name} : texte modifié`);
        if (tooLong.has(f.layer)) continue;
        const box = inkBox(r.svg, f.layer);
        assert.ok(box, `${n}/${label}/${f.name} visible`);
        assert.ok(box.w <= f.width + 4, `${n}/${label}/${f.name} : ${box.w} px pour ${f.width} px, sans avertissement`);
        assert.ok(lineCount(r.svg, f.layer) <= f.lines, `${n}/${label}/${f.name} : trop de lignes sans avertissement`);
      }
      if (label === 'court') assert.equal(tooLong.size, 0, `${n} : texte court signalé trop long`);
      if (label === 'long') assert.ok(r.json.notes.some((x) => ['TEXT_SHRUNK', 'TEXT_TOO_LONG'].includes(x.code)), `${n} : texte long ni réduit ni signalé`);
      for (const x of r.json.notes.filter((y) => y.code === 'TEXT_TOO_LONG')) assert.match(x.message, /TROP LONG.*Rien n’a été coupé/);
    }
  });
}

for (const n of NAMES.filter((x) => fieldsOf(x).some((f) => f.kind === 'image' && f.genre === 'photo'))) {
  test(`P13 ${n} : photo portrait puis paysage, recadrée sans déformation`, () => {
    const photo = fieldsOf(n).find((f) => f.kind === 'image' && f.genre === 'photo');
    for (const file of ['portrait.jpg', 'paysage.jpg']) {
      const values = Object.fromEntries(fieldsOf(n).filter((f) => f.kind === 'text').map((f) => [f.name, f.example]));
      values[photo.name] = join(FIX, file);
      const r = fill(n, values);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.ok(r.json.notes.some((x) => x.code === 'IMAGE_CROPPED' && x.layer === photo.layer), 'recadrage signalé');
      // The frame keeps its size and the photo is not stretched: the test square stays square.
      assert.match(r.svg, new RegExp(`<image x="${photo.frame.x}" y="${photo.frame.y}" width="${photo.frame.width}" height="${photo.frame.height}" preserveAspectRatio="xMidYMid slice"`));
      const png = r.files.find((f) => f.endsWith('-apercu.png'));
      const g = greenBox(join(r.out, png));
      assert.ok(g, 'carré de test visible');
      // Expected side of the square once the photo covers the frame (cover = the larger scale).
      const [iw, ih] = file === 'portrait.jpg' ? [1200, 1800] : [2000, 1125];
      const k = Math.max(photo.frame.width / iw, photo.frame.height / ih);
      const side = Math.floor(Math.min(iw, ih) / 3) * k;
      assert.ok(Math.abs(g.w - side) <= 3, `${file} : largeur ${g.w} au lieu de ${side.toFixed(1)}`);
      // Height: same as the width (no stretch), unless a fade drawn over the photo hides its bottom.
      assert.ok(Math.abs(g.h - g.w) <= 3 || (n === 'evenement' && g.h < g.w), `${file} : ${g.w}×${g.h}, photo déformée`);
      // Original file kept (no re-encoding): JPEG data in the SVG.
      assert.match(r.svg, /href="data:image\/jpeg;base64,/);
    }
  });
}

test('P13 information obligatoire manquante : une seule question qui regroupe tout, rien n’est inventé', () => {
  const r = fill('promo', {});
  assert.equal(r.status, 3);
  assert.deepEqual(r.json.missing.map((m) => m.name).sort(), ['photo', 'prix', 'titre']);
  assert.equal(r.json.question.split('\n').length, 1);
  assert.match(r.json.question, /il me manque : .*titre.*photo|il me manque : .*photo.*titre/i);
  assert.equal(r.files.length, 0, 'rien n’est produit');
  const t = spawnSync(process.execPath, [cli, 'remplir', 'promo', '--dossier', tmp()], { encoding: 'utf8' });
  assert.equal(t.status, 3);
  assert.equal(t.stdout.trim().split('\n').length, 1);
  // Menu: a dish without its price is not accepted (the price is never invented).
  const m = fill('menu', { nom: 'Chez Awa', plat_1: 'Riz', prix_1: '1 000 F', plat_2: 'Poulet' });
  assert.equal(m.status, 3);
  assert.deepEqual(m.json.missing.map((x) => x.name), ['prix_2']);
  assert.ok(m.json.missing[0].sensitive);
});

test('P13 champ facultatif vide : calque retiré avec ce qui va avec ; l’exemple n’est jamais utilisé', () => {
  const r = fill('menu', { nom: 'Chez Awa', plat_1: 'Riz', prix_1: '1 000 F' });
  assert.equal(r.status, 0, r.stdout);
  for (const l of ['Plat 2', 'Prix 2', 'Description 2', 'Filet 2', 'Plat 6', 'Téléphone', 'Logo', 'Sous-titre']) assert.ok(!r.svg.includes(`data-layer="${l}"`), l);
  const shown = r.svg.replace(/ data-champ-exemple="[^"]*"/g, '');
  assert.ok(!shown.includes('Thiéboudienne') && !shown.includes('3 500 F'), 'exemple réutilisé');
  assert.ok(r.svg.includes('data-layer="Rubrique"'), 'rubrique gardée (defaut=garder)');
});

test('P13 deux fiches clients aux couleurs opposées sur le même modèle : couleurs, polices, lisibilité', () => {
  const values = { titre: 'Pain au chocolat offert', prix: '1 500 FCFA', photo: join(FIX, 'portrait.jpg'), remise: '-20%' };
  const res = {};
  for (const c of ['soleil', 'nuit']) {
    const r = fill('promo', values, ['--client', join(FIX, `${c}.json`)]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    res[c] = r;
    const sheet = JSON.parse(readFileSync(join(FIX, `${c}.json`), 'utf8'));
    assert.match(r.svg, new RegExp(`<polygon[^>]*fill="${sheet.couleurs.principale}"`), 'couleur principale');
    assert.match(r.svg, new RegExp(`<rect width="1080" height="1080" fill="${sheet.couleurs.fond}"`), 'fond');
    assert.match(r.svg, new RegExp(`data-layer="Titre"[^>]*><text[^>]*font-family="${sheet.polices.titre}"`), 'police du titre');
    assert.ok(layerText(r.svg, 'Contact') === sheet.telephone, 'téléphone de la fiche');
    // After the fill, every text is readable on its background.
    const left = checkLegibility(r.svg, { render: (s) => renderSvgText(s, 0.5), fix: false });
    assert.deepEqual(left.notes, [], `${c} : ${JSON.stringify(left.notes)}`);
  }
  // Light client: white texts on a yellow panel had to change, to the client's own text colour.
  const fixed = res.soleil.json.notes.filter((x) => x.code === 'TEXT_COLOR_FIXED');
  assert.ok(fixed.some((x) => x.layer === 'Titre' && x.to === '#2B2B2B'), JSON.stringify(fixed));
  assert.ok(!res.nuit.json.notes.some((x) => x.code === 'TEXT_COLOR_FIXED' && x.layer === 'Titre'));
  assert.ok(contrastRatio(parseColor('#2B2B2B'), parseColor('#FFD23F')) > 4.5);
});

test('P13 modèle rempli → PSD et PDF : polices, tailles et calques corrects', () => {
  const r = fill('carte-de-visite', { nom_contact: 'Hélène Bœuf', telephone: '+227 90 11 22 33', email: 'helene@exemple.ne', logo: join(FIX, 'logo.png') }, ['--psd', '--pdf', '--client', join(FIX, 'nuit.json')]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const base = r.files.find((f) => f.endsWith('.psd')).replace(/\.psd$/, '');
  const psd = readPsdNoCanvas(readFileSync(join(r.out, `${base}.psd`)));
  assert.equal(psd.width, 1004); assert.equal(psd.height, 650);
  assert.equal(Math.round(psd.imageResources.resolutionInfo.horizontalResolution), 300);
  const flat = []; const walk = (ls) => ls.forEach((l) => { flat.push(l); if (l.children) walk(l.children); }); walk(psd.children);
  const byName = Object.fromEntries(flat.map((l) => [l.name, l]));
  assert.equal(byName['Nom'].text.text.replace(/\r/g, ''), 'Hélène Bœuf');
  assert.equal(byName['Nom'].text.style.font.name, 'BebasNeue-Regular');
  assert.equal(byName['Téléphone'].text.style.font.name, 'Inter-SemiBold');
  assert.equal(Math.round(byName['Téléphone'].text.style.fontSize), 32);
  assert.ok(byName['Logo'] && byName['Entreprise'] && !byName['Site'], 'calques attendus');
  const pdf = readFileSync(join(r.out, `${base}.pdf`)).toString('latin1');
  for (const f of ['BebasNeue-Regular', 'Inter-SemiBold', 'Inter-Regular']) assert.match(pdf, new RegExp(`/BaseFont /[A-Z]{6}\\+${f}`), f);
  const mb = /\/MediaBox \[([^\]]+)\]/.exec(pdf)[1].trim().split(/\s+/).map(Number);
  assert.ok(Math.abs(mb[2] / 72 * 25.4 - 85) < 0.05 && Math.abs(mb[3] / 72 * 25.4 - 55) < 0.05, `${mb}`);
});

test('P13 aperçu d’abord : sans option, seulement le SVG rempli, l’aperçu et le rapport', () => {
  const r = fill('evenement', { titre: 'Nuit du Sahel', date: 'Samedi 14 février 2027', lieu: 'Niamey' });
  assert.equal(r.status, 0);
  assert.deepEqual(r.files.map((f) => f.replace(/^.*?(-apercu\.png|\.svg|rapport\.md)$/, '$1')).sort(), ['-apercu.png', '.svg', 'rapport.md']);
  assert.match(readFileSync(join(r.out, 'rapport.md'), 'utf8'), /## Modèle[\s\S]*« Photo » : champ facultatif vide/);
});

test('P13 enregistrer un de mes designs comme modèle, dans mon dossier hors du skill', () => {
  const lib = tmp();
  const s = run(['enregistrer-modele', join(ROOT, 'examples', '01-affiche-promo.svg'), '--nom', 'Mon affiche', '--dossier', lib, '--json']);
  assert.equal(s.status, 0, s.stderr);
  const j = JSON.parse(s.stdout);
  assert.ok(existsSync(join(lib, 'modeles', 'mon-affiche.svg')));
  const prix = j.created.find((c) => c.layer === 'Prix');
  assert.equal(prix.genre, 'prix'); assert.equal(prix.required, true);
  assert.equal(run(['enregistrer-modele', join(ROOT, 'examples', '01-affiche-promo.svg'), '--nom', 'Mon affiche', '--dossier', lib]).status, 1, 'pas d’écrasement sans --remplacer');
  const l = JSON.parse(run(['modeles', '--dossier', lib, '--json']).stdout).templates.find((t) => t.name === 'mon-affiche');
  assert.equal(l.origin, 'perso');
  const dir = tmp(); writeFileSync(join(dir, 'v.json'), JSON.stringify({ titre: 'Fête des mères' }));
  const miss = run(['remplir', 'mon-affiche', '--donnees', join(dir, 'v.json'), '--dossier', lib, '--out', join(dir, 'o')]);
  assert.equal(miss.status, 3, 'le prix d’origine n’est pas réutilisé');
  writeFileSync(join(dir, 'v.json'), JSON.stringify({ titre: 'Fête des mères', prix: '7 500 FCFA' }));
  const ok = run(['remplir', 'mon-affiche', '--donnees', join(dir, 'v.json'), '--dossier', lib, '--out', join(dir, 'o'), '--json']);
  assert.equal(ok.status, 0, ok.stdout);
  const svg = readFileSync(join(dir, 'o', 'mon-affiche.svg'), 'utf8');
  assert.equal(layerText(svg, 'Titre'), 'Fête des mères');
  assert.equal(layerText(svg, 'Sous-titre'), 'Tous les plats à emporter', 'texte non fourni gardé');
  // A library inside the skill folder is refused (an update would erase it).
  const bad = run(['modeles', '--dossier', join(ROOT, 'skill', 'design-to-psd', 'perso')]);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /mise à jour/);
});

test('P13 fiches clients enregistrées dans mon dossier et utilisées par leur nom', () => {
  const lib = tmp();
  assert.equal(run(['enregistrer-client', join(FIX, 'soleil.json'), '--dossier', lib]).status, 0);
  assert.ok(existsSync(join(lib, 'clients', 'boulangerie-soleil.json')));
  assert.ok(existsSync(join(lib, 'clients', 'boulangerie-soleil-logo.png')), 'logo copié');
  const list = JSON.parse(run(['clients', '--dossier', lib, '--json']).stdout).clients;
  assert.deepEqual(list.map((c) => c.nom), ['Boulangerie Soleil']);
  const dir = tmp(); writeFileSync(join(dir, 'v.json'), JSON.stringify({ titre: 'Bon appétit', texte: 'Croissants tout chauds', photo: join(FIX, 'paysage.jpg') }));
  const r = run(['remplir', 'story', '--donnees', join(dir, 'v.json'), '--client', 'Boulangerie Soleil', '--dossier', lib, '--out', join(dir, 'o'), '--json']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const svg = readFileSync(join(dir, 'o', 'story-boulangerie-soleil.svg'), 'utf8');
  assert.equal(layerText(svg, 'Réseau'), '@boulangerie.soleil');
  assert.match(svg, /data-layer="Logo"[^>]*><image[^>]*href="data:image\/png/);
  // A sheet with a wrong colour is refused with a clear message.
  writeFileSync(join(dir, 'bad.json'), JSON.stringify({ nom: 'X', couleurs: { principale: 'rouge vif' } }));
  const bad = run(['enregistrer-client', join(dir, 'bad.json'), '--dossier', lib]);
  assert.equal(bad.status, 1); assert.match(bad.stderr, /couleur « principale » illisible/);
});
