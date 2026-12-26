// Templates (modèles) with fields to fill, and client sheets (fiches clients).
//
// A template is a convention SVG whose layers carry data-champ="name" (see reference/modeles.md).
// Filling never invents content: a required field without a value stops the fill and is reported,
// a long text is shrunk down to a limit then reported, a photo is cropped without distortion.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { join, dirname, basename, extname, resolve, relative, isAbsolute } from 'node:path';
import { homedir } from 'node:os';
import { XMLSerializer } from '@xmldom/xmldom';
import * as fontkit from 'fontkit';
import { parseXml, elementChildren, tag, descendants, inheritedProp, parsePx, firstFamily, normalizeWeight, parseColor, ownProp, parseStyleAttr, XLINK_NS } from './svg-utils.mjs';
import { matchFont } from './validate.mjs';

// ---------- where things live ----------

/** The user's folder for personal templates and client sheets: --dossier, else $DESIGN_TO_PSD_DOSSIER, else ~/design-to-psd. */
export function libraryDir(opt) {
  return resolve(opt || process.env.DESIGN_TO_PSD_DOSSIER || join(homedir(), 'design-to-psd'));
}

/** Refuses a library inside the skill folder: it would be lost when the skill is updated. */
export function checkLibraryDir(dir, skillDir) {
  if (!skillDir) return null;
  const rel = relative(resolve(skillDir), resolve(dir));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel)) ? 'LIBRARY_IN_SKILL' : null;
}

export function slug(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'sans-nom';
}

/** Built-in templates (skill/modeles) then personal ones (library/modeles); a personal one with the same name wins. */
export function listTemplates(builtinDir, library) {
  const out = new Map();
  const add = (dir, origin) => {
    if (!dir || !existsSync(dir)) return;
    for (const f of readdirSync(dir).sort()) {
      if (!/\.svg$/i.test(f)) continue;
      const file = join(dir, f);
      try {
        const info = templateInfo(readFileSync(file, 'utf8'));
        out.set(basename(f, extname(f)), { name: basename(f, extname(f)), file, origin, ...info });
      } catch { /* unreadable file: skipped */ }
    }
  };
  add(builtinDir, 'skill');
  add(join(library, 'modeles'), 'perso');
  return [...out.values()];
}

/** A template name or a path to an .svg. */
export function findTemplate(nameOrPath, builtinDir, library) {
  if (/\.svg$/i.test(nameOrPath) && existsSync(nameOrPath)) return resolve(nameOrPath);
  const t = listTemplates(builtinDir, library).find((x) => x.name === nameOrPath || x.name === slug(nameOrPath));
  return t ? t.file : null;
}

function templateInfo(svgText) {
  const { root } = parseXml(svgText);
  if (!root) throw new Error('XML');
  const fields = readFields(root);
  return {
    title: root.getAttribute('data-modele') || '',
    description: root.getAttribute('data-modele-description') || '',
    width: parsePx(root.getAttribute('width')), height: parsePx(root.getAttribute('height')),
    dpi: parsePx(root.getAttribute('data-dpi')) || null,
    fields: fields.length, required: fields.filter((f) => f.required).length,
  };
}

// ---------- fields ----------

const SENSITIVE = new Set(['prix', 'date', 'heure', 'telephone', 'email', 'adresse', 'lien']);
const yes = (v) => /^(oui|yes|true|1)$/i.test(String(v || '').trim());

