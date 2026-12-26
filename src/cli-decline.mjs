// decliner design.(svg|psd|pdf|png|jpg) [--reseaux facebook,x…] [--formats portrait,story…] [--psd --pdf…]
// → one ready-to-publish PNG and one editable SVG per format, plus the files asked for.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync } from 'node:fs';
import { join, dirname, basename, extname, resolve } from 'node:path';
import { locateAssets, fontSet, runExport, runImport, parseArgs } from './cli.mjs';
import { initRenderer, renderSvgText, renderFull } from './render.mjs';
import { validateSvg } from './validate.mjs';
import { checkLegibility, imageSize } from './templates.mjs';
import { FORMATS, NETWORKS, formatName, networkName, isCrop, declineDesign, framePicture, checkLayout } from './decline.mjs';

const T = {
  fr: {
    usage: 'Utilisation : node export.mjs decliner design.svg|.psd|.pdf|.png [--reseaux facebook,instagram,linkedin,whatsapp,x,qwiper,tiktok,story] [--formats portrait,story,paysage,carre] [--cadrage centre|haut|bas|gauche|droite] [--psd] [--pdf] [--illustrator] [--out dossier]',
    noFile: (f) => `Fichier introuvable : ${f}`, badFormat: (v) => `Format inconnu : ${v} (portrait, story, paysage, carre)`, badNetwork: (v) => `Réseau inconnu : ${v} (${Object.keys(NETWORKS).join(', ')})`,
    badCrop: (v) => `Cadrage inconnu : ${v} (centre, haut, bas, gauche, droite)`, badType: (f) => `${f} : format non lu (SVG, PSD, PDF, PNG ou JPG)`, invalid: 'Le design ne respecte pas la convention. À corriger :',
    done: (ms, out) => `Décliné (${ms} ms) → ${out}`, which: 'Quel fichier pour quel réseau :', title: (n) => `# ${n} : déclinaisons`, formats: '## Formats', networks: '## Réseaux', nothing: 'rien à signaler', original: 'format d’origine', same: 'le design a déjà ce format',
    sourceFound: (f) => `Un fichier à calques du même nom existe : ${f}. Relance la commande avec lui, le résultat sera recomposé au lieu d’être posé sur un fond flou`,
  },
  en: {
    usage: 'Usage: node export.mjs adapt design.svg|.psd|.pdf|.png [--networks facebook,instagram,linkedin,whatsapp,x,qwiper,tiktok,story] [--formats portrait,story,landscape,square] [--crop center|top|bottom|left|right] [--psd] [--pdf] [--illustrator] [--out folder]',
    noFile: (f) => `File not found: ${f}`, badFormat: (v) => `Unknown format: ${v} (portrait, story, landscape, square)`, badNetwork: (v) => `Unknown network: ${v} (${Object.keys(NETWORKS).join(', ')})`,
    badCrop: (v) => `Unknown crop: ${v} (center, top, bottom, left, right)`, badType: (f) => `${f}: format not read (SVG, PSD, PDF, PNG or JPG)`, invalid: 'The design does not follow the convention. Fix:',
    done: (ms, out) => `Adapted (${ms} ms) → ${out}`, which: 'Which file for which network:', title: (n) => `# ${n}: formats`, formats: '## Formats', networks: '## Networks', nothing: 'nothing to report', original: 'original format', same: 'the design already has this format',
    sourceFound: (f) => `A layered file with the same name exists: ${f}. Run the command on it: the result will be recomposed instead of placed on a blurred background`,
  },
};

