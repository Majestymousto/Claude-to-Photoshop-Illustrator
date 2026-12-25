// P5 bis — Reverse direction: an existing PSD → an SVG that follows the convention,
// so Claude can edit it and export a new PSD (+ preview) with the usual command.
//  - text layers  → <text> (editable again), font mapped to an embedded font
//  - vector shape layers with a flat colour → <path> (editable again)
//  - groups → groups; opacity, blend mode, hidden state kept
//  - everything else (photos, smart objects, layers with effects…) → embedded PNG image
import { readPsd, initializeCanvas } from 'ag-psd';

// No canvas in Node: ag-psd only needs plain image buffers when reading with useImageData.
const noCanvas = () => { throw new Error('canvas not available'); };
const plainImageData = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
import { encodePng } from './png.mjs';

const BLEND_BACK = {
  normal: 'normal', multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten',
  'color dodge': 'color-dodge', 'color burn': 'color-burn', 'hard light': 'hard-light', 'soft light': 'soft-light',
  difference: 'difference', exclusion: 'exclusion', hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity',
};
const JUSTIFY_BACK = { left: 'start', center: 'middle', right: 'end' };
const WEIGHT_WORDS = [
  [/thin|hairline/i, 100], [/extra ?light|ultra ?light/i, 200], [/light/i, 300], [/medium/i, 500],
  [/semi ?bold|demi ?bold/i, 600], [/extra ?bold|ultra ?bold/i, 800], [/black|heavy/i, 900], [/bold/i, 700],
];

/** Resolution of the PSD in pixels per inch (data-dpi of the imported SVG), or null. */
function psdDpi(psd) {
  const r = psd.imageResources?.resolutionInfo;
  if (!r || !(r.horizontalResolution > 0)) return null;
  const ppi = /cm/i.test(r.horizontalResolutionUnit || '') ? r.horizontalResolution * 2.54 : r.horizontalResolution;
  return Math.round(ppi * 1000) / 1000;
}

/** Reads a PSD with plain pixel buffers (no canvas in Node). */
export function readPsdNoCanvas(buffer, opts = {}) {
  initializeCanvas(noCanvas, plainImageData);
  return readPsd(buffer, { useImageData: true, skipThumbnail: true, ...opts });
}

/**
 * @param {Uint8Array} buffer PSD bytes
 * @param {{ fontsList: any[], lang?: 'fr'|'en' }} opts
 * @returns {{ svg: string, width: number, height: number, composite: Buffer|null, notes: object[], layers: object[] }}
 */