/** Every field of a template, in stacking order. */
export function readFields(root) {
  const W = parsePx(root.getAttribute('width')) || 0;
  const out = [];
  for (const el of [root, ...descendants(root)]) {
    if (tag(el) !== 'g' || !el.getAttribute('data-champ')) continue;
    const type = (el.getAttribute('data-type') || '').toLowerCase();
    const a = (n) => el.getAttribute(`data-champ-${n}`);
    const genre = (a('genre') || (type === 'image' ? 'photo' : 'texte')).toLowerCase();
    const f = {
      name: el.getAttribute('data-champ'),
      layer: el.getAttribute('data-layer'),
      kind: type === 'image' ? 'image' : 'text',
      genre,
      label: a('libelle') || el.getAttribute('data-layer'),
      required: yes(a('requis')),
      requiredIf: a('requis-si') || null,
      keep: (a('defaut') || '').toLowerCase() === 'garder',
      example: a('exemple') || '',
      sensitive: SENSITIVE.has(genre),
    };
    if (f.kind === 'text') {
      const t = [el, ...descendants(el)].find((e) => tag(e) === 'text');
      const x = parsePx(t?.getAttribute('x')) || 0;
      const anchor = (t && inheritedProp(t, 'text-anchor')) || 'start';
      f.max = parseInt(a('max'), 10) || null;
      f.width = parsePx(a('largeur')) || defaultWidth(x, anchor, W);
      f.lines = Math.max(1, parseInt(a('lignes'), 10) || 1);
      f.minScale = clamp(parseFloat(a('taille-min')) || 0.75, 0.3, 1);
      f.valign = ['haut', 'milieu', 'bas'].includes(a('ancrage')) ? a('ancrage') : 'haut';
      f.upper = yes(a('majuscules'));
      if (!f.example && t) f.example = textOf(t);
    } else {
      f.fit = (a('ajustement') || (genre === 'logo' ? 'contenir' : 'remplir')).toLowerCase() === 'contenir' ? 'contenir' : 'remplir';
      const img = [el, ...descendants(el)].find((e) => tag(e) === 'image');
      f.frame = img ? { x: parsePx(img.getAttribute('x')) || 0, y: parsePx(img.getAttribute('y')) || 0, width: parsePx(img.getAttribute('width')), height: parsePx(img.getAttribute('height')) } : null;
    }
    out.push(f);
  }
  return out;
}

/** Colour and font roles a client sheet can set (data-couleur, data-couleur-trait, data-police). */
export function readRoles(root) {
  const colors = new Set(), fonts = new Set();
  for (const el of [root, ...descendants(root)]) {
    for (const n of ['data-couleur', 'data-couleur-trait']) if (el.getAttribute?.(n)) colors.add(el.getAttribute(n));
    if (el.getAttribute?.('data-police')) fonts.add(el.getAttribute('data-police'));
  }
  return { colors: [...colors], fonts: [...fonts] };
}

function defaultWidth(x, anchor, W) {
  const m = Math.round(W * 0.06);
  if (anchor === 'middle') return Math.max(10, 2 * Math.min(x - m, W - m - x));
  if (anchor === 'end') return Math.max(10, x - m);
  return Math.max(10, W - m - x);
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function textOf(t) {
  const spans = elementChildren(t).filter((e) => tag(e) === 'tspan');
  return (spans.length ? spans.map((s) => s.textContent) : [t.textContent]).map((s) => s.replace(/\s+/g, ' ').trim()).join('\n');
}

// ---------- client sheets ----------

/** Client field names the sheet provides automatically, if the data does not. */
const CLIENT_FIELDS = {
  nom: (c) => c.nom, entreprise: (c) => c.nom, telephone: (c) => c.telephone, adresse: (c) => c.adresse,
  email: (c) => c.email, site: (c) => c.site, slogan: (c) => c.slogan,
  instagram: (c) => c.reseaux?.instagram, facebook: (c) => c.reseaux?.facebook, tiktok: (c) => c.reseaux?.tiktok,
  whatsapp: (c) => c.reseaux?.whatsapp, linkedin: (c) => c.reseaux?.linkedin, x: (c) => c.reseaux?.x,
  logo: (c) => c.logo,
};

/** Reads and checks a client sheet. Paths in it (logo, font files) become absolute. */
export function loadClient(file) {
  const c = JSON.parse(readFileSync(file, 'utf8'));
  const base = dirname(resolve(file));
  const problems = [];
  if (!c.nom) problems.push({ code: 'CLIENT_NO_NAME' });
  for (const [role, v] of Object.entries(c.couleurs || {})) if (!parseColor(v)) problems.push({ code: 'CLIENT_BAD_COLOR', role, value: v });
  if (c.logo && !/^data:/i.test(c.logo)) c.logo = resolve(base, c.logo);
  if (c.logo && !/^data:/i.test(c.logo) && !existsSync(c.logo)) problems.push({ code: 'CLIENT_LOGO_MISSING', file: c.logo });
  const fontFiles = [];
  for (const [role, v] of Object.entries(c.polices || {})) {
    if (v && typeof v === 'object') {
      for (const p of [].concat(v.fichiers || v.fichier || [])) fontFiles.push(resolve(base, p));
      c.polices[role] = v.famille || v.family || '';
    }
  }
  return { client: c, problems, fontFiles, file: resolve(file) };
}

/** Fields used when publishing (texts for the networks), written by the user or by the publier-reseaux skill. */
const PUBLISHING_KEYS = ['ton', 'hashtags', 'liens', 'publier_sur', 'regles', 'ecriture'];

/** Copies a client sheet (and its logo, font files) into library/clients/. Returns the new sheet path. */
export function saveClient(file, library, { replace = false } = {}) {
  const { client, problems, fontFiles } = loadClient(file);
  if (problems.length) return { ok: false, problems };
  const id = slug(client.nom);
  const dir = join(library, 'clients');
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, `${id}.json`);
  if (existsSync(dest) && !replace) return { ok: false, problems: [{ code: 'CLIENT_EXISTS', file: dest }] };
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  // The sheet is shared with the publier-reseaux skill: what it learnt stays, unless the new sheet says otherwise.
  if (existsSync(dest)) {
    try { const old = JSON.parse(readFileSync(dest, 'utf8')); for (const k of PUBLISHING_KEYS) if (raw[k] === undefined && old[k] !== undefined) raw[k] = old[k]; } catch { /* unreadable old sheet: replaced */ }
  }
  if (client.logo && !/^data:/i.test(client.logo)) {
    const logoName = `${id}-logo${extname(client.logo).toLowerCase()}`;
    copyFileSync(client.logo, join(dir, logoName));
    raw.logo = logoName;
  }
  if (fontFiles.length) {
    const fdir = join(dir, `${id}-polices`);
    mkdirSync(fdir, { recursive: true });
    for (const [role, v] of Object.entries(raw.polices || {})) {
      if (!v || typeof v !== 'object') continue;
      const files = [].concat(v.fichiers || v.fichier || []).map((p) => { const src = resolve(dirname(resolve(file)), p); copyFileSync(src, join(fdir, basename(src))); return `${id}-polices/${basename(src)}`; });
      raw.polices[role] = { famille: v.famille || v.family, fichiers: files };
    }
  }
  writeFileSync(dest, JSON.stringify(raw, null, 2) + '\n');
  return { ok: true, file: dest, id };
}

