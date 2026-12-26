// T5.2 — One command: design.svg → only the files the person asked for, plus a preview and a report.
//   node scripts/export.mjs design.svg [--out dossier] [--psd] [--illustrator] [--scale 1|2|3] [--dpi 72|300] [--lang fr|en] [--json]
// With neither --psd nor --illustrator: preview + report only (quick check of the design).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, basename, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadFonts, addUserFonts } from './fonts.mjs';
import { initRenderer, renderFull } from './render.mjs';
import { validateSvg } from './validate.mjs';
import { buildPsd } from './write-psd.mjs';
import { buildIllustratorSvg } from './write-ai-svg.mjs';
import { buildPdf } from './write-pdf.mjs';
import { buildReport } from './report.mjs';
import { importPsd } from './import-psd.mjs';
import { initPdfium, importPdf, PdfImportError } from './import-pdf.mjs';
import { buildImportReport, noteMessage } from './import-report.mjs';
import { formatCheck } from './check-format.mjs';
import { sceneToJSON } from './parse.mjs';
import { TEMPLATE_COMMANDS, runTemplateCommand } from './cli-templates.mjs';
import { runDeclineCommand } from './cli-decline.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const first = (list) => list.find((p) => p && existsSync(p));

/** Finds fonts, wasm and the Illustrator script, both from src/ (dev) and from the bundled skill/scripts/. */
export function locateAssets() {
  let wasm = first([join(here, 'resvg.wasm')]);
  if (!wasm) { try { wasm = createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm'); } catch {} }
  return {
    wasm,
    fonts: dirname(first([join(here, '..', 'fonts', 'fonts.json'), join(here, '..', 'skill', 'design-to-psd', 'fonts', 'fonts.json')]) || '.'),
    pdfium: first([join(here, 'pdfium.wasm'), join(here, '..', 'node_modules', '@embedpdf', 'pdfium', 'dist', 'pdfium.wasm')]),
    jsx: first([join(here, 'calques-illustrator.jsx'), join(here, '..', 'skill', 'design-to-psd', 'scripts', 'calques-illustrator.jsx')]),
  };
}

const FONT_PROBLEMS = {
  fr: { FONT_FILE_TYPE: 'n’est pas un fichier .ttf ou .otf', FONT_FILE_WOFF: 'est une police web (.woff/.woff2) : fournis le .ttf ou le .otf', FONT_FILE_TTC: 'est une collection (.ttc) : fournis chaque police en .ttf ou .otf', FONT_FILE_BAD: 'n’est pas une police lisible' },
  en: { FONT_FILE_TYPE: 'is not a .ttf or .otf file', FONT_FILE_WOFF: 'is a web font (.woff/.woff2): provide the .ttf or .otf', FONT_FILE_TTC: 'is a font collection (.ttc): provide each font as .ttf or .otf', FONT_FILE_BAD: 'is not a readable font' },
};

/** Embedded fonts + fonts the user provided with --fonts. Problems become warnings. */
export function fontSet(assets, opts, withBuffers = true) {
  const fonts = loadFonts(assets.fonts, { withBuffers });
  const missing = opts.fonts.filter((p) => !existsSync(p));
  const { added, problems } = addUserFonts(fonts, opts.fonts.filter((p) => existsSync(p)));
  const t = FONT_PROBLEMS[opts.lang] || FONT_PROBLEMS.fr;
  const warnings = [
    ...missing.map((p) => ({ code: 'FONT_FILE_MISSING', severity: 'warning', message: `${opts.lang === 'en' ? 'Font not found' : 'Police introuvable'} : ${p}` })),
    ...problems.map((p) => ({ code: p.code, severity: 'warning', message: `${basename(p.file)} ${t[p.code]}` })),
  ];
  return { fonts, added, warnings };
}

/** "3mm", "3", "0.125in", "9pt" → millimetres. */
function parseBleed(v) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(mm|cm|in|pt)?\s*$/i.exec(String(v ?? ''));
  if (!m) throw new Error('--bleed attend une valeur comme 3mm');
  const n = parseFloat(m[1]), u = (m[2] || 'mm').toLowerCase();
  return u === 'cm' ? n * 10 : u === 'in' ? n * 25.4 : u === 'pt' ? (n * 25.4) / 72 : n;
}

export function parseArgs(argv) {
  const o = { input: null, out: null, psd: false, illustrator: false, pdf: false, pdfOutlines: false, bleedMm: 0, scale: 1, dpi: 72, page: 1, dpiSet: false, lang: 'fr', json: false, name: null, fonts: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--psd') o.psd = true;
    else if (a === '--illustrator' || a === '--ai') o.illustrator = true;
    else if (a === '--all') o.psd = o.illustrator = o.pdf = true;
    else if (a === '--pdf') o.pdf = true;
    else if (a === '--pdf-outlines') o.pdf = o.pdfOutlines = true;
    else if (a === '--bleed') o.bleedMm = parseBleed(argv[++i]);
    else if (a === '--json') o.json = true;
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--name') o.name = argv[++i];
    else if (a === '--fonts' || a === '--font') o.fonts.push(argv[++i]);
    else if (a === '--scale') o.scale = Number(argv[++i]);
    else if (a === '--dpi') { o.dpi = Number(argv[++i]); o.dpiSet = true; }
    else if (a === '--page') o.page = Number(argv[++i]);
    else if (a === '--lang') o.lang = argv[++i] === 'en' ? 'en' : 'fr';
    else if (a === '-h' || a === '--help') o.help = true;
    else if (!a.startsWith('-') && !o.input) o.input = a;
    else throw new Error(`Option inconnue : ${a}`);
  }
  if (![1, 2, 3].includes(o.scale)) throw new Error('--scale doit valoir 1, 2 ou 3');
  if (!(o.dpi > 0)) throw new Error('--dpi doit être un nombre positif');
  if (!(Number.isInteger(o.page) && o.page >= 1)) throw new Error('--page doit être un numéro de page (1, 2, 3…)');
  return o;
}

export async function runExport(opts) {
  const t0 = Date.now();
  const assets = locateAssets();
  const svg = readFileSync(opts.input, 'utf8');
  const { fonts, warnings: fontWarnings } = fontSet(assets, opts);
  await initRenderer(readFileSync(assets.wasm), fonts.buffers);
  const v = validateSvg(svg, { fonts: fonts.list, lang: opts.lang });
  v.warnings.unshift(...fontWarnings);
  if (!v.ok) return { ok: false, errors: v.errors, warnings: v.warnings };

  const name = opts.name || basename(opts.input, extname(opts.input));
  const out = resolve(opts.out || join(dirname(opts.input), `${name}-export`));
  mkdirSync(out, { recursive: true });
  const files = [];
  const write = (f, data) => { writeFileSync(join(out, f), data); files.push(f); };

  let stats = null, previewPng;
  if (opts.psd) {
    // Resolution = real dpi × scale: ×2 doubles the pixels AND the resolution, so the print size stays the same.
    const r = buildPsd(v.scene, svg, { scale: opts.scale, dpi: (opts.dpiSet ? opts.dpi : v.scene.dpi || opts.dpi) * opts.scale });
    write(`${name}.psd`, r.buffer);
    stats = r.stats;
    previewPng = r.previewPng;
  }
  if (opts.illustrator) {
    write(`${name}-illustrator.svg`, buildIllustratorSvg(svg, v.scene));
    write('calques-illustrator.jsx', readFileSync(assets.jsx));
  }
  let pdf = null;
  if (opts.pdf) {
    // Page size: data-dpi of the design, else --dpi. --scale never enlarges the page (it only sharpens images).
    const pdfDpi = v.scene.dpi || opts.dpi;
    const r = await buildPdf(v.scene, svg, { fontsList: fonts.list, fontBuffers: fonts.buffers, dpi: pdfDpi, outlines: opts.pdfOutlines, bleedMm: opts.bleedMm, name, rasterDpi: Math.max(300, pdfDpi * opts.scale) });
    if (r.buffer) write(`${name}.pdf`, r.buffer);
    pdf = { ...r, buffer: undefined, file: r.buffer ? `${name}.pdf` : null };
    for (const w of r.warnings) v.warnings.push({ code: w.code, message: pdfWarning(w, opts.lang) });
    if (r.blockedFonts) v.warnings.push({ code: 'PDF_FONT_RESTRICTED', message: pdfWarning({ code: 'PDF_FONT_RESTRICTED', fonts: r.blockedFonts }, opts.lang) });
  }
  write(`${name}-apercu.png`, previewPng || renderFull(svg, opts.scale).png);
  files.push('rapport.md');
  writeFileSync(join(out, 'rapport.md'), buildReport({ scene: v.scene, stats, files, fontsList: fonts.list, warnings: v.warnings, lang: opts.lang, name, pdf }));
  return { ok: true, out, files, warnings: v.warnings, ms: Date.now() - t0 };
}

const PDF_WARNINGS = {
  fr: {
    PDF_BLEED_EDGE: (w) => `fond perdu : le calque « ${w.layer} » touche le bord ${frEdges(w.edges)} mais ne déborde pas de la page. Un liseré blanc peut apparaître à la coupe. Prolonge-le de ${w.bleedMm} mm (${w.px} px) au-delà ${w.edges.length > 1 ? 'de chacun de ces bords' : 'de ce bord'} (pour le bord gauche par exemple : x="-${w.px}" et width augmentée de ${w.px})`,
    PDF_FONT_RESTRICTED: (w) => `PDF non produit : la licence de la police ${w.fonts.join(', ')} interdit son intégration dans un PDF. Relance avec --pdf-outlines (les lettres deviennent des tracés, le texte n’est plus sélectionnable) ou choisis une autre police`,
  },
  en: {
    PDF_BLEED_EDGE: (w) => `bleed: layer “${w.layer}” touches the ${w.edges.join(', ')} edge but does not extend beyond the page. A white line may show after trimming. Extend it by ${w.bleedMm} mm (${w.px} px) past ${w.edges.length > 1 ? 'each of these edges' : 'that edge'} (for the left edge, for example: x="-${w.px}" and width increased by ${w.px})`,
    PDF_FONT_RESTRICTED: (w) => `PDF not produced: the licence of the font ${w.fonts.join(', ')} forbids embedding it in a PDF. Run again with --pdf-outlines (letters become paths, the text is no longer selectable) or choose another font`,
  },
};
function frEdges(e) {
  const n = { left: 'gauche', top: 'haut', right: 'droit', bottom: 'bas' };
  const l = e.map((x) => n[x]);
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}` : l[0];
}
function pdfWarning(w, lang) { return (PDF_WARNINGS[lang] || PDF_WARNINGS.fr)[w.code](w); }

/** Reverse direction: PSD → convention SVG (to edit) + original image + preview + report. */
const PDF_ERRORS = {
  fr: { PDF_PASSWORD: 'Ce PDF est protégé par un mot de passe. Ouvre-le, enregistre une copie sans protection (si tu en as le droit), puis réessaie.', PDF_SECURITY: 'Ce PDF utilise une protection non prise en charge : il ne peut pas être lu.', PDF_UNREADABLE: 'Ce fichier PDF est illisible ou abîmé.', PDF_PAGE_RANGE: (d) => `La page ${d.page} n’existe pas : ce PDF a ${d.pages} page(s).` },
  en: { PDF_PASSWORD: 'This PDF is password-protected. Open it, save an unprotected copy (if you are allowed to), then try again.', PDF_SECURITY: 'This PDF uses an unsupported protection: it cannot be read.', PDF_UNREADABLE: 'This PDF file is unreadable or damaged.', PDF_PAGE_RANGE: (d) => `Page ${d.page} does not exist: this PDF has ${d.pages} page(s).` },
};
function pdfErrorMessage(e, lang) { const m = (PDF_ERRORS[lang] || PDF_ERRORS.fr)[e.code]; return typeof m === 'function' ? m(e.detail || {}) : m || e.code; }

export async function runImport(opts) {
  const t0 = Date.now();
  const assets = locateAssets();
  const { fonts, warnings: fontWarnings } = fontSet(assets, opts);
  await initRenderer(readFileSync(assets.wasm), fonts.buffers);
  const bytes = new Uint8Array(readFileSync(opts.input));
  const isPdf = Buffer.from(bytes.subarray(0, 1024)).toString('latin1').includes('%PDF-');
  let r;
  if (isPdf) {
    if (!assets.pdfium) throw new Error('pdfium.wasm introuvable à côté du script');
    await initPdfium(readFileSync(assets.pdfium));
    try { r = importPdf(bytes, { fontsList: fonts.list, page: opts.page, dpi: opts.dpi }); }
    catch (e) { if (e instanceof PdfImportError) return { ok: false, pdfError: e.code, detail: e.detail, errors: [{ code: e.code, message: pdfErrorMessage(e, opts.lang) }], notes: [], files: [], ms: Date.now() - t0 }; throw e; }
  } else {
    r = importPsd(bytes, { fontsList: fonts.list });
  }
  const name = opts.name || basename(opts.input, extname(opts.input));
  const out = resolve(opts.out || join(dirname(opts.input), `${name}-import`));
  mkdirSync(out, { recursive: true });
  const pdf = isPdf ? { page: r.page, pageCount: r.pageCount, dpi: opts.dpi } : null;
  if (isPdf && r.scanned) {
    const files = [`${name}-original.png`, 'import-rapport.md'];
    writeFileSync(join(out, files[0]), r.composite);
    const notes = [{ layer: '—', code: 'PDF_SCANNED' }];
    writeFileSync(join(out, 'import-rapport.md'), buildImportReport({ name, svgFile: null, files, layers: [], notes, lang: opts.lang, pdf }));
    return { ok: true, scanned: true, out, files, errors: [], notes: notes.map((n) => ({ ...n, message: noteMessage(n, opts.lang) })), pages: r.pageCount, ms: Date.now() - t0 };
  }
  const v = validateSvg(r.svg, { fonts: fonts.list, lang: opts.lang });
  const files = [];
  const write = (f, data) => { writeFileSync(join(out, f), data); files.push(f); };
  write(`${name}.svg`, r.svg);
  if (r.composite) write(`${name}-original.png`, r.composite);
  write(`${name}-apercu.png`, renderFull(r.svg).png);
  files.push('import-rapport.md');
  writeFileSync(join(out, 'import-rapport.md'), buildImportReport({ name, svgFile: `${name}.svg`, files, layers: r.layers, notes: r.notes, lang: opts.lang, pdf }));
  return { ok: v.ok, out, files, errors: v.errors, ...(pdf ? { pages: r.pageCount, page: r.page } : {}), notes: [...fontWarnings.map((w) => ({ layer: '—', code: w.code, message: w.message })), ...r.notes.map((n) => ({ ...n, message: noteMessage(n, opts.lang) }))], ms: Date.now() - t0 };
}

const USAGE = `Utilisation : node export.mjs design.svg [--psd] [--illustrator] [--pdf] [--out dossier] [--scale 1|2|3] [--dpi 72|300] [--lang fr|en]
  --psd          fabrique le PSD (Photoshop, Photopea)
  --illustrator  fabrique le SVG Illustrator + le script de calques
  --pdf          fabrique un PDF (texte sélectionnable, polices intégrées, taille réelle via data-dpi)
  --pdf-outlines PDF avec les lettres en tracés (pour un imprimeur)
  --bleed 3mm    fond perdu autour du PDF (désactivé par défaut)
  --all          PSD + Illustrator + PDF
  --fonts chemin police (.ttf/.otf) ou dossier de polices fournies par toi (répétable)
  sans les deux : seulement l'aperçu PNG et le rapport (vérification rapide)
Vérifier un design : node export.mjs check design.svg [--json]
Sens inverse : node export.mjs import fichier.psd|fichier.pdf [--page N] [--dpi 72] [--out dossier] [--lang fr|en]
  → un SVG à modifier, l'image d'origine, un aperçu et un rapport
Autres formats : node export.mjs decliner design.svg|.psd|.pdf|.png [--reseaux facebook,instagram,x] [--formats portrait,story,paysage,carre]
  [--cadrage haut|bas|gauche|droite] [--psd --pdf --illustrator] [--out dossier]   → une image prête à publier par format
Modèles : node export.mjs modeles | champs <modèle> | remplir <modèle> --donnees valeurs.json [--client nom] [--psd --pdf…]
  enregistrer-modele design.svg --nom "Mon modèle" | clients | enregistrer-client fiche.json   (+ --dossier ~/design-to-psd)
Style : node export.mjs analyser-style a.svg b.psd c.pdf d.jpg --nom "Mon style" [--note "…"] [--ajouter] | styles | style "Mon style"
  puis remplir <modèle> … --style "Mon style"`;

export async function main(argv) {
  if (TEMPLATE_COMMANDS[argv[0]]) return runTemplateCommand(argv[0], argv.slice(1));
  if (argv[0] === 'decliner' || argv[0] === 'adapt') return runDeclineCommand(argv.slice(1));
  const importMode = argv[0] === 'import';
  const checkMode = argv[0] === 'check';
  if (importMode || checkMode) argv = argv.slice(1);
  let o;
  try { o = parseArgs(argv); } catch (e) { console.error(e.message + '\n' + USAGE); return 2; }
  if (o.help || !o.input) { console.log(USAGE); return o.help ? 0 : 2; }
  if (!existsSync(o.input)) { console.error(`Fichier introuvable : ${o.input}`); return 2; }
  if (checkMode) {
    const { fonts, warnings: fontWarnings } = fontSet(locateAssets(), o, false);
    const res = validateSvg(readFileSync(o.input, 'utf8'), { fonts: fonts.list, lang: o.lang });
    res.warnings.unshift(...fontWarnings);
    console.log(o.json ? JSON.stringify({ ok: res.ok, errors: res.errors, warnings: res.warnings, scene: res.scene && sceneToJSON(res.scene) }, null, 2) : formatCheck(res, o.input, o.lang));
    return res.ok ? 0 : 1;
  }
  if (importMode) {
    const r = await runImport(o);
    if (o.json) { console.log(JSON.stringify(r, null, 2)); return r.ok ? 0 : 1; }
    if (r.pdfError) { console.error(r.errors[0].message); return 1; }
    console.log(`${o.lang === 'en' ? 'Imported' : 'Importé'} (${r.ms} ms) → ${r.out}${r.pages ? ` (page ${r.page || 1}/${r.pages})` : ''}`);
    for (const f of r.files) console.log(`  ${f}`);
    for (const n of r.notes) console.log(`  ! ${n.layer} : ${n.message}`);
    for (const e of r.errors) console.log(`  ✘ ${e.message}`);
    return r.ok ? 0 : 1;
  }
  const r = await runExport(o);
  if (o.json) { console.log(JSON.stringify({ ...r, errors: r.errors?.map(({ code, message, line }) => ({ code, message, line })), warnings: r.warnings?.map(({ code, message }) => ({ code, message })) }, null, 2)); return r.ok ? 0 : 1; }
  if (!r.ok) {
    console.error(o.lang === 'en' ? 'The design does not follow the convention. Fix:' : 'Le design ne respecte pas la convention. À corriger :');
    for (const e of r.errors) console.error(`- ${e.message}`);
    return 1;
  }
  console.log(`${o.lang === 'en' ? 'Done' : 'Terminé'} (${r.ms} ms) → ${r.out}`);
  for (const f of r.files) console.log(`  ${f}`);
  for (const w of r.warnings) console.log(`  ! ${w.message}`);
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main(process.argv.slice(2)).then((c) => process.exit(c));
