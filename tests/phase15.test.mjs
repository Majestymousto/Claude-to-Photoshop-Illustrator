// P15 — Déclinaison d'un design par format et par réseau, fiche partagée avec publier-reseaux.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { ROOT, setupRenderer } from './helpers.mjs';
import { declineDesign, checkLayout, FORMATS } from '../src/decline.mjs';
import { validateSvg } from '../src/validate.mjs';
import { renderSvgText } from '../src/render.mjs';
import { encodePng } from '../src/png.mjs';

const cli = process.env.DTP_CLI ? join(ROOT, process.env.DTP_CLI) : join(ROOT, 'src', 'cli.mjs');
const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const tmp = () => mkdtempSync(join(tmpdir(), 'p15-'));
let fonts;
before(async () => { fonts = await setupRenderer(); });

/** Opaque photo with many colours, red disc in the centre to measure distortion. */
const photo = (w, h) => {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(Math.hypot(x - w / 2, y - h / 2) < 30 ? [255, 0, 0, 255] : [60, 100 + Math.round((80 * x) / w), 90 + Math.round((120 * y) / h), 255], (y * w + x) * 4);
  return `data:image/png;base64,${encodePng(w, h, d).toString('base64')}`;
};
const layer = (name, type, inner) => `<g data-layer="${name}" data-type="${type}">${inner}</g>`;
const text = (name, x, y, size, value, fill = '#FFFFFF', anchor = 'middle') => layer(name, 'text', `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Montserrat" font-weight="700" font-size="${size}" fill="${fill}">${value}</text>`);
const page = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">${inner}</svg>`;
const poster = () => page([
  layer('Fond', 'background', '<rect width="1080" height="1080" fill="#FFFFFF"/>'),
  layer('Photo', 'image', `<image x="0" y="0" width="1080" height="940" href="${photo(216, 188)}"/>`),
  text('Titre', 540, 650, 70, 'EAU POUR TOUS'), text('Sous-titre', 540, 720, 34, 'Une fête, un village'),
  layer('Bandeau', 'shape', '<rect x="0" y="930" width="1080" height="150" fill="#1B5E20"/>'),
  text('Site', 1030, 1015, 36, 'exemple.org', '#FFFFFF', 'end'), text('Compte', 50, 1015, 30, '@exemple', '#FFFFFF', 'start'),
].join(''));

/** Bounding box of the pixels that satisfy `test`, in px of the page. */
function find(svg, ok, k = 0.5) {
  const r = renderSvgText(svg, k);
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let i = 0; i < r.pixels.length; i += 4) if (ok(r.pixels[i], r.pixels[i + 1], r.pixels[i + 2])) { const p = i / 4, x = p % r.width, y = (p - x) / r.width; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0: x0 / k, y0: y0 / k, x1: (x1 + 1) / k, y1: (y1 + 1) / k };
}
const red = (r, g, b) => r > 200 && g < 60 && b < 60, green = (r, g, b) => Math.abs(r - 27) < 6 && Math.abs(g - 94) < 6 && Math.abs(b - 32) < 6;

test('P15 chaque format : design valide, photo sans déformation, bandeau collé en bas, rien ne sort', () => {
  for (const f of ['portrait', 'story', 'paysage']) {
    const F = FORMATS[f], { svg } = declineDesign(poster(), f);
    const v = validateSvg(svg, { fonts: fonts.list });
    assert.ok(v.ok, `${f} : ${v.errors.map((e) => e.message)}`);
    assert.deepEqual([v.scene.width, v.scene.height], [F.width, F.height]);
    assert.deepEqual(checkLayout(svg, f), [], f);
    const disc = find(svg.replace(/<g data-layer="(Titre|Sous-titre)".*?<\/g>/g, ''), red);
    assert.ok(Math.abs((disc.x1 - disc.x0) / (disc.y1 - disc.y0) - 1) < 0.05, `${f} : photo déformée`);
    const band = find(svg, green);
    assert.deepEqual([band.x0, band.x1, band.y1], [0, F.width, F.height], f);
  }
});

test('P15 story : textes et bandeau hors des zones couvertes par les applications', () => {
  const { svg } = declineDesign(poster(), 'story');
  const white = find(svg, (r, g, b) => r > 250 && g > 250 && b > 250);
  assert.ok(white.y0 >= 270 && white.y1 <= 1920 - 310, JSON.stringify(white));
});

test('P15 un texte reste sur son bouton et sous son titre', () => {
  const svg = page(layer('Fond', 'background', '<rect width="1080" height="1080" fill="#FFFFFF"/>') + text('Titre', 540, 300, 80, 'BONJOUR', '#111111')
    + layer('Bouton', 'shape', '<rect x="340" y="700" width="400" height="100" rx="50" fill="#1B5E20"/>') + text('Texte du bouton', 540, 765, 36, 'Commander', '#FF0000'));
  for (const f of ['portrait', 'story', 'paysage']) {
    const out = declineDesign(svg, f).svg, b = find(out, green), t = find(out, red);
    assert.ok(t.x0 > b.x0 && t.x1 < b.x1 && t.y0 > b.y0 && t.y1 < b.y1, f);
    assert.ok(Math.abs((b.x0 + b.x1) / 2 - FORMATS[f].width / 2) < 4, `${f} : bouton décentré`);
  }
});