export function listClients(library) {
  const dir = join(library, 'clients');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
    try { const c = JSON.parse(readFileSync(join(dir, f), 'utf8')); return { id: basename(f, '.json'), nom: c.nom, file: join(dir, f), couleurs: c.couleurs || {} }; }
    catch { return { id: basename(f, '.json'), nom: '(fiche illisible)', file: join(dir, f), couleurs: {} }; }
  });
}

/** A client name (looked up in library/clients) or a path to a .json sheet. */
export function findClient(nameOrPath, library) {
  if (existsSync(nameOrPath) && /\.json$/i.test(nameOrPath)) return resolve(nameOrPath);
  const f = join(library, 'clients', `${slug(nameOrPath)}.json`);
  return existsSync(f) ? f : null;
}

// ---------- values ----------

/** Reads the data JSON. Image paths become absolute (relative to the JSON file). */
export function loadValues(file) {
  const v = JSON.parse(readFileSync(file, 'utf8'));
  return { values: v, base: dirname(resolve(file)) };
}

// ---------- fill ----------

const MIME = { png: 'image/png', jpeg: 'image/jpeg' };

/** Size of a PNG or JPEG, from its header. */
export function imageSize(bytes) {
  const b = Buffer.from(bytes);
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { type: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = b.readUInt16BE(i + 2);
      if ((m >= 0xc0 && m <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(m)) {
        let w = b.readUInt16BE(i + 7), h = b.readUInt16BE(i + 5);
        const o = jpegOrientation(b);
        if (o >= 5 && o <= 8) [w, h] = [h, w];
        return { type: 'jpeg', width: w, height: h, orientation: o };
      }
      i += 2 + len;
    }
  }
  return null;
}
function jpegOrientation(b) {
  // EXIF orientation (APP1). Only read, to report a sideways photo.
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xff) {
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m === 0xe1 && b.toString('ascii', i + 4, i + 8) === 'Exif') {
      const t = i + 10, le = b.toString('ascii', t, t + 2) === 'II';
      const r16 = (o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o)), r32 = (o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
      const ifd = t + r32(t + 4), n = r16(ifd);
      for (let k = 0; k < n; k++) { const e = ifd + 2 + k * 12; if (r16(e) === 0x0112) return r16(e + 8); }
      return 1;
    }
    if (m === 0xda) break;
    i += 2 + len;
  }
  return 1;
}

/**
 * Fills a template. Returns
 *   { ok: false, missing: [field…] }           when a required field has no value
 *   { ok: true, svg, notes: [{ code, … }] }   otherwise (notes = what was shrunk, cropped, changed).
 */
