// Style profiles: learn the user's habits from their designs (fonts, weights, colours, proportions,
// margins) plus their own rules, then reuse them for new designs and templates.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { XMLSerializer } from '@xmldom/xmldom';
import { parseXml, descendants, tag, parsePx, parseColor } from './svg-utils.mjs';
import { flattenLayers } from './parse.mjs';
import { slug, imageSize, contrastRatio } from './templates.mjs';

// ---------- colours ----------

const hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const dist = (a, b) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
const sat = ({ r, g, b }) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; };
const lum = ({ r, g, b }) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** Main colours of a render, with their share of the surface (0–1). */
export function palette({ width, height, pixels }, max = 8) {
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 40000)));
  const buckets = new Map();
  let total = 0;
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    const i = (y * width + x) * 4;
    if (pixels[i + 3] < 128) continue;
    const k = ((pixels[i] >> 4) << 8) | ((pixels[i + 1] >> 4) << 4) | (pixels[i + 2] >> 4);
    const b = buckets.get(k) || { r: 0, g: 0, b: 0, n: 0 };
    b.r += pixels[i]; b.g += pixels[i + 1]; b.b += pixels[i + 2]; b.n++;
    buckets.set(k, b);
    total++;
  }
  const sorted = [...buckets.values()].map((b) => ({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n, n: b.n })).sort((a, b) => b.n - a.n);
  const clusters = [];
  for (const c of sorted) {
    const near = clusters.find((k) => dist(k, c) < 48);
    if (near) { const n = near.n + c.n; near.r = (near.r * near.n + c.r * c.n) / n; near.g = (near.g * near.n + c.g * c.n) / n; near.b = (near.b * near.n + c.b * c.n) / n; near.n = n; }
    else clusters.push({ ...c });
  }
  return clusters.sort((a, b) => b.n - a.n).filter((c) => c.n / total >= 0.015).slice(0, max)
    .map((c) => ({ color: hex(c), share: Math.round((c.n / total) * 1000) / 1000 }));
}

// ---------- one design ----------

