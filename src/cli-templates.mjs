// Commands for templates (modèles) and client sheets (fiches clients).
//   modeles | champs <modèle> | remplir <modèle> --donnees d.json [--client X] | enregistrer-modele design.svg --nom X
//   clients | enregistrer-client fiche.json        (+ --dossier D : the user's own folder, outside the skill)
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from 'node:fs';
import { join, dirname, basename, extname, resolve } from 'node:path';
import { locateAssets, fontSet, runExport, parseArgs } from './cli.mjs';
import { importPsd } from './import-psd.mjs';
import { initPdfium, importPdf } from './import-pdf.mjs';
import { analyzeDesign, analyzePicture, summarize, saveStyle, loadStyle, listStyles, styleAsSheet, styleMarkdown, VERDICTS, addFeedback, forgetRule } from './style.mjs';
import { initRenderer, renderSvgText } from './render.mjs';
import { validateSvg } from './validate.mjs';
import { parseXml, parsePx } from './svg-utils.mjs';
import {
  libraryDir, checkLibraryDir, listTemplates, findTemplate, readFields, readRoles, fillTemplate, checkLegibility,
  loadClient, findClient, listClients, saveClient, loadValues, makeTemplate, slug,
} from './templates.mjs';

export const TEMPLATE_COMMANDS = {
  modeles: 'list', templates: 'list',
  champs: 'fields', fields: 'fields',
  remplir: 'fill', fill: 'fill',
  'enregistrer-modele': 'saveTemplate', 'save-template': 'saveTemplate',
  clients: 'clients',
  'enregistrer-client': 'saveClient', 'save-client': 'saveClient',
  'analyser-style': 'analyzeStyle', 'analyze-style': 'analyzeStyle',
  retour: 'feedback', feedback: 'feedback',
  styles: 'styles', style: 'showStyle',
};

const VALUE_OPTS = new Set(['--out', '--name', '--lang', '--fonts', '--font', '--scale', '--dpi', '--page', '--bleed']);

/** Takes the template options out of argv; the rest goes to the normal option parser. */
function splitArgs(argv) {
  const x = { data: null, client: null, dossier: null, replace: false, noFix: false, style: null, notes: [], add: false, files: [], verdict: null, type: null, idea: null, remark: null, forget: [] };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--donnees' || a === '--data') x.data = argv[++i];
    else if (a === '--style') x.style = argv[++i];
    else if (a === '--note') x.notes.push(argv[++i]);
    else if (a === '--verdict') x.verdict = argv[++i];
    else if (a === '--type') x.type = argv[++i];
    else if (a === '--idee' || a === '--idea') x.idea = argv[++i];
    else if (a === '--remarque' || a === '--remark') x.remark = argv[++i];
    else if (a === '--oublier' || a === '--forget') x.forget.push(argv[++i]);
    else if (a === '--ajouter' || a === '--add') x.add = true;
    else if (!a.startsWith('-')) { x.files.push(a); if (x.files.length === 1) rest.push(a); }
    else if (VALUE_OPTS.has(a)) { rest.push(a, argv[++i]); }
    else if (a === '--client') x.client = argv[++i];
    else if (a === '--dossier' || a === '--library') x.dossier = argv[++i];
    else if (a === '--nom') rest.push('--name', argv[++i]);
    else if (a === '--remplacer' || a === '--replace') x.replace = true;
    else if (a === '--sans-correction' || a === '--no-fix') x.noFix = true;
    else rest.push(a);
  }
  return { x, rest };
}