export function fillTemplate(svgText, { values = {}, base = '.', client = null, fonts, fontBuffers }) {
  const { doc, root, parseErrors } = parseXml(svgText);
  if (!root || parseErrors.length) throw new Error(`Modèle illisible : ${parseErrors[0] || 'XML'}`);
  const notes = [];
  const fields = readFields(root);
  const fontIndex = indexFonts(fonts);

  // 1. Client sheet: colours and fonts by role.
  if (client) applyClient(root, client, fontIndex, notes);

  // 2. Value of each field: data first, then the client sheet. Never the example.
  const valueOf = (f) => {
    let v = values[f.name];
    if ((v === undefined || v === null || v === '') && client && CLIENT_FIELDS[f.name]) v = CLIENT_FIELDS[f.name](client);
    if (typeof v === 'number') v = String(v);
    if (typeof v === 'string') v = v.trim();
    return v === '' ? undefined : v;
  };
  const byName = new Map(fields.map((f) => [f.name, f]));
  const needed = (f) => f.required || (f.requiredIf && byName.has(f.requiredIf) && valueOf(byName.get(f.requiredIf)) !== undefined);
  const missing = fields.filter((f) => needed(f) && valueOf(f) === undefined);
  if (missing.length) return { ok: false, missing, fields };
  const unknown = Object.keys(values).filter((k) => !k.startsWith('_') && !fields.some((f) => f.name === k));
  if (unknown.length) notes.push({ code: 'FIELD_UNKNOWN', names: unknown });

  const emptyNames = new Set();
  for (const f of fields) {
    const el = layerNode(root, f.layer);
    if (!el) continue;
    const v = valueOf(f);
    if (v === undefined) {
      if (f.keep) { notes.push({ code: 'FIELD_KEPT', field: f.name, layer: f.layer }); continue; }
      emptyNames.add(f.name);
      el.parentNode.removeChild(el);
      notes.push({ code: 'FIELD_EMPTY_REMOVED', field: f.name, layer: f.layer });
      continue;
    }
    if (f.kind === 'text') fillText(el, f, String(v), fontIndex, fontBuffers, notes);
    else fillImage(el, f, v, base, notes);
  }
  // Layers that only make sense with a field (data-champ-si="prix2"): removed when it is empty.
  for (const el of [...descendants(root)]) {
    const dep = el.getAttribute?.('data-champ-si');
    if (dep && emptyNames.has(dep) && el.parentNode) { el.parentNode.removeChild(el); notes.push({ code: 'LINKED_REMOVED', layer: el.getAttribute('data-layer'), field: dep }); }
  }
  return { ok: true, svg: new XMLSerializer().serializeToString(doc), notes, fields };
}

function indexFonts(list) {
  const m = new Map();
  for (const f of list) { const k = f.family.toLowerCase(); if (!m.has(k)) m.set(k, { family: f.family, faces: [] }); m.get(k).faces.push(f); }
  return m;
}

function layerNode(root, name) {
  return [root, ...descendants(root)].find((e) => tag(e) === 'g' && e.getAttribute('data-layer') === name) || null;
}

function setPaint(el, prop, value) {
  // The attribute wins only if no inline style sets the same property: remove it from style.
  const st = el.getAttribute('style');
  if (st && new RegExp(`(^|;)\\s*${prop}\\s*:`).test(st)) {
    el.setAttribute('style', st.split(';').filter((d) => d.split(':')[0].trim() !== prop).join(';'));
  }
  el.setAttribute(prop, value);
}

function applyClient(root, client, fontIndex, notes) {
  const colors = client.couleurs || {};
  const polices = client.polices || {};
  const usedColor = new Set(), missingColor = new Set();
  for (const el of [root, ...descendants(root)]) {
    if (el.nodeType !== 1) continue;
    const role = el.getAttribute('data-couleur');
    if (role) {
      if (colors[role]) { setPaint(el, tag(el) === 'stop' ? 'stop-color' : 'fill', colors[role]); usedColor.add(role); }
      else missingColor.add(role);
    }
    const sRole = el.getAttribute('data-couleur-trait');
    if (sRole) { if (colors[sRole]) { setPaint(el, 'stroke', colors[sRole]); usedColor.add(sRole); } else missingColor.add(sRole); }
    const fRole = el.getAttribute('data-police');
    if (fRole && polices[fRole]) {
      const fam = polices[fRole];
      if (!fontIndex.has(String(fam).toLowerCase())) { notes.push({ code: 'CLIENT_FONT_UNKNOWN', role: fRole, family: fam }); continue; }
      const faces = fontIndex.get(String(fam).toLowerCase()).faces;
      for (const t of [el, ...descendants(el)].filter((e) => tag(e) === 'text' || tag(e) === 'tspan')) {
        if (tag(t) !== 'text' && !ownProp(t, 'font-family')) continue;
        setPaint(t, 'font-family', fam);
        // Closest weight the client's font really has (no fake bold).
        const w = normalizeWeight(inheritedProp(t, 'font-weight'));
        const best = faces.reduce((a, f) => (Math.abs(f.weight - w) < Math.abs(a.weight - w) ? f : a));
        if (best.weight !== w) setPaint(t, 'font-weight', String(best.weight));
      }
    }
  }
  const missingFallback = [...missingColor].filter((r) => !usedColor.has(r));
  if (missingFallback.length) notes.push({ code: 'CLIENT_COLOR_MISSING', roles: missingFallback });
}