/** Summary of one design given as SVG (convention, or imported from a PSD/PDF). */
export function analyzeDesign(svgText, scene, { render, file, kind }) {
  const W = scene.width, H = scene.height;
  const full = render(svgText);
  const texts = flattenLayers(scene.layers).filter((l) => l.type === 'text' && !l.hidden && l.text?.content);
  const t = texts.map((l) => ({
    family: l.text.fontFamily, weight: l.text.fontWeight, size: l.text.fontSize, anchor: l.text.anchor,
    upper: /\p{L}/u.test(l.text.content) && l.text.content === l.text.content.toLocaleUpperCase('fr'),
    letterSpacing: l.text.letterSpacing || 0, fill: parseColor(l.text.fill) ? hex(parseColor(l.text.fill)) : null,
    chars: [...l.text.content].length, lines: l.text.lines?.length || 1,
  }));
  // Text block margins: pixels that change when every text layer is removed.
  const { doc, root } = parseXml(svgText);
  for (const g of [...descendants(root)].filter((e) => tag(e) === 'g' && e.getAttribute('data-type') === 'text')) g.parentNode?.removeChild(g);
  const bare = render(new XMLSerializer().serializeToString(doc));
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  const P = full.pixels, Q = bare.pixels, w = full.width;
  for (let i = 0; i < P.length; i += 4) {
    if (Math.abs(P[i] - Q[i]) + Math.abs(P[i + 1] - Q[i + 1]) + Math.abs(P[i + 2] - Q[i + 2]) > 90) { const p = i / 4, x = p % w, y = (p - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const sx = W / full.width, sy = H / full.height;
  const margins = x1 < 0 ? null : { side: round3(Math.min(x0 * sx, W - (x1 + 1) * sx) / W), top: round3((y0 * sy) / H), bottom: round3((H - (y1 + 1) * sy) / H) };
  const radii = [...descendants(parseXml(svgText).root)].filter((e) => tag(e) === 'rect').map((e) => parsePx(e.getAttribute('rx'))).filter((v) => v > 0);
  const effects = flattenLayers(scene.layers).flatMap((l) => l.effects || []);
  return {
    file: basename(file), kind, width: W, height: H,
    palette: palette(full), texts: t, margins,
    radius: radii.length ? Math.round(median(radii.map((r) => r / Math.min(W, H) * 1000))) / 1000 : 0,
    shadows: effects.filter((e) => /shadow|filter|blur/.test(e)).length, gradients: effects.filter((e) => /gradient/.test(e)).length,
  };
}

/** Summary of a picture (PNG/JPEG): only its colours are read automatically. */
export function analyzePicture(bytes, { render, file }) {
  const info = imageSize(bytes);
  if (!info) return null;
  const mime = info.type === 'png' ? 'image/png' : 'image/jpeg';
  const k = Math.min(1, 900 / Math.max(info.width, info.height));
  const w = Math.max(1, Math.round(info.width * k)), h = Math.max(1, Math.round(info.height * k));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><image width="${w}" height="${h}" href="data:${mime};base64,${Buffer.from(bytes).toString('base64')}"/></svg>`;
  return { file: basename(file), kind: 'image', width: info.width, height: info.height, palette: palette(render(svg)), texts: [], margins: null, radius: null, shadows: null, gradients: null };
}

// ---------- the whole style ----------

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const round3 = (v) => Math.round(v * 1000) / 1000;
const mode = (items, key) => { const m = new Map(); for (const it of items) { const k = key(it); m.set(k, (m.get(k) || 0) + (it.w || 1)); } return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]; };

/** Combines the designs' summaries into a profile: fonts by role, colours by role, proportions, layout. */
export function summarize(sources, fontsList = []) {
  const designs = sources.filter((s) => s.texts?.length);
  const embedded = new Set(fontsList.map((f) => f.family.toLowerCase()));
  // Titles: the largest text of each design. Body: the text with the most characters among the small ones.
  const titles = designs.map((d) => d.texts.reduce((a, b) => (b.size > a.size ? b : a)));
  const bodies = designs.map((d) => { const max = Math.max(...d.texts.map((x) => x.size)); const small = d.texts.filter((x) => x.size <= max * 0.6); return small.length ? small.reduce((a, b) => (b.chars > a.chars ? b : a)) : null; }).filter(Boolean);
  const titleFont = titles.length ? mode(titles, (x) => `${x.family}|${x.weight}`) : null;
  const bodyFont = bodies.length ? mode(bodies.map((b) => ({ ...b, w: b.chars })), (x) => `${x.family}|${x.weight}`) : null;
  const ratios = designs.map((d, i) => (bodies[i] ? titles[i].size / bodies[i].size : null)).filter(Boolean);
  const allTexts = designs.flatMap((d) => d.texts);
  const anchors = { start: 0, middle: 0, end: 0 };
  for (const x of allTexts) anchors[x.anchor in anchors ? x.anchor : 'start'] += 1;
  const spaced = allTexts.filter((x) => x.letterSpacing > 0 && x.upper);

  // Colours: merge every design's palette, weighted by share.
  const merged = [];
  for (const s of sources) for (const p of s.palette || []) {
    const c = parseColor(p.color);
    const near = merged.find((m) => dist(m, c) < 40);
    if (near) { const n = near.w + p.share; near.r = (near.r * near.w + c.r * p.share) / n; near.g = (near.g * near.w + c.g * p.share) / n; near.b = (near.b * near.w + c.b * p.share) / n; near.w = n; near.in.add(s.file); }
    else merged.push({ ...c, w: p.share, in: new Set([s.file]) });
  }
  merged.sort((a, b) => b.w - a.w);
  const fond = merged[0] || null;
  const vivid = merged.filter((m) => sat(m) > 0.25 && (!fond || dist(m, fond) > 60)).sort((a, b) => b.w * (0.5 + sat(b)) - a.w * (0.5 + sat(a)));
  const principale = vivid[0] || merged.find((m) => m !== fond) || null;
  const secondaire = vivid.find((m) => m !== principale && (!principale || dist(m, principale) > 60)) || null;
  const textFills = allTexts.filter((x) => x.fill).map((x) => ({ ...x, w: x.chars }));
  let texte = textFills.length ? parseColor(mode(textFills, (x) => x.fill)) : null;
  if (fond && (!texte || contrastRatio(texte, fond) < 3)) texte = contrastRatio({ r: 20, g: 20, b: 20 }, fond) >= contrastRatio({ r: 255, g: 255, b: 255 }, fond) ? { r: 20, g: 20, b: 20 } : { r: 255, g: 255, b: 255 };

  const split = (k) => (k ? { family: k.split('|')[0], weight: Number(k.split('|')[1]) } : null);
  const tf = split(titleFont), bf = split(bodyFont);
  const margins = sources.map((s) => s.margins).filter(Boolean);
  const withLayout = sources.filter((s) => s.radius !== null);
  return {
    designs: sources.length, withText: designs.length, pictures: sources.filter((s) => s.kind === 'image').length,
    fonts: {
      title: tf && { ...tf, embedded: embedded.has(tf.family.toLowerCase()), upper: titles.filter((x) => x.upper).length, of: titles.length },
      body: bf && { ...bf, embedded: embedded.has(bf.family.toLowerCase()) },
      ratio: ratios.length ? Math.round(median(ratios) * 10) / 10 : null,
      spacedLabels: spaced.length ? { count: spaced.length, letterSpacing: Math.round(median(spaced.map((x) => x.letterSpacing / x.size)) * 100) / 100 } : null,
      others: [...new Set(allTexts.map((x) => x.family))].filter((f) => f !== tf?.family && f !== bf?.family),
    },
    colors: {
      fond: fond && hex(fond), principale: principale && hex(principale), secondaire: secondaire && hex(secondaire), texte: texte && hex(texte),
      dark: fond ? lum(fond) < 0.45 : null,
      all: merged.slice(0, 8).map((m) => ({ color: hex(m), designs: m.in.size })),
    },
    layout: {
      align: allTexts.length ? Object.entries(anchors).sort((a, b) => b[1] - a[1])[0][0] : null,
      alignShare: allTexts.length ? Math.round((Math.max(...Object.values(anchors)) / allTexts.length) * 100) : null,
      margin: margins.length ? Math.round(median(margins.map((m) => m.side)) * 100) : null,
      top: margins.length ? Math.round(median(margins.map((m) => m.top)) * 100) : null,
      radius: withLayout.length ? median(withLayout.map((s) => s.radius)) : null,
      shadows: withLayout.filter((s) => s.shadows > 0).length, gradients: withLayout.filter((s) => s.gradients > 0).length, of: withLayout.length,
    },
  };
}

/** Colours and fonts in the shape of a client sheet, so templates can use a style with --style. */
export function styleAsSheet(profile) {
  const s = profile.summary;
  const couleurs = Object.fromEntries(Object.entries({ fond: s.colors.fond, principale: s.colors.principale, secondaire: s.colors.secondaire, texte: s.colors.texte }).filter(([, v]) => v));
  const polices = {};
  if (s.fonts.title?.embedded) polices.titre = s.fonts.title.family;
  if (s.fonts.body?.embedded) polices.texte = s.fonts.body.family;
  return { couleurs, polices };
}

// ---------- storage ----------

export function stylePaths(library, name) {
  const dir = join(library, 'styles');
  return { dir, json: join(dir, `${slug(name)}.json`), md: join(dir, `${slug(name)}.md`) };
}

export function loadStyle(library, nameOrPath) {
  const file = existsSync(nameOrPath) && /\.json$/i.test(nameOrPath) ? nameOrPath : stylePaths(library, nameOrPath).json;
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

export function listStyles(library) {
  const dir = join(library, 'styles');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
    try { const s = JSON.parse(readFileSync(join(dir, f), 'utf8')); return { id: basename(f, '.json'), nom: s.nom, designs: s.sources.length, notes: s.notes.length, md: join(dir, `${basename(f, '.json')}.md`) }; }
    catch { return { id: basename(f, '.json'), nom: '(illisible)', designs: 0, notes: 0 }; }
  });
}

export function saveStyle(library, profile, lang = 'fr') {
  const p = stylePaths(library, profile.nom);
  mkdirSync(p.dir, { recursive: true });
  writeFileSync(p.json, JSON.stringify(profile, null, 2) + '\n');
  writeFileSync(p.md, styleMarkdown(profile, lang));
  return p;
}

// ---------- the readable profile ----------

const pct = (n) => `${n} %`;
export function styleMarkdown(profile, lang = 'fr') {
  const s = profile.summary, f = s.fonts, c = s.colors, l = s.layout;
  const en = lang === 'en';
  const L = [];
  const fontLine = (x) => `${x.family} ${x.weight}${x.embedded ? '' : en ? ' (not embedded: provide its .ttf/.otf file, or use the closest embedded font)' : ' (non embarquée : fournis son fichier .ttf/.otf, sinon la plus proche des polices embarquées)'}`;
  L.push(en ? `# Style “${profile.nom}”` : `# Style « ${profile.nom} »`, '');
  L.push(en ? `Learnt from ${s.designs} design(s)${s.pictures ? `, ${s.pictures} of them pictures (colours only; Claude looks at them for the rest)` : ''}. Updated ${profile.updated}.` : `Appris à partir de ${s.designs} design(s)${s.pictures ? `, dont ${s.pictures} image(s) (couleurs seulement ; Claude les regarde pour le reste)` : ''}. Mis à jour le ${profile.updated}.`, '');
  L.push(en ? '## My rules (always first)' : '## Mes règles (toujours en priorité)', '');
  if (profile.notes.length) for (const n of profile.notes) L.push(`- ${n}`); else L.push(en ? '- (none yet: add some with --note "…")' : '- (aucune pour l’instant : ajoute-les avec --note "…")');
  L.push('', en ? '## Fonts' : '## Polices', '');
  if (f.title) L.push(en ? `- Titles: ${fontLine(f.title)}${f.title.upper ? `, in CAPITALS in ${f.title.upper} design(s) out of ${f.title.of}` : ', not in capitals'}.` : `- Titres : ${fontLine(f.title)}${f.title.upper ? `, en MAJUSCULES dans ${f.title.upper} design(s) sur ${f.title.of}` : ', pas en majuscules'}.`);
  if (f.body) L.push(en ? `- Body text: ${fontLine(f.body)}.` : `- Texte courant : ${fontLine(f.body)}.`);
  if (f.ratio) L.push(en ? `- Titles are about ${f.ratio} × the size of the body text.` : `- Les titres font environ ${String(f.ratio).replace('.', ',')} × la taille du texte courant.`);
  if (f.spacedLabels) L.push(en ? `- Small labels in capitals with spaced letters (letter-spacing ≈ ${f.spacedLabels.letterSpacing} × the size).` : `- Petits intitulés en majuscules aux lettres espacées (letter-spacing ≈ ${String(f.spacedLabels.letterSpacing).replace('.', ',')} × la taille).`);
  if (f.others.length) L.push(en ? `- Also used: ${f.others.join(', ')}.` : `- Aussi utilisées : ${f.others.join(', ')}.`);
  if (!f.title && !f.body) L.push(en ? '- No text read (pictures only): look at the pictures for the fonts.' : '- Aucun texte lu (images seulement) : regarde les images pour les polices.');
  L.push('', en ? '## Colours' : '## Couleurs', '');
  const role = (k, label) => c[k] && L.push(`- ${label} : ${c[k]}`);
  role('fond', en ? 'Background' : 'Fond'); role('principale', en ? 'Main' : 'Principale'); role('secondaire', en ? 'Accent' : 'Secondaire'); role('texte', en ? 'Text' : 'Texte');
  if (c.dark !== null) L.push(en ? `- Overall: ${c.dark ? 'dark backgrounds' : 'light backgrounds'}.` : `- Ambiance : ${c.dark ? 'fonds sombres' : 'fonds clairs'}.`);
  if (c.all.length) L.push(en ? `- Full palette: ${c.all.map((x) => x.color).join(', ')}.` : `- Palette complète : ${c.all.map((x) => x.color).join(', ')}.`);
  L.push('', en ? '## Layout' : '## Mise en page', '');
  if (l.align && l.alignShare >= 55) L.push(en ? `- Alignment: ${{ start: 'left', middle: 'centred', end: 'right' }[l.align]} (${pct(l.alignShare)} of texts).` : `- Alignement : ${{ start: 'à gauche', middle: 'centré', end: 'à droite' }[l.align]} (${pct(l.alignShare)} des textes).`);
  else if (l.align) L.push(en ? '- Alignment: varies from one design to another (no clear habit).' : '- Alignement : variable d’un design à l’autre (pas d’habitude nette).');
  if (l.margin !== null) L.push(en ? `- Side margins: about ${pct(l.margin)} of the width; text starts about ${pct(l.top)} from the top.` : `- Marges sur les côtés : environ ${pct(l.margin)} de la largeur ; le texte commence à environ ${pct(l.top)} du haut.`);
  if (l.of) {
    L.push(l.radius ? (en ? `- Rounded corners (radius ≈ ${Math.round(l.radius * 1000) / 10} % of the short side).` : `- Coins arrondis (rayon ≈ ${String(Math.round(l.radius * 1000) / 10).replace('.', ',')} % du petit côté).`) : (en ? '- Square corners.' : '- Coins droits.'));
    L.push(en ? `- Shadows in ${l.shadows} of ${l.of} design(s), gradients in ${l.gradients} of ${l.of}.` : `- Ombres dans ${l.shadows} design(s) sur ${l.of}, dégradés dans ${l.gradients} sur ${l.of}.`);
  }
  L.push('', en ? '## Designs studied' : '## Designs étudiés', '');
  for (const d of profile.sources) L.push(`- ${d.file} (${d.kind}, ${d.width}×${d.height})`);
  L.push('', en ? '## How Claude uses it' : '## Comment Claude s’en sert', '');
  L.push(en ? '- New design: follow “My rules” first, then the fonts, colours, proportions and margins above. Change only what the user asks.' : '- Nouveau design : suivre d’abord « Mes règles », puis les polices, couleurs, proportions et marges ci-dessus. Ne changer que ce que l’utilisateur demande.');
  L.push(en ? `- Template: \`remplir <template> --style "${profile.nom}"\` applies these colours and fonts (a client sheet given with --client wins).` : `- Modèle : \`remplir <modèle> --style "${profile.nom}"\` applique ces couleurs et polices (une fiche client donnée avec --client passe avant).`);
  return L.join('\n') + '\n';
}