export function importPsd(buffer, { fontsList, defaultFamily = 'Montserrat' } = {}) {
  const psd = readPsdNoCanvas(buffer, { skipLinkedFilesData: true });
  const W = psd.width, H = psd.height;
  const notes = [];     // { layer, code, detail }
  const summary = [];   // { name, depth, kind, reason? }
  const usedNames = new Set();
  const uniqueName = (raw) => {
    let base = String(raw || 'Calque').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Calque';
    let n = base, i = 2;
    while (usedNames.has(n.toLowerCase())) n = `${base} ${i++}`;
    usedNames.add(n.toLowerCase());
    return n;
  };

  const layerOut = (l, depth, siblings, index) => {
    const name = uniqueName(l.name);
    const attrs = [`data-layer="${xml(name)}"`];
    if (l.hidden) attrs.push('display="none"');
    if (l.opacity !== undefined && l.opacity < 1) attrs.push(`opacity="${round(l.opacity, 2)}"`);
    const blend = BLEND_BACK[l.blendMode] || 'normal';
    if (blend !== 'normal') attrs.push(`style="mix-blend-mode:${blend}"`);
    if (l.protected?.position || l.protected?.composite) attrs.push('data-locked="true"');
    const note = (code, detail) => notes.push({ layer: name, code, ...(detail ? { detail } : {}) });

    if (hasActiveEffects(l.effects)) note('EFFECTS_DROPPED');
    if (l.adjustment) { note('ADJUSTMENT_SKIPPED'); summary.push({ name, depth, kind: 'skipped' }); return ''; }

    if (l.children) {
      summary.push({ name, depth, kind: 'group' });
      const inner = l.children.map((c, i) => layerOut(c, depth + 1, l.children, i)).join('');
      return `\n<g ${attrs.join(' ')} data-type="group">${inner}\n</g>`;
    }
    if (l.text && l.text.text?.trim()) {
      const t = textToSvg(l.text, fontsList, defaultFamily, (code, d) => note(code, d));
      if (t) { summary.push({ name, depth, kind: 'text' }); return `\n<g ${attrs.join(' ')} data-type="text">${t}</g>`; }
    }
    if (l.vectorMask && !l.clipping && !l.vectorMask.invert && l.vectorFill?.type === 'color' && !l.vectorStroke?.strokeEnabled) {
      const d = vectorToPath(l.vectorMask.paths || []);
      if (d) {
        summary.push({ name, depth, kind: 'shape' });
        return `\n<g ${attrs.join(' ')} data-type="shape"><path d="${d}" fill="${hex(l.vectorFill.color)}"${evenOdd(l.vectorMask.paths) ? ' fill-rule="evenodd"' : ''}/></g>`;
      }
    }
    // Solid colour fill layer without vector mask → full-canvas rectangle.
    if (!l.vectorMask && !l.clipping && l.vectorFill?.type === 'color' && !l.mask) {
      summary.push({ name, depth, kind: 'shape' });
      return `\n<g ${attrs.join(' ')} data-type="shape"><rect width="${W}" height="${H}" fill="${hex(l.vectorFill.color)}"/></g>`;
    }
    // Pixels.
    const img = pixelsOf(l, siblings, index);
    if (!img) { note('EMPTY_LAYER'); summary.push({ name, depth, kind: 'skipped' }); return ''; }
    const reason = l.placedLayer ? 'smart-object' : l.text ? 'text-unsupported' : l.vectorMask ? 'complex-shape' : 'pixels';
    summary.push({ name, depth, kind: 'image', reason });
    if (l.clipping) note('CLIPPING_APPLIED');
    const png = encodePng(img.width, img.height, img.data).toString('base64');
    return `\n<g ${attrs.join(' ')} data-type="image"><image x="${img.left}" y="${img.top}" width="${img.width}" height="${img.height}" href="data:image/png;base64,${png}"/></g>`;
  };

  const top = psd.children || [];
  let body = top.map((l, i) => layerOut(l, 0, top, i)).join('');
  // The convention wants a background first: use the bottom layer if it fits, otherwise add a transparent one.
  if (/^\n<g data-layer="[^"]*"( display="none")?( opacity="[^"]*")?[^>]*data-type="(image|shape)"/.test(body)) {
    body = body.replace(/data-type="(image|shape)"/, 'data-type="background"');
    const first = summary.find((s) => s.depth === 0 && s.kind !== 'skipped');
    if (first) first.background = true;
  } else {
    const n = uniqueName('Fond');
    body = `\n<g data-layer="${xml(n)}" data-type="background"><rect width="${W}" height="${H}" fill="#FFFFFF" fill-opacity="0"/></g>` + body;
    summary.unshift({ name: n, depth: 0, kind: 'shape', background: true, added: true });
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"${psdDpi(psd) ? ` data-dpi="${psdDpi(psd)}"` : ''}>${body}\n</svg>\n`;
  const composite = psd.imageData ? encodePng(W, H, psd.imageData.data) : null;
  return { svg, width: W, height: H, composite, compositePixels: psd.imageData?.data ?? null, notes, layers: summary };
}

function hasActiveEffects(fx) {
  if (!fx || fx.disabled) return false;
  return Object.values(fx).some((e) => (Array.isArray(e) ? e : [e]).some((x) => x && typeof x === 'object' && x.enabled === true));
}