// ----- text -----

const fkCache = new WeakMap();
function fontkitFor(face, fonts, buffers) {
  const i = fonts.indexOf(face);
  const buf = buffers[i];
  if (!buf) return null;
  if (!fkCache.has(buf)) fkCache.set(buf, fontkit.create(Buffer.from(buf)));
  return fkCache.get(buf);
}

function measure(font, text, size, ls, kern) {
  if (!text) return 0;
  const run = font.layout(text, kern ? undefined : { kern: false });
  return run.positions.reduce((w, p) => w + p.xAdvance, 0) * (size / font.unitsPerEm) + ls * Math.max(0, [...text].length - 1);
}

/** Greedy word wrap. Returns the lines, or null if a single word is wider than the box. */
function wrap(text, width, maxLines, m) {
  const out = [];
  for (const para of text.split(/\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (m(t) <= width) { line = t; continue; }
      if (!line) return null;
      out.push(line);
      if (m(w) > width) return null;
      line = w;
    }
    out.push(line);
  }
  return out.length <= maxLines ? out : null;
}

function fillText(layerEl, f, value, fontIndex, fontBuffers, notes) {
  const t = [layerEl, ...descendants(layerEl)].find((e) => tag(e) === 'text');
  if (!t) return;
  if (f.upper) value = value.toLocaleUpperCase('fr');
  const chars = [...value.replace(/\n/g, ' ')].length;
  if (f.max && chars > f.max) notes.push({ code: 'TEXT_OVER_MAX', field: f.name, layer: f.layer, length: chars, max: f.max });

  const spans = elementChildren(t).filter((e) => tag(e) === 'tspan');
  const first = spans[0] || null;
  const family = firstFamily(inheritedProp(first || t, 'font-family'));
  const weight = normalizeWeight(inheritedProp(first || t, 'font-weight'));
  const style = (inheritedProp(first || t, 'font-style') || 'normal').toLowerCase();
  const size0 = parsePx(inheritedProp(t, 'font-size')) || 16;
  const ls0 = parsePx(inheritedProp(t, 'letter-spacing')) || 0;
  const kern = String(inheritedProp(t, 'font-kerning') || 'auto').toLowerCase() !== 'none';
  const y0 = parsePx(t.getAttribute('y'));
  const x0 = parsePx(t.getAttribute('x'));
  // Template line height: gap between its first two lines, else 1.2 × size.
  let lh0 = 1.2 * size0, tplLines = 1;
  if (spans.length > 1) {
    const dys = spans.slice(1).map((s) => parsePx(s.getAttribute('dy'))).filter(Number.isFinite);
    if (dys.length) lh0 = dys[0];
    tplLines = spans.length;
  }
  const m = matchFont(fontIndex, family, weight, style);
  const font = m && fontkitFor(m.face, [...fontIndex.values()].flatMap((x) => x.faces), fontBuffers);

  let size = size0, lines = value.split(/\n/), fitted = false, scale = 1;
  if (font) {
    for (scale = 1; scale >= f.minScale - 1e-9; scale = Math.round((scale - 0.02) * 1000) / 1000) {
      const s = round1(size0 * scale), ls = ls0 * scale;
      const w = wrap(value, f.width, f.lines, (txt) => measure(font, txt, s, ls, kern));
      if (w) { size = s; lines = w; fitted = true; break; }
    }
    if (!fitted) {
      // Still too long at the smallest size: keep every word, wrap as best as possible, and say so.
      scale = f.minScale; size = round1(size0 * scale);
      const ls = ls0 * scale, mm = (txt) => measure(font, txt, size, ls, kern);
      lines = wrapLoose(value, f.width, mm);
      const widest = Math.max(...lines.map(mm));
      notes.push({ code: 'TEXT_TOO_LONG', field: f.name, layer: f.layer, lines: lines.length, maxLines: f.lines, width: Math.round(widest), maxWidth: Math.round(f.width), size, suggest: Math.max(1, Math.floor(chars * Math.min(f.width * f.lines / Math.max(1, lines.reduce((a, l) => a + mm(l), 0)), 1)) - 1) });
    } else if (scale < 1) {
      notes.push({ code: 'TEXT_SHRUNK', field: f.name, layer: f.layer, from: size0, to: size });
    }
  } else {
    notes.push({ code: 'TEXT_NOT_MEASURED', field: f.name, layer: f.layer, family });
  }
  const k = size / size0;
  if (size !== size0) { setPaint(t, 'font-size', String(size)); for (const s of spans) if (ownProp(s, 'font-size')) setPaint(s, 'font-size', String(size)); }
  if (ls0 && k !== 1) setPaint(t, 'letter-spacing', String(round1(ls0 * k)));
  const lh = round1(lh0 * k);
  // Vertical anchor: top keeps the first baseline, bottom keeps the last one, middle keeps the centre.
  const lastTpl = y0 + (tplLines - 1) * lh0;
  let y = y0;
  if (f.valign === 'bas') y = round1(lastTpl - (lines.length - 1) * lh);
  else if (f.valign === 'milieu') y = round1((y0 + lastTpl) / 2 - ((lines.length - 1) * lh) / 2);

  // Rewrite the text: one tspan per line, carrying the first tspan's own style.
  const keep = first ? [...Array(first.attributes.length).keys()].map((i) => first.attributes[i]).filter((a) => !['x', 'y', 'dy', 'dx'].includes(a.name)) : [];
  while (t.firstChild) t.removeChild(t.firstChild);
  t.setAttribute('y', String(y));
  const docu = t.ownerDocument;
  if (lines.length === 1 && !first) {
    t.appendChild(docu.createTextNode(lines[0]));
  } else {
    lines.forEach((line, i) => {
      const s = docu.createElementNS(t.namespaceURI, 'tspan');
      for (const a of keep) s.setAttribute(a.name, a.value);
      if (Number.isFinite(x0)) s.setAttribute('x', String(x0));
      s.setAttribute('dy', i === 0 ? '0' : String(lh));
      s.appendChild(docu.createTextNode(line));
      t.appendChild(s);
    });
  }
}
const round1 = (v) => Math.round(v * 10) / 10;