const T = {
  fr: {
    libraryInSkill: (d) => `Le dossier ${d} est dans le dossier du skill : il serait effacé à la mise à jour. Choisis un dossier à toi avec --dossier (par exemple ~/design-to-psd).`,
    noTemplate: (n) => `Modèle introuvable : ${n}. Liste des modèles : node export.mjs modeles`,
    noClient: (n) => `Fiche client introuvable : ${n}. Liste des fiches : node export.mjs clients`,
    noData: (f) => `Fichier de données introuvable : ${f}`,
    badJson: (f, e) => `${f} n’est pas un JSON valide (${e})`,
    templates: 'Modèles', builtin: 'fourni', perso: 'perso', fieldsN: (n, r) => `${n} champs dont ${r} obligatoires`,
    none: '(aucun)', library: (d) => `Dossier personnel : ${d}`,
    fieldsOf: (n) => `Champs du modèle « ${n} »`, req: 'obligatoire', opt: 'facultatif', max: (n) => `${n} car. max`, lines: (n) => `${n} lignes`, ex: 'ex.',
    neverInvent: 'à demander, ne jamais inventer', roles: 'Réglables par une fiche client', colors: 'couleurs', fonts: 'polices',
    missingQ: (tpl, list) => `Pour remplir « ${tpl} », il me manque : ${list}.`,
    missingItem: (f) => `${f.label.toLowerCase()}${f.kind === 'image' ? ' (photo .jpg ou .png)' : f.example ? ` (ex. « ${f.example} »${f.max ? `, ${f.max} caractères max` : ''})` : ''}`,
    filled: (ms, out) => `Rempli (${ms} ms) → ${out}`,
    savedTemplate: (f) => `Modèle enregistré : ${f}`, createdField: (c) => `champ « ${c.name} » (${c.layer}, ${c.genre}${c.required ? ', obligatoire' : ''})`,
    exists: (f) => `${f} existe déjà. Ajoute --remplacer pour l’écraser.`,
    savedClient: (f) => `Fiche client enregistrée : ${f}`, clientsTitle: 'Fiches clients',
    invalidTemplate: 'Le design ne respecte pas la convention, il ne peut pas devenir un modèle. À corriger :',
    noFields: 'Ce design n’a aucun calque texte ou image : rien à remplir.',
    reportTitle: '## Modèle', reportFrom: (t, c) => `Modèle « ${t} »${c ? `, fiche client « ${c} »` : ''}.`,
    noStyle: (n) => `Style introuvable : ${n}. Liste des styles : node export.mjs styles`,
    styleNeedsName: 'Donne un nom au style avec --nom "Mon style".',
    styleNothing: 'Donne au moins un design (SVG, PSD, PDF, PNG ou JPG) ou une consigne avec --note "…".',
    styleBadFile: (f) => `${f} : format non lu (SVG, PSD, PDF, PNG ou JPG)`,
    styleScanned: (f) => `${f} : PDF scanné, seules ses couleurs sont lues`,
    styleSaved: (f, n, d) => `Style enregistré : ${f} (${d} design(s), ${n} règle(s))`,
    stylesTitle: 'Styles',
    badVerdict: (v) => `--verdict attend retenu, refuse ou corriger${v ? ` (reçu : ${v})` : ''}.`,
    feedbackNothing: 'Donne le design concerné, ou décris-le avec --idee "…", ou écris la remarque avec --remarque "…".',
    feedbackSaved: (f, k, r, n) => `Retour enregistré : ${f} (${k} retenu(s), ${r} refusé(s), ${n} règle(s))`,
    forgetNone: (q) => `Aucune règle ne contient « ${q} ».`,
    forgetMany: (q, l) => `Plusieurs règles contiennent « ${q} », précise laquelle : ${l.join(' | ')}`,
  },
  en: {
    libraryInSkill: (d) => `The folder ${d} is inside the skill folder: it would be erased by an update. Choose your own folder with --library (for example ~/design-to-psd).`,
    noTemplate: (n) => `Template not found: ${n}. List: node export.mjs templates`,
    noClient: (n) => `Client sheet not found: ${n}. List: node export.mjs clients`,
    noData: (f) => `Data file not found: ${f}`,
    badJson: (f, e) => `${f} is not valid JSON (${e})`,
    templates: 'Templates', builtin: 'built-in', perso: 'personal', fieldsN: (n, r) => `${n} fields, ${r} required`,
    none: '(none)', library: (d) => `Personal folder: ${d}`,
    fieldsOf: (n) => `Fields of template “${n}”`, req: 'required', opt: 'optional', max: (n) => `${n} chars max`, lines: (n) => `${n} lines`, ex: 'e.g.',
    neverInvent: 'ask for it, never invent it', roles: 'Settable by a client sheet', colors: 'colours', fonts: 'fonts',
    missingQ: (tpl, list) => `To fill “${tpl}”, I still need: ${list}.`,
    missingItem: (f) => `${f.label.toLowerCase()}${f.kind === 'image' ? ' (.jpg or .png photo)' : f.example ? ` (e.g. “${f.example}”${f.max ? `, ${f.max} characters max` : ''})` : ''}`,
    filled: (ms, out) => `Filled (${ms} ms) → ${out}`,
    savedTemplate: (f) => `Template saved: ${f}`, createdField: (c) => `field “${c.name}” (${c.layer}, ${c.genre}${c.required ? ', required' : ''})`,
    exists: (f) => `${f} already exists. Add --replace to overwrite it.`,
    savedClient: (f) => `Client sheet saved: ${f}`, clientsTitle: 'Client sheets',
    invalidTemplate: 'The design does not follow the convention, it cannot become a template. Fix:',
    noFields: 'This design has no text or image layer: nothing to fill.',
    reportTitle: '## Template', reportFrom: (t, c) => `Template “${t}”${c ? `, client sheet “${c}”` : ''}.`,
    noStyle: (n) => `Style not found: ${n}. List: node export.mjs styles`,
    styleNeedsName: 'Give the style a name with --name "My style".',
    styleNothing: 'Give at least one design (SVG, PSD, PDF, PNG or JPG) or a rule with --note "…".',
    styleBadFile: (f) => `${f}: format not read (SVG, PSD, PDF, PNG or JPG)`,
    styleScanned: (f) => `${f}: scanned PDF, only its colours are read`,
    styleSaved: (f, n, d) => `Style saved: ${f} (${d} design(s), ${n} rule(s))`,
    stylesTitle: 'Styles',
    badVerdict: (v) => `--verdict expects kept, rejected or fix${v ? ` (got: ${v})` : ''}.`,
    feedbackNothing: 'Give the design, or describe it with --idea "…", or write the remark with --remark "…".',
    feedbackSaved: (f, k, r, n) => `Feedback saved: ${f} (${k} kept, ${r} rejected, ${n} rule(s))`,
    forgetNone: (q) => `No rule contains “${q}”.`,
    forgetMany: (q, l) => `Several rules contain “${q}”, say which one: ${l.join(' | ')}`,
  },
};