// ---------- text ----------
function textToSvg(t, fontsList, defaultFamily, note) {
  const style = { ...(t.style || {}), ...(t.styleRuns?.[0]?.style || {}) };
  const ps = style.font?.name || '';
  const font = mapFont(ps, fontsList, defaultFamily);
  if (font.replaced) note('FONT_REPLACED', { from: ps || '?', to: `${font.family} ${font.weight}` });
  if (t.styleRuns && t.styleRuns.length > 1) {
    const sizes = new Set(t.styleRuns.map((r) => r.style?.fontSize).filter(Boolean));
    const fonts = new Set(t.styleRuns.map((r) => r.style?.font?.name).filter(Boolean));
    const colours = new Set(t.styleRuns.map((r) => r.style?.fillColor && hex(r.style.fillColor)).filter(Boolean));
    if (sizes.size > 1 || fonts.size > 1 || colours.size > 1) note('TEXT_STYLES_MERGED');
  }
  const [a, b, c, d, tx, ty] = t.transform || [1, 0, 0, 1, 0, 0];
  const uniform = Math.abs(b) < 1e-6 && Math.abs(c) < 1e-6 && Math.abs(a - d) < 1e-6 && a > 0;
  const k = uniform ? a : 1;
  const size = (style.fontSize || 12) * k;
  const leading = (style.autoLeading === false && style.leading ? style.leading : (style.fontSize || 12) * 1.2) * k;
  const justification = t.paragraphStyle?.justification || t.paragraphStyleRuns?.[0]?.style?.justification || 'left';
  const anchor = JUSTIFY_BACK[justification] || 'start';
  const lines = String(t.text).replace(/\r\n?/g, '\n').split('\n');
  let x = 0, y = 0;
  if (t.shapeType === 'box' && t.boxBounds) {
    const [bl, bt, br] = t.boxBounds;
    x = anchor === 'middle' ? (bl + br) / 2 : anchor === 'end' ? br : bl;
    y = bt + (style.fontSize || 12) * 0.9;
    note('BOX_TEXT_APPROX');
  }
  let px, py, wrap = '';
  if (uniform) { px = tx + x * k; py = ty + y * k; }
  else { px = x; py = y; wrap = ` transform="matrix(${[a, b, c, d, tx, ty].map((v) => round(v, 4)).join(' ')})"`; }
  const fill = style.fillColor ? hex(style.fillColor) : '#000000';
  const attrs = [
    `x="${round(px)}"`, `y="${round(py)}"`, `font-family="${xml(font.family)}"`, `font-size="${round(size)}"`,
    ...(font.weight !== 400 ? [`font-weight="${font.weight}"`] : []),
    ...(font.style === 'italic' || style.fauxItalic ? ['font-style="italic"'] : []),
    ...(anchor !== 'start' ? [`text-anchor="${anchor}"`] : []),
    `fill="${fill}"`,
    ...(style.tracking ? [`letter-spacing="${round((style.tracking / 1000) * size, 2)}"`] : []),
    ...(style.autoKerning === false ? ['style="font-kerning:none"'] : []),
    ...(t.orientation === 'vertical' ? [] : []),
  ];
  if (t.orientation === 'vertical') note('VERTICAL_TEXT');
  const content = lines.length === 1
    ? xml(lines[0])
    : lines.map((ln, i) => `<tspan x="${round(px)}" ${i ? `dy="${round(leading)}"` : ''}>${xml(ln || ' ')}</tspan>`).join('');
  return `<text ${attrs.join(' ')}${wrap}>${content}</text>`;
}

/**
 * PostScript name (PSD or PDF) → an embedded font (same face, same family, or a look-alike family).
 * The weight comes from the name first ("…-SemiBold" → 600). The family is recognised even behind a
 * CamelCase prefix added by an app ("InvoiceInter-SemiBold" → Inter), but never inside a word ("Printer" is not Inter).
 * hintWeight: weight declared by the file, used only when the name says nothing.
 */
export function mapFont(ps, list, defaultFamily = 'Montserrat', hintWeight = 0) {
  const name = String(ps || '');
  const exact = list.find((f) => f.postscript.toLowerCase() === name.toLowerCase());
  if (exact) return { family: exact.family, weight: exact.weight, style: exact.style, replaced: false };
  const dash = name.indexOf('-');
  const fam = dash >= 0 ? name.slice(0, dash) : name;
  const sub = dash >= 0 ? name.slice(dash + 1) : '';
  // Weight/style words may also be glued to the family ("InterSemiBold", "Inter,Bold").
  const words = camelWords(name);
  const subWords = sub ? camelWords(sub).join(' ') : words.join(' ');
  const named = WEIGHT_WORDS.find(([re]) => re.test(subWords));
  const weight = named ? named[1] : (/regular|book|normal|roman/i.test(subWords) || !(hintWeight > 0) ? 400 : Math.round(hintWeight / 100) * 100);
  const style = /italic|oblique/i.test(subWords) ? 'italic' : 'normal';
  const families = [...new Set(list.map((f) => f.family))].sort((a, b) => b.length - a.length);
  const famMatch = families.find((F) => sameFamilyName(fam, F)) || (!sub ? families.find((F) => containsFamilyWord(name, F)) : null);
  const pool = famMatch ? list.filter((f) => f.family === famMatch) : list.filter((f) => f.family === lookAlike(name, defaultFamily));
  const best = (pool.length ? pool : list).slice().sort((p, q) => Math.abs(p.weight - weight) - Math.abs(q.weight - weight) || (p.style === style ? -1 : 1))[0];
  return { family: best.family, weight: best.weight, style, replaced: !famMatch || best.weight !== weight };
}