function wrapLoose(text, width, m) {
  const out = [];
  for (const para of text.split(/\n/)) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${w}` : w;
      if (!line || m(t) <= width) line = t; else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}

// ----- images -----

const ALIGN = { centre: 'xMidYMid', center: 'xMidYMid', haut: 'xMidYMin', top: 'xMidYMin', bas: 'xMidYMax', bottom: 'xMidYMax', gauche: 'xMinYMid', left: 'xMinYMid', droite: 'xMaxYMid', right: 'xMaxYMid' };

function fillImage(layerEl, f, v, base, notes) {
  const img = [layerEl, ...descendants(layerEl)].find((e) => tag(e) === 'image');
  if (!img || !f.frame) return;
  const spec = typeof v === 'object' ? v : { fichier: v };
  const src = spec.fichier || spec.file || spec.src;
  let bytes;
  if (/^data:/i.test(src)) {
    const mm = /^data:([^;,]+);base64,(.*)$/is.exec(src);
    if (!mm) { notes.push({ code: 'IMAGE_UNREADABLE', field: f.name, file: 'data:' }); return; }
    bytes = Buffer.from(mm[2], 'base64');
  } else {
    const file = resolve(base, src);
    if (!existsSync(file)) { notes.push({ code: 'IMAGE_MISSING', field: f.name, file: src }); return; }
    bytes = readFileSync(file);
  }
  const info = imageSize(bytes);
  if (!info) { notes.push({ code: 'IMAGE_FORMAT', field: f.name, file: src }); return; }
  const mime = MIME[info.type];
  if (info.orientation && info.orientation !== 1) notes.push({ code: 'IMAGE_ROTATED', field: f.name, file: basename(String(src)) });
  const align = ALIGN[String(spec.cadrage || spec.crop || 'centre').toLowerCase()] || 'xMidYMid';
  img.setAttribute('preserveAspectRatio', `${align} ${f.fit === 'contenir' ? 'meet' : 'slice'}`);
  img.removeAttributeNS?.(XLINK_NS, 'href');
  img.removeAttribute('xlink:href');
  img.setAttribute('href', `data:${mime};base64,${bytes.toString('base64')}`);
  const fr = f.frame, rImg = info.width / info.height, rFr = fr.width / fr.height;
  const cropped = f.fit === 'remplir' && Math.abs(rImg - rFr) / rFr > 0.01;
  // Pixels of the photo that end up in the frame (at 1:1 design px), to warn about blur.
  const shown = f.fit === 'remplir' ? Math.min(info.width / fr.width, info.height / fr.height) : Math.max(info.width / fr.width, info.height / fr.height);
  notes.push({ code: cropped ? 'IMAGE_CROPPED' : 'IMAGE_PLACED', field: f.name, layer: f.layer, file: basename(String(src)).slice(0, 60), size: `${info.width}×${info.height}`, frame: `${Math.round(fr.width)}×${Math.round(fr.height)}`, orientation: rImg > 1.02 ? 'paysage' : rImg < 0.98 ? 'portrait' : 'carrée', align });
  if (shown < 0.75) notes.push({ code: 'IMAGE_LOW_RES', field: f.name, layer: f.layer, size: `${info.width}×${info.height}`, frame: `${Math.round(fr.width)}×${Math.round(fr.height)}` });
}

// ---------- legibility ----------

const lum = ({ r, g, b }) => { const c = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b); };
export const contrastRatio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
const hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();

/**
 * Checks every visible text layer against what is behind it (render without the layer, look at the
 * pixels the text covers). A text below the threshold gets the most readable colour among the
 * client's text colour, its background colour, white and near-black; each change is reported.
 * render(svgText) → { width, height, pixels } at a reduced scale.
 */
export function checkLegibility(svgText, { render, client = null, fix = true }) {
  const { doc, root } = parseXml(svgText);
  const notes = [];
  const texts = [...descendants(root)].filter((e) => tag(e) === 'g' && (e.getAttribute('data-type') || '') === 'text' && e.getAttribute('data-layer'));
  const candidates = [client?.couleurs?.texte, client?.couleurs?.fond, client?.couleurs?.principale, '#FFFFFF', '#141414'].filter((c) => parseColor(c));
  for (const layer of texts) {
    if (isHidden(layer)) continue;
    const t = [layer, ...descendants(layer)].find((e) => tag(e) === 'text');
    const fillV = t && inheritedProp(t, 'fill');
    const color = parseColor(fillV);
    if (!color || color.a === 0) continue;
    const full = render(new XMLSerializer().serializeToString(doc));
    const parent = layer.parentNode, next = layer.nextSibling;
    parent.removeChild(layer);
    const without = render(new XMLSerializer().serializeToString(doc));
    parent.insertBefore(layer, next);
    // Text pixels: where the full render differs from the render without the text.
    const bg = [];
    const P = full.pixels, Q = without.pixels;
    for (let i = 0; i < P.length; i += 4) {
      const d = Math.abs(P[i] - Q[i]) + Math.abs(P[i + 1] - Q[i + 1]) + Math.abs(P[i + 2] - Q[i + 2]) + Math.abs(P[i + 3] - Q[i + 3]);
      if (d > 60) bg.push(Q[i + 3] < 128 ? { r: 255, g: 255, b: 255 } : { r: Q[i], g: Q[i + 1], b: Q[i + 2] });
    }
    if (bg.length < 4) continue;
    const ratios = bg.map((c) => contrastRatio(color, c)).sort((a, b) => a - b);
    const median = ratios[Math.floor(ratios.length / 2)];
    const low = ratios[Math.floor(ratios.length * 0.25)];
    const size = parsePx(inheritedProp(t, 'font-size')) || 16;
    const weight = normalizeWeight(inheritedProp(t, 'font-weight'));
    const need = size >= 24 || (size >= 18.6 && weight >= 700) ? 3 : 4.5;
    if (median >= need && low >= need * 0.6) continue;
    const name = layer.getAttribute('data-layer');
    if (!fix || [t, ...descendants(t)].some((e) => /url\(/.test(String(ownProp(e, 'fill') || '')))) { notes.push({ code: 'TEXT_LOW_CONTRAST', layer: name, ratio: round1(median), need }); continue; }
    const scoreOf = (c) => { const rs = bg.map((b) => contrastRatio(parseColor(c), b)).sort((a, b) => a - b); return rs[Math.floor(rs.length / 2)]; };
    // The client's own colours first (in order), as long as they are clearly readable; else the most readable.
    const scored = candidates.map((c) => ({ c, s: scoreOf(c) }));
    const best = scored.find((x) => x.s >= need * 1.5) || scored.sort((a, b) => b.s - a.s)[0];
    if (!best || best.s <= median) { notes.push({ code: 'TEXT_LOW_CONTRAST', layer: name, ratio: round1(median), need }); continue; }
    for (const e of [t, ...descendants(t)]) if (tag(e) === 'text' || ownProp(e, 'fill') !== undefined) setPaint(e, 'fill', best.c);
    notes.push({ code: 'TEXT_COLOR_FIXED', layer: name, from: hex(color), to: String(best.c).toUpperCase(), ratioFrom: round1(median), ratioTo: round1(best.s), ok: best.s >= need });
  }
  return { svg: new XMLSerializer().serializeToString(doc), notes };
}

function isHidden(el) {
  for (let e = el; e && e.nodeType === 1; e = e.parentNode) {
    const st = parseStyleAttr(e);
    if (e.getAttribute('display') === 'none' || e.getAttribute('visibility') === 'hidden' || st.display === 'none' || e.getAttribute('opacity') === '0') return true;
  }
  return false;
}

// ---------- save a design as a template ----------

const PRICE = /\d[\d\s.,]*\s*(fcfa|cfa|f\b|€|eur|euros?|\$|usd|xof|dh|mad|da|dzd|tnd|£)|(€|\$|£)\s*\d/i;
const DATE = /\b\d{1,2}[\/.-]\d{1,2}([\/.-]\d{2,4})?\b|\b\d{1,2}(er)?\s+(janv|févr|fevr|mars|avr|mai|juin|juil|août|aout|sept|oct|nov|déc|dec)[a-zéû]*\.?(\s+\d{4})?|\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/i;
const PHONE = /(\+\d{2,3}[\s.]?)?(\d{2}[\s.]?){4,}\d{1,2}/;

/**
 * Turns one of the user's designs into a template: every text and image layer that has no
 * data-champ gets one. Prices, dates and phone numbers become required (never reused silently),
 * other texts keep their current content when no value is given.
 */
export function makeTemplate(svgText, { title } = {}) {
  const { doc, root, parseErrors } = parseXml(svgText);
  if (!root || parseErrors.length) throw new Error(`Design illisible : ${parseErrors[0] || 'XML'}`);
  const used = new Set(readFields(root).map((f) => f.name));
  const created = [];
  for (const el of descendants(root)) {
    if (tag(el) !== 'g' || el.getAttribute('data-champ')) continue;
    const type = (el.getAttribute('data-type') || '').toLowerCase();
    if (type !== 'text' && type !== 'image') continue;
    let name = slug(el.getAttribute('data-layer')).replace(/-/g, '_'), n = 2;
    while (used.has(name)) name = `${slug(el.getAttribute('data-layer')).replace(/-/g, '_')}_${n++}`;
    used.add(name);
    el.setAttribute('data-champ', name);
    if (type === 'text') {
      const t = [el, ...descendants(el)].find((e) => tag(e) === 'text');
      const current = t ? textOf(t) : '';
      const genre = PRICE.test(current) ? 'prix' : DATE.test(current) ? 'date' : PHONE.test(current) ? 'telephone' : 'texte';
      const lines = current.split('\n').length;
      el.setAttribute('data-champ-genre', genre);
      el.setAttribute('data-champ-exemple', current.replace(/\n/g, ' '));
      if (lines > 1) el.setAttribute('data-champ-lignes', String(lines));
      if (SENSITIVE.has(genre)) el.setAttribute('data-champ-requis', 'oui');
      else el.setAttribute('data-champ-defaut', 'garder');
      created.push({ name, layer: el.getAttribute('data-layer'), genre, required: SENSITIVE.has(genre) });
    } else {
      el.setAttribute('data-champ-genre', /logo/i.test(el.getAttribute('data-layer')) ? 'logo' : 'photo');
      el.setAttribute('data-champ-defaut', 'garder');
      created.push({ name, layer: el.getAttribute('data-layer'), genre: 'photo', required: false });
    }
  }
  if (title && !root.getAttribute('data-modele')) root.setAttribute('data-modele', title);
  return { svg: new XMLSerializer().serializeToString(doc), created, fields: readFields(root) };
}