/** One sentence per note, for the console and the report. */
export function noteText(n, lang = 'fr') {
  const fr = lang !== 'en';
  switch (n.code) {
    case 'TEXT_SHRUNK': return fr ? `« ${n.layer} » : texte un peu long, taille réduite de ${n.from} à ${n.to} px pour tenir dans le cadre` : `“${n.layer}”: text a bit long, size reduced from ${n.from} to ${n.to} px to fit`;
    case 'TEXT_TOO_LONG': return fr ? `« ${n.layer} » : TEXTE TROP LONG. Même réduit à ${n.size} px, il prend ${n.lines} ligne(s) pour ${n.maxLines} prévue(s) et ${n.width} px de large pour ${n.maxWidth} px : il déborde du cadre. Rien n’a été coupé. Raccourcis-le (environ ${n.suggest} caractères)` : `“${n.layer}”: TEXT TOO LONG. Even at ${n.size} px it takes ${n.lines} line(s) for ${n.maxLines} planned and ${n.width} px for ${n.maxWidth} px: it overflows its frame. Nothing was cut. Shorten it (about ${n.suggest} characters)`;
    case 'TEXT_OVER_MAX': return fr ? `« ${n.layer} » : ${n.length} caractères pour ${n.max} conseillés (rien n’a été coupé)` : `“${n.layer}”: ${n.length} characters for ${n.max} advised (nothing was cut)`;
    case 'TEXT_NOT_MEASURED': return fr ? `« ${n.layer} » : police ${n.family} inconnue, longueur non vérifiée` : `“${n.layer}”: unknown font ${n.family}, length not checked`;
    case 'FIELD_EMPTY_REMOVED': return fr ? `« ${n.layer} » : champ facultatif vide, calque retiré` : `“${n.layer}”: optional field empty, layer removed`;
    case 'FIELD_KEPT': return fr ? `« ${n.layer} » : pas de valeur, le texte du design est gardé` : `“${n.layer}”: no value, the design's own content is kept`;
    case 'LINKED_REMOVED': return fr ? `« ${n.layer} » retiré (va avec le champ vide « ${n.field} »)` : `“${n.layer}” removed (goes with the empty field “${n.field}”)`;
    case 'FIELD_UNKNOWN': return fr ? `valeurs ignorées, ce modèle n’a pas ces champs : ${n.names.join(', ')}` : `values ignored, this template has no such fields: ${n.names.join(', ')}`;
    case 'IMAGE_CROPPED': return fr ? `« ${n.layer} » : photo ${n.orientation} ${n.size} recadrée sans déformation pour remplir le cadre ${n.frame}` : `“${n.layer}”: ${n.orientation} photo ${n.size} cropped without distortion to fill the ${n.frame} frame`;
    case 'IMAGE_PLACED': return fr ? `« ${n.layer} » : image ${n.size} placée dans le cadre ${n.frame} sans déformation` : `“${n.layer}”: image ${n.size} placed in the ${n.frame} frame without distortion`;
    case 'IMAGE_LOW_RES': return fr ? `« ${n.layer} » : la photo (${n.size}) est petite pour son cadre (${n.frame}), elle sera floue. Fournis une version plus grande` : `“${n.layer}”: the photo (${n.size}) is small for its frame (${n.frame}), it will be blurry. Provide a larger one`;
    case 'IMAGE_ROTATED': return fr ? `${n.file} : photo marquée « pivotée » par l’appareil. Si elle apparaît couchée, redresse-la avant` : `${n.file}: photo marked “rotated” by the camera. If it appears sideways, straighten it first`;
    case 'IMAGE_MISSING': return fr ? `photo introuvable pour « ${n.field} » : ${n.file} (cadre laissé tel quel)` : `photo not found for “${n.field}”: ${n.file} (frame left as is)`;
    case 'IMAGE_FORMAT': return fr ? `« ${n.field} » : ${n.file} n’est pas un .jpg ou un .png` : `“${n.field}”: ${n.file} is not a .jpg or .png`;
    case 'IMAGE_UNREADABLE': return fr ? `« ${n.field} » : image illisible` : `“${n.field}”: unreadable image`;
    case 'CLIENT_FONT_UNKNOWN': return fr ? `fiche client : la police « ${n.family} » (${n.role}) n’est ni embarquée ni fournie, la police du modèle est gardée. Joins son fichier .ttf ou .otf dans la fiche` : `client sheet: font “${n.family}” (${n.role}) is neither embedded nor provided, the template's font is kept. Add its .ttf or .otf file to the sheet`;
    case 'CLIENT_COLOR_MISSING': return fr ? `fiche client sans couleur « ${n.roles.join('», «')} » : couleurs du modèle gardées pour ces éléments` : `client sheet has no “${n.roles.join('”, “')}” colour: template colours kept there`;
    case 'TEXT_COLOR_FIXED': return fr ? `« ${n.layer} » : texte peu lisible sur son fond (contraste ${n.ratioFrom}:1), couleur changée de ${n.from} à ${n.to} (contraste ${n.ratioTo}:1)${n.ok ? '' : ', encore faible : vérifie l’aperçu'}` : `“${n.layer}”: text hard to read on its background (contrast ${n.ratioFrom}:1), colour changed from ${n.from} to ${n.to} (contrast ${n.ratioTo}:1)${n.ok ? '' : ', still low: check the preview'}`;
    case 'TEXT_LOW_CONTRAST': return fr ? `« ${n.layer} » : texte peu lisible sur son fond (contraste ${n.ratio}:1, il faut ${n.need}:1). Change sa couleur ou celle du fond` : `“${n.layer}”: text hard to read on its background (contrast ${n.ratio}:1, needs ${n.need}:1). Change its colour or the background's`;
    default: return n.code;
  }
}