/** "InvoiceInter-SemiBold" → ["Invoice", "Inter", "Semi", "Bold"]. */
function camelWords(s) {
  return String(s).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[\s_,+\-]+/).filter(Boolean);
}
/** The family part equals the family, or ends/starts with it at a CamelCase boundary. */
function sameFamilyName(part, family) {
  const F = family.replace(/\s+/g, '');
  if (part.toLowerCase() === F.toLowerCase()) return true;
  if (part.length > F.length && part.endsWith(F) && /[a-z0-9]/.test(part[part.length - F.length - 1]) && /[A-Z]/.test(F[0])) return true;
  if (part.length > F.length && part.startsWith(F) && /[A-Z0-9]/.test(part[F.length])) return true;
  return false;
}
function containsFamilyWord(name, family) {
  const w = camelWords(name).join(' ').toLowerCase();
  return new RegExp(`(^| )${family.toLowerCase()}( |$)`).test(w);
}

/** Closest embedded family for a font we do not have, from the look of its name (whole words only). */
function lookAlike(ps, defaultFamily) {
  const n = ' ' + camelWords(ps).join(' ').toLowerCase() + ' ';
  const has = (re) => re.test(n);
  if (has(/ (script|brush|hand|signature|vibes|calligraph\w*) /)) return 'Dancing Script';
  if (has(/ (impact|compressed|condensed|bebas|league gothic) /)) return 'Oswald';
  if (has(/ (didot|bodoni|playfair|display serif) /)) return 'Playfair Display';
  if (has(/ (times|georgia|garamond|serif|baskerville|minion|caslon|cambria|merriweather) /) && !has(/ sans /)) return 'Lora';
  if (has(/ (arial|helvetica|inter|roboto|segoe|sf pro|san francisco|open sans|verdana|tahoma|myriad|frutiger|univers|calibri) /)) return 'Inter';
  return defaultFamily;
}

// ---------- vectors ----------
function vectorToPath(paths) {
  if (!paths.length) return '';
  if (paths.some((p) => p.operation && p.operation !== 'combine')) return ''; // subtract/intersect/xor: keep as image
  const P = (x, y) => `${round(x)} ${round(y)}`;
  let d = '';
  for (const p of paths) {
    const k = p.knots || [];
    if (k.length < 2) continue;
    d += `M${P(k[0].points[2], k[0].points[3])}`;
    const n = p.open ? k.length - 1 : k.length;
    for (let i = 0; i < n; i++) {
      const a = k[i].points, b = k[(i + 1) % k.length].points;
      const straight = a[4] === a[2] && a[5] === a[3] && b[0] === b[2] && b[1] === b[3];
      d += straight ? `L${P(b[2], b[3])}` : `C${P(a[4], a[5])} ${P(b[0], b[1])} ${P(b[2], b[3])}`;
    }
    if (!p.open) d += 'Z';
  }
  return d;
}
const evenOdd = (paths) => paths.some((p) => p.fillRule === 'even-odd');

// ---------- pixels ----------
function pixelsOf(l, siblings, index) {
  const src = l.imageData;
  if (!src || !src.width || !src.height) return null;
  const width = src.width, height = src.height, left = l.left || 0, top = l.top || 0;
  const data = new Uint8Array(src.data);
  // Layer mask.
  const m = l.mask;
  if (m && !m.disabled && m.imageData) {
    const mw = m.imageData.width, mh = m.imageData.height, ml = m.left || 0, mt = m.top || 0, def = m.defaultColor ?? 255;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const X = left + x - ml, Y = top + y - mt;
      const v = X >= 0 && Y >= 0 && X < mw && Y < mh ? m.imageData.data[(Y * mw + X) * 4] : def;
      const i = (y * width + x) * 4 + 3;
      data[i] = Math.round((data[i] * v) / 255);
    }
  }
  // Clipping mask: keep only where the base layer (first non-clipped layer below) has pixels.
  if (l.clipping) {
    let j = index - 1;
    while (j >= 0 && siblings[j].clipping) j--;
    const base = j >= 0 ? siblings[j] : null;
    const bd = base?.imageData;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      let a = 0;
      if (bd) {
        const X = left + x - (base.left || 0), Y = top + y - (base.top || 0);
        if (X >= 0 && Y >= 0 && X < bd.width && Y < bd.height) a = bd.data[(Y * bd.width + X) * 4 + 3];
      }
      const i = (y * width + x) * 4 + 3;
      data[i] = Math.round((data[i] * a) / 255);
    }
  }
  let any = false;
  for (let i = 3; i < data.length; i += 4) if (data[i]) { any = true; break; }
  return any ? { left, top, width, height, data } : null;
}

// ---------- helpers ----------
const round = (v, n = 2) => Number(Number(v).toFixed(n));
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