/** warn: something to look at before publishing. */
const NOTES = {
  LAYER_OUT: { warn: true, fr: (n) => `« ${n.layer} » dépasse de l’image`, en: (n) => `“${n.layer}” runs off the picture` },
  UNSAFE_ZONE: { warn: true, fr: (n) => `« ${n.layer} » est dans la zone couverte par les boutons de l’application`, en: (n) => `“${n.layer}” is in the area covered by the app's buttons` },
  TEXT_SMALL: { warn: true, fr: (n) => `« ${n.layer} » : texte petit sur téléphone (${n.size} px)`, en: (n) => `“${n.layer}”: small text on a phone (${n.size} px)` },
  TEXT_OVERLAP: { warn: true, fr: (n) => `« ${n.layer} » et « ${n.other} » se chevauchent`, en: (n) => `“${n.layer}” and “${n.other}” overlap` },
  TEXT_LOW_CONTRAST: { warn: true, fr: (n) => `« ${n.layer} » : texte peu lisible sur son fond (contraste ${n.ratio}:1, il faut ${n.need}:1)`, en: (n) => `“${n.layer}”: text hard to read on its background (contrast ${n.ratio}:1, needs ${n.need}:1)` },
  PICTURE_FRAMED: { warn: true, fr: () => 'image sans calques : posée entière sur un fond flou, pas recomposée. Avec le PSD, le PDF ou le SVG, le résultat est meilleur', en: () => 'picture without layers: placed whole on a blurred background, not recomposed. The PSD, PDF or SVG gives a better result' },
  PHOTO_ON_TOP: { fr: (n) => `« ${n.layer} » passe au-dessus du texte`, en: (n) => `“${n.layer}” moves above the text` },
  TWO_COLUMNS: { fr: () => 'images d’un côté, textes de l’autre', en: () => 'pictures on one side, texts on the other' },
  SAME_FORMAT: { fr: () => T.fr.same, en: () => T.en.same },
};
const say = (n, lang) => NOTES[n.code][lang](n);