const CLIENT_PROBLEMS = {
  fr: { CLIENT_NO_NAME: () => 'la fiche n’a pas de « nom »', CLIENT_BAD_COLOR: (p) => `couleur « ${p.role} » illisible : ${p.value} (écris-la comme #E85D04)`, CLIENT_LOGO_MISSING: (p) => `logo introuvable : ${p.file}`, CLIENT_EXISTS: (p) => `${p.file} existe déjà. Ajoute --remplacer pour l’écraser.` },
  en: { CLIENT_NO_NAME: () => 'the sheet has no “nom”', CLIENT_BAD_COLOR: (p) => `colour “${p.role}” unreadable: ${p.value} (write it like #E85D04)`, CLIENT_LOGO_MISSING: (p) => `logo not found: ${p.file}`, CLIENT_EXISTS: (p) => `${p.file} already exists. Add --replace to overwrite it.` },
};

function readJson(file, t) {
  if (!existsSync(file)) return { error: t.noData(file) };
  try { return loadValues(file); } catch (e) { return { error: t.badJson(file, e.message) }; }
}

/** Reads designs (SVG, PSD, PDF, PNG, JPG) and measures each one for a style profile. */
async function readDesigns(files, assets, o, t) {
  const { fonts } = fontSet(assets, o);
  await initRenderer(readFileSync(assets.wasm), fonts.buffers);
  const render = (svg) => { const { root } = parseXml(svg); const W = parsePx(root?.getAttribute('width')) || 1000, H = parsePx(root?.getAttribute('height')) || 1000; return renderSvgText(svg, Math.min(1, 720 / Math.max(W, H))); };
  const sources = [], problems = [];
  for (const file of files) {
    if (!existsSync(file)) { problems.push(t.noData(file)); continue; }
    const ext = extname(file).toLowerCase();
    const bytes = new Uint8Array(readFileSync(file));
    let svg = null, kind2 = ext.slice(1);
    try {
      if (ext === '.svg') svg = Buffer.from(bytes).toString('utf8');
      else if (ext === '.psd') svg = importPsd(bytes, { fontsList: fonts.list }).svg;
      else if (ext === '.pdf') {
        await initPdfium(readFileSync(assets.pdfium));
        const r = importPdf(bytes, { fontsList: fonts.list, page: o.page, dpi: 72 });
        if (r.scanned) { const p = analyzePicture(r.composite, { render, file }); if (p) { p.kind = 'pdf'; sources.push(p); } problems.push(t.styleScanned(file)); continue; }
        svg = r.svg;
      } else if (['.png', '.jpg', '.jpeg'].includes(ext)) {
        const p = analyzePicture(bytes, { render, file });
        if (p) sources.push(p); else problems.push(t.styleBadFile(file));
        continue;
      } else { problems.push(t.styleBadFile(file)); continue; }
    } catch (e) { problems.push(`${file} : ${e.message}`); continue; }
    const v = validateSvg(svg, { fonts: fonts.list, lang: o.lang });
    if (!v.scene) { problems.push(t.styleBadFile(file)); continue; }
    sources.push(analyzeDesign(svg, v.scene, { render, file, kind: kind2 }));
  }
  return { fonts, sources, problems };
}