test('P15 photo sur un côté : passe au-dessus du texte en story ; images et textes côte à côte en paysage', () => {
  const side = page(layer('Fond', 'background', '<rect width="1080" height="1080" fill="#1B5E20"/>') + layer('Photo', 'image', `<image x="540" y="0" width="540" height="1080" href="${photo(108, 216)}"/>`) + text('Titre', 60, 500, 60, 'DURER', '#FFFFFF', 'start'));
  const story = declineDesign(side, 'story');
  assert.ok(story.notes.some((n) => n.code === 'PHOTO_ON_TOP'));
  assert.ok(find(story.svg, (r, g, b) => r > 250 && g > 250 && b > 250).y0 > find(story.svg, red).y1);
  const stack = page(layer('Fond', 'background', '<rect width="1080" height="1080" fill="#1B5E20"/>') + layer('Photo', 'image', `<image x="240" y="100" width="600" height="500" href="${photo(120, 100)}"/>`) + text('Titre', 540, 760, 60, 'CÔTE À CÔTE'));
  const wide = declineDesign(stack, 'paysage');
  assert.ok(wide.notes.some((n) => n.code === 'TWO_COLUMNS'));
  assert.ok(find(wide.svg, (r, g, b) => r > 250 && g > 250 && b > 250).x0 > find(wide.svg, red).x1);
});

test('P15 contrôle : signale un texte qui sort, trop petit, superposé ou sous les boutons', () => {
  const bad = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">${layer('Fond', 'background', '<rect width="1080" height="1920" fill="#FFFFFF"/>')}${text('Sort', 1060, 900, 60, 'DEHORS', '#111111')}${text('Petit', 540, 1000, 12, 'minuscule', '#111111')}${text('Haut', 540, 120, 60, 'CACHÉ', '#111111')}${text('A', 300, 1300, 60, 'DESSUS', '#111111')}${text('B', 320, 1310, 60, 'DESSOUS', '#111111')}</svg>`;
  const codes = checkLayout(bad, 'story').map((n) => `${n.code}:${n.layer}`);
  assert.deepEqual(codes.sort(), ['LAYER_OUT:Sort', 'TEXT_OVERLAP:A', 'TEXT_SMALL:Petit', 'UNSAFE_ZONE:Haut']);
});

test('P15 commande : réseaux → fichiers, PSD compris, textes conservés', () => {
  const dir = tmp(), out = join(dir, 'x');
  writeFileSync(join(dir, 'affiche.svg'), poster());
  const r = run(['decliner', join(dir, 'affiche.svg'), '--reseaux', 'Facebook,X,WhatsApp Channel', '--psd', '--out', out, '--json']);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.networks, { facebook: 'affiche-portrait.png', x: 'affiche-paysage.png', whatsapp: 'affiche-origine.png' });
  for (const [f, w, h] of [['portrait', 1080, 1350], ['paysage', 1600, 900], ['origine', 1080, 1080]]) {
    const p = PNG.sync.read(readFileSync(join(out, `affiche-${f}.png`)));
    assert.deepEqual([p.width, p.height], [w, h]);
    assert.ok(existsSync(join(out, `affiche-${f}.psd`)));
  }
  assert.equal(run(['import', join(out, 'affiche-paysage.psd'), '--out', join(dir, 'y')]).status, 0);
  const back = readFileSync(join(dir, 'y', 'affiche-paysage.svg'), 'utf8');
  for (const s of ['EAU POUR TOUS', 'Une fête, un village', 'exemple.org']) assert.ok(back.includes(s), s);
  assert.ok(existsSync(join(out, 'declinaisons.md')) && !existsSync(join(out, 'rapport.md')) && !readdirSync(out).includes('.import'));
});

test('P15 depuis un PSD ; depuis une image à plat : entière sur un fond flou, avec avertissement', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'a.svg'), poster());
  assert.equal(run([join(dir, 'a.svg'), '--psd', '--out', dir]).status, 0);
  const psd = run(['decliner', join(dir, 'a.psd'), '--formats', 'portrait', '--out', join(dir, 'p'), '--json']);
  assert.equal(psd.status, 0, psd.stderr);
  assert.ok(!psd.stdout.includes('PICTURE_FRAMED'));
  const png = run(['decliner', join(dir, 'a-apercu.png'), '--formats', 'story', '--out', join(dir, 'q'), '--json']);
  const j = JSON.parse(png.stdout);
  assert.equal(j.formats[0].notes[0].code, 'PICTURE_FRAMED');
  assert.match(j.tip, /a\.psd/);
  assert.equal(PNG.sync.read(readFileSync(join(dir, 'q', 'a-story.png'))).height, 1920);
});

test('P15 erreurs claires', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'a.svg'), poster());
  for (const args of [['--reseaux', 'myspace'], ['--formats', 'rond'], ['--cadrage', 'travers']]) {
    const r = run(['decliner', join(dir, 'a.svg'), ...args]);
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes(args[1]), r.stderr);
  }
  assert.equal(run(['decliner', join(dir, 'absent.svg')]).status, 2);
});

test('P15 remplacer une fiche garde ce que publier-reseaux a appris', () => {
  const dir = tmp(), lib = join(dir, 'lib'), f = join(dir, 'f.json');
  writeFileSync(f, JSON.stringify({ nom: 'Source Vive', couleurs: { principale: '#1E7FA6' }, ton: 'chaleureux', ecriture: { posts: 3 } }));
  assert.equal(run(['enregistrer-client', f, '--dossier', lib]).status, 0);
  writeFileSync(f, JSON.stringify({ nom: 'Source Vive', couleurs: { principale: '#000000' }, ton: 'sobre' }));
  assert.equal(run(['enregistrer-client', f, '--dossier', lib, '--remplacer']).status, 0);
  const s = JSON.parse(readFileSync(join(lib, 'clients', 'source-vive.json'), 'utf8'));
  assert.deepEqual([s.couleurs.principale, s.ton, s.ecriture.posts], ['#000000', 'sobre', 3]);
});