export async function runDeclineCommand(argv) {
  const rest = [], x = { networks: null, formats: null, crop: 'centre' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--reseaux' || a === '--networks') x.networks = argv[++i] || '';
    else if (a === '--formats' || a === '--format') x.formats = argv[++i] || '';
    else if (a === '--cadrage' || a === '--crop') x.crop = (argv[++i] || '').toLowerCase();
    else rest.push(a);
  }
  let o;
  try { o = parseArgs(rest); } catch (e) { console.error(e.message); return 2; }
  const t = T[o.lang];
  if (o.help || !o.input) { console.log(t.usage); return o.help ? 0 : 2; }
  if (!existsSync(o.input)) { console.error(t.noFile(o.input)); return 2; }
  if (!isCrop(x.crop)) { console.error(t.badCrop(x.crop)); return 2; }
  const split = (v) => v.split(',').map((s) => s.trim()).filter(Boolean);
  const networks = [], wanted = [];
  for (const v of split(x.networks || '')) { const n = networkName(v); if (!n) { console.error(t.badNetwork(v)); return 2; } if (!networks.includes(n)) networks.push(n); }
  for (const v of split(x.formats || '')) { const f = formatName(v); if (!f) { console.error(t.badFormat(v)); return 2; } wanted.push(f); }
  if (!wanted.length && !networks.length) wanted.push('portrait', 'story', 'paysage');
  const formats = [...new Set([...wanted, ...networks.map((n) => NETWORKS[n])])];

  const t0 = Date.now();
  const ext = extname(o.input).toLowerCase();
  const name = o.name || basename(o.input, extname(o.input)).replace(/-(apercu|original)$/, '');
  const outDir = resolve(o.out || join(dirname(o.input), `${name}-formats`));
  mkdirSync(outDir, { recursive: true });

  // 1. The design as a convention SVG (or a flat picture).
  const assets = locateAssets();
  let svg = null, picture = null, tip = null;
  if (ext === '.svg') svg = readFileSync(o.input, 'utf8');
  else if (ext === '.psd' || ext === '.pdf') {
    const work = join(outDir, '.import');
    const r = await runImport({ ...o, out: work, name });
    if (r.scanned) picture = readFileSync(join(work, `${name}-original.png`));
    else if (r.ok) svg = readFileSync(join(work, `${name}.svg`), 'utf8');
    rmSync(work, { recursive: true, force: true });
    if (!r.ok) { for (const e of r.errors) console.error(`- ${e.message}`); return 1; }
  } else if (['.png', '.jpg', '.jpeg'].includes(ext)) {
    picture = readFileSync(o.input);
    const source = ['.psd', '.svg', '.pdf'].map((e) => join(dirname(o.input), name + e)).find(existsSync);
    if (source) tip = t.sourceFound(source);
  }
  const info = picture && imageSize(picture);
  if (!svg && !info) { console.error(t.badType(o.input)); return 2; }

  const { fonts } = fontSet(assets, o);
  await initRenderer(readFileSync(assets.wasm), fonts.buffers);
  let size = info;
  const small = (s) => renderSvgText(s, 0.4);
  const legibility = (s) => checkLegibility(s, { render: small, fix: false }).notes;
  let already = new Set();
  if (svg) {
    const v = validateSvg(svg, { fonts: fonts.list, lang: o.lang });
    if (!v.ok) { console.error(t.invalid); for (const e of v.errors) console.error(`- ${e.message}`); return 1; }
    size = v.scene;
    already = new Set(legibility(svg).map((n) => n.layer));
  }

  // 2. One file per format.
  const results = [];
  for (const f of formats) {
    const F = FORMATS[f], same = !F || (size.width === F.width && size.height === F.height);
    const id = `${name}-${f}`, png = `${id}.png`;
    const files = [png];
    let out = svg, notes = [];
    if (same) {
      if (F) notes.push({ code: 'SAME_FORMAT' });
      if (!svg) { files[0] = `${id}${info.type === 'png' ? '.png' : '.jpg'}`; writeFileSync(join(outDir, files[0]), picture); results.push({ format: f, width: size.width, height: size.height, files, notes }); continue; }
    } else if (svg) {
      const r = declineDesign(svg, f, { crop: x.crop });
      out = r.svg;
      // Only what the new layout made worse: a weak contrast already there is the design's own choice.
      notes = [...r.notes, ...checkLayout(out, f), ...legibility(out).filter((n) => !already.has(n.layer))];
    } else { out = framePicture(picture, info, f); notes.push({ code: 'PICTURE_FRAMED' }); }
    const svgFile = join(outDir, `${id}.svg`);
    writeFileSync(svgFile, out);
    files.push(`${id}.svg`);
    if (o.psd || o.pdf || o.illustrator) {
      const r = await runExport({ ...o, input: svgFile, out: outDir, name: id });
      if (!r.ok) { for (const e of r.errors) console.error(`- ${e.message}`); return 1; }
      rmSync(join(outDir, 'rapport.md'));
      renameSync(join(outDir, `${id}-apercu.png`), join(outDir, png));
      files.push(...r.files.filter((n) => n !== 'rapport.md' && n !== `${id}-apercu.png`));
    } else writeFileSync(join(outDir, png), renderFull(out, o.scale).png);
    results.push({ format: f, width: F?.width ?? size.width, height: F?.height ?? size.height, files, notes });
  }

  // 3. Report.
  const fileOf = (n) => results.find((r) => r.format === NETWORKS[n]).files[0];
  const label = (f) => (f === 'origine' ? t.original : f);
  const md = [t.title(name), '', t.formats, ''];
  for (const r of results) md.push(`- **${r.files[0]}** (${label(r.format)}, ${r.width} × ${r.height})${r.notes.length ? '' : ` : ${t.nothing}`}`, ...r.notes.map((n) => `  - ${say(n, o.lang)}`));
  if (networks.length) md.push('', t.networks, '', ...networks.map((n) => `- ${n} : ${fileOf(n)}`));
  if (tip) md.push('', tip);
  writeFileSync(join(outDir, 'declinaisons.md'), md.join('\n') + '\n');

  if (o.json) {
    console.log(JSON.stringify({ ok: true, out: outDir, formats: results.map((r) => ({ ...r, notes: r.notes.map((n) => ({ ...n, warning: Boolean(NOTES[n.code].warn), message: say(n, o.lang) })) })), networks: Object.fromEntries(networks.map((n) => [n, fileOf(n)])), ...(tip ? { tip } : {}) }, null, 2));
    return 0;
  }
  console.log(t.done(Date.now() - t0, outDir));
  for (const r of results) {
    console.log(`  ${r.files[0]}  ${r.width}×${r.height}`);
    for (const n of r.notes) console.log(`    ${NOTES[n.code].warn ? '!' : '·'} ${say(n, o.lang)}`);
  }
  if (networks.length) { console.log(t.which); for (const n of networks) console.log(`  ${n.padEnd(10)} ${fileOf(n)}`); }
  if (tip) console.log(`  ! ${tip}`);
  return 0;
}