export async function runTemplateCommand(cmd, argv) {
  const { x, rest } = splitArgs(argv);
  let o;
  try { o = parseArgs(rest); } catch (e) { console.error(e.message); return 2; }
  const t = T[o.lang] || T.fr;
  const assets = locateAssets();
  const skillDir = dirname(assets.fonts);
  const builtin = join(skillDir, 'modeles');
  const library = libraryDir(x.dossier);
  if (checkLibraryDir(library, skillDir)) { console.error(t.libraryInSkill(library)); return 2; }
  const kind = TEMPLATE_COMMANDS[cmd];
  const out = (v) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));

  if (kind === 'list') {
    const list = listTemplates(builtin, library);
    if (o.json) { out({ library, templates: list }); return 0; }
    out(`${t.templates} :`);
    for (const m of list) out(`  ${m.name.padEnd(22)} ${m.width}×${m.height}${m.dpi ? ` @${m.dpi} dpi` : ''}  [${m.origin === 'skill' ? t.builtin : t.perso}]  ${t.fieldsN(m.fields, m.required)}${m.description ? `  — ${m.description}` : ''}`);
    if (!list.length) out(`  ${t.none}`);
    out(t.library(library));
    return 0;
  }

  if (kind === 'clients') {
    const list = listClients(library);
    if (o.json) { out({ library, clients: list }); return 0; }
    out(`${t.clientsTitle} :`);
    for (const c of list) out(`  ${c.id.padEnd(24)} ${c.nom}  ${Object.entries(c.couleurs).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    if (!list.length) out(`  ${t.none}`);
    out(t.library(library));
    return 0;
  }

  if (kind === 'styles') {
    const list = listStyles(library);
    if (o.json) { out({ library, styles: list }); return 0; }
    out(`${t.stylesTitle} :`);
    for (const st of list) out(`  ${st.id.padEnd(24)} ${st.nom}  (${st.designs} design(s), ${st.notes} règle(s))`);
    if (!list.length) out(`  ${t.none}`);
    out(t.library(library));
    return 0;
  }

  if (kind === 'showStyle') {
    const st = o.input && loadStyle(library, o.input);
    if (!st) { console.error(t.noStyle(o.input || '')); return 2; }
    out(o.json ? st : styleMarkdown(st, o.lang));
    return 0;
  }

  if (kind === 'analyzeStyle') {
    const name = o.name;
    if (!name) { console.error(t.styleNeedsName); return 2; }
    const prev = loadStyle(library, name);
    if (!x.files.length && !x.notes.length) { console.error(t.styleNothing); return 2; }
    const { fonts, sources, problems } = await readDesigns(x.files, assets, o, t);
    const keep = prev && (x.add || !x.files.length) ? prev.sources.filter((p) => !sources.some((n) => n.file === p.file)) : [];
    const all = [...keep, ...sources];
    const notes = [...new Set([...(prev?.notes || []), ...x.notes.map((n) => n.trim()).filter(Boolean)])];
    if (!all.length && !notes.length) { for (const p of problems) console.error(`- ${p}`); console.error(t.styleNothing); return 1; }
    const profile = { nom: prev?.nom || name, updated: new Date().toISOString().slice(0, 10), notes, sources: all, retours: prev?.retours || [], summary: summarize(all, fonts.list) };
    const paths = saveStyle(library, profile, o.lang);
    if (o.json) { out({ ok: true, file: paths.md, json: paths.json, problems, profile }); return 0; }
    out(t.styleSaved(paths.md, notes.length, all.length));
    for (const p of problems) out(`  ! ${p}`);
    out('');
    out(styleMarkdown(profile, o.lang));
    return 0;
  }

  // What the user kept, rejected or wants changed. Kept designs are measured, rejected ones never are.
  if (kind === 'feedback') {
    const name = o.name || x.files[0];
    const files = o.name ? x.files : x.files.slice(1);
    if (!name) { console.error(t.styleNeedsName); return 2; }
    const verdict = VERDICTS[slug(x.verdict || '')];
    const only = !x.verdict && (x.notes.length || x.forget.length) && !files.length && !x.idea && !x.remark; // rules alone
    if (!verdict && !only) { console.error(t.badVerdict(x.verdict)); return 2; }
    if (!only && !files.length && !x.idea && !x.remark) { console.error(t.feedbackNothing); return 2; }
    const absent = files.filter((f) => !existsSync(f));
    if (absent.length) { for (const f of absent) console.error(t.noData(f)); return 2; }
    const prev = loadStyle(library, name);
    let notes = prev?.notes || [];
    for (const q of x.forget) {
      const f = forgetRule(notes, q);
      if (!f.notes) { console.error(f.found.length ? t.forgetMany(q, f.found) : t.forgetNone(q)); return 2; }
      notes = f.notes;
    }
    notes = [...new Set([...notes, ...x.notes.map((n) => n.trim()).filter(Boolean)])];
    const { fonts, sources, problems } = await readDesigns(verdict === 'retenu' ? files : [], assets, o, t);
    const next = only ? { sources: prev?.sources || [], retours: prev?.retours || [] }
      : addFeedback(prev, { files: files.map((f) => basename(f)), measured: sources, verdict, type: x.type, idee: x.idea, remarque: x.remark, date: new Date().toISOString().slice(0, 10) });
    const profile = { nom: prev?.nom || name, updated: new Date().toISOString().slice(0, 10), notes, ...next, summary: summarize(next.sources, fonts.list) };
    const paths = saveStyle(library, profile, o.lang);
    if (o.json) { out({ ok: true, file: paths.md, json: paths.json, problems, profile }); return 0; }
    const count = (v) => profile.retours.filter((e) => e.verdict === v).length;
    out(t.feedbackSaved(paths.md, count('retenu'), count('refuse'), notes.length));
    for (const p of problems) out(`  ! ${p}`);
    return 0;
  }

  if (kind === 'saveClient') {
    if (!o.input || !existsSync(o.input)) { console.error(t.noData(o.input || '')); return 2; }
    let r;
    try { r = saveClient(o.input, library, { replace: x.replace }); } catch (e) { console.error(t.badJson(o.input, e.message)); return 1; }
    if (!r.ok) { for (const p of r.problems) console.error(`- ${(CLIENT_PROBLEMS[o.lang] || CLIENT_PROBLEMS.fr)[p.code](p)}`); return 1; }
    if (o.json) out(r); else out(t.savedClient(r.file));
    return 0;
  }

  if (kind === 'saveTemplate') {
    if (!o.input || !existsSync(o.input)) { console.error(t.noData(o.input || '')); return 2; }
    const svg = readFileSync(o.input, 'utf8');
    const { fonts } = fontSet(assets, o, false);
    const v = validateSvg(svg, { fonts: fonts.list, lang: o.lang });
    if (!v.ok) { console.error(t.invalidTemplate); for (const e of v.errors) console.error(`- ${e.message}`); return 1; }
    const title = o.name || basename(o.input, extname(o.input));
    const r = makeTemplate(svg, { title });
    if (!r.fields.length) { console.error(t.noFields); return 1; }
    const dir = join(library, 'modeles');
    mkdirSync(dir, { recursive: true });
    const dest = join(dir, `${slug(title)}.svg`);
    if (existsSync(dest) && !x.replace) { console.error(t.exists(dest)); return 1; }
    writeFileSync(dest, r.svg);
    if (o.json) { out({ ok: true, file: dest, created: r.created, fields: r.fields }); return 0; }
    out(t.savedTemplate(dest));
    for (const c of r.created) out(`  + ${t.createdField(c)}`);
    return 0;
  }

  // fields / fill need a template
  const file = o.input && findTemplate(o.input, builtin, library);
  if (!file) { console.error(t.noTemplate(o.input || '')); return 2; }
  const tplName = basename(file, extname(file));
  const svgText = readFileSync(file, 'utf8');

  if (kind === 'fields') {
    const { root } = parseXml(svgText);
    const fields = readFields(root), roles = readRoles(root);
    if (o.json) { out({ template: tplName, file, width: parsePx(root.getAttribute('width')), height: parsePx(root.getAttribute('height')), dpi: parsePx(root.getAttribute('data-dpi')) || null, fields, roles }); return 0; }
    out(`${t.fieldsOf(tplName)} (${root.getAttribute('width')}×${root.getAttribute('height')}) :`);
    for (const f of fields) {
      const bits = [f.required ? t.req : t.opt, f.genre];
      if (f.max) bits.push(t.max(f.max));
      if (f.lines > 1) bits.push(t.lines(f.lines));
      if (f.sensitive) bits.push(t.neverInvent);
      out(`  ${f.name.padEnd(16)} ${f.label} — ${bits.join(', ')}${f.example && f.kind === 'text' ? `  ${t.ex} « ${f.example} »` : ''}`);
    }
    out(`${t.roles} : ${t.colors} ${roles.colors.join(', ') || '-'} ; ${t.fonts} ${roles.fonts.join(', ') || '-'}`);
    return 0;
  }

  // ---- fill ----
  const t0 = Date.now();
  let values = {}, base = process.cwd();
  if (x.data) {
    const r = readJson(x.data, t);
    if (r.error) { console.error(r.error); return 2; }
    values = r.values; base = r.base;
  }
  let client = null;
  if (x.client) {
    const cf = findClient(x.client, library);
    if (!cf) { console.error(t.noClient(x.client)); return 2; }
    let lc;
    try { lc = loadClient(cf); } catch (e) { console.error(t.badJson(cf, e.message)); return 1; }
    if (lc.problems.length) { for (const p of lc.problems) console.error(`- ${(CLIENT_PROBLEMS[o.lang] || CLIENT_PROBLEMS.fr)[p.code](p)}`); return 1; }
    client = lc.client;
    o.fonts.push(...lc.fontFiles);
  }
  if (x.style) {
    const st = loadStyle(library, x.style);
    if (!st) { console.error(t.noStyle(x.style)); return 2; }
    const sheet = styleAsSheet(st);
    client = client ? { ...client, couleurs: { ...sheet.couleurs, ...(client.couleurs || {}) }, polices: { ...sheet.polices, ...(client.polices || {}) } } : sheet;
  }
  const { fonts, warnings: fontWarnings } = fontSet(assets, o);
  const filled = fillTemplate(svgText, { values, base, client, fonts: fonts.list, fontBuffers: fonts.buffers });
  if (!filled.ok) {
    const question = t.missingQ(tplName, filled.missing.map(t.missingItem).join(', '));
    if (o.json) out({ ok: false, missing: filled.missing.map(({ name, label, genre, kind, example, max, sensitive }) => ({ name, label, genre, kind, example, max, sensitive })), question });
    else out(question);
    return 3;
  }
  await initRenderer(readFileSync(assets.wasm), fonts.buffers);
  const { root } = parseXml(filled.svg);
  const W = parsePx(root.getAttribute('width')), H = parsePx(root.getAttribute('height'));
  const k = Math.min(1, 720 / Math.max(W, H));
  const leg = checkLegibility(filled.svg, { render: (s) => renderSvgText(s, k), client, fix: !x.noFix });
  const notes = [...filled.notes, ...leg.notes];

  const name = o.name || (client?.nom ? `${tplName}-${slug(client.nom)}` : tplName);
  const outDir = resolve(o.out || `${name}-export`);
  mkdirSync(outDir, { recursive: true });
  const svgFile = join(outDir, `${name}.svg`);
  writeFileSync(svgFile, leg.svg);
  const r = await runExport({ ...o, input: svgFile, out: outDir, name });
  r.warnings?.unshift(...fontWarnings.filter((w) => !r.warnings.some((x2) => x2.message === w.message)));
  if (r.ok) {
    const lines = [t.reportTitle, '', t.reportFrom(tplName, client?.nom), '', ...notes.map((n) => `- ${noteText(n, o.lang)}`), ''];
    appendFileSync(join(outDir, 'rapport.md'), '\n' + lines.join('\n'));
    r.files.unshift(`${name}.svg`);
  }
  if (o.json) {
    out({ ok: r.ok, out: outDir, files: r.files, notes: notes.map((n) => ({ ...n, message: noteText(n, o.lang) })), errors: r.errors?.map(({ code, message }) => ({ code, message })), warnings: r.warnings?.map(({ code, message }) => ({ code, message })) });
    return r.ok ? 0 : 1;
  }
  if (!r.ok) { for (const e of r.errors) console.error(`- ${e.message}`); return 1; }
  out(t.filled(Date.now() - t0, outDir));
  for (const f of r.files) out(`  ${f}`);
  for (const n of notes) out(`  ${['TEXT_TOO_LONG', 'TEXT_LOW_CONTRAST', 'IMAGE_LOW_RES', 'IMAGE_MISSING', 'IMAGE_FORMAT', 'CLIENT_FONT_UNKNOWN'].includes(n.code) ? '!' : '·'} ${noteText(n, o.lang)}`);
  for (const w of r.warnings) out(`  ! ${w.message}`);
  return 0;
}
