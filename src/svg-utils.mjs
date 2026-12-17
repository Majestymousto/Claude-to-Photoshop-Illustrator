// Small helpers shared by parse, validate and fallback.
import { DOMParser } from '@xmldom/xmldom';

export const SVG_NS = 'http://www.w3.org/2000/svg';
export const XLINK_NS = 'http://www.w3.org/1999/xlink';

/** Tags allowed directly under <svg> next to layers. */
export const ROOT_META_TAGS = new Set(['defs', 'title', 'desc', 'metadata']);
export const LAYER_TYPES = new Set(['background', 'text', 'image', 'shape', 'group']);
export const SHAPE_TAGS = new Set(['rect', 'circle', 'ellipse', 'polygon', 'polyline', 'path', 'line', 'g', 'use']);
export const BLEND_MODES = new Set([
  'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn',
  'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
]);

/**
 * Parses SVG text. Returns { doc, root, parseErrors }.
 * xmldom reports problems through onError; we collect them instead of throwing.
 */
export function parseXml(svgText) {
  const parseErrors = [];
  const parser = new DOMParser({
    onError: (level, msg) => { if (level !== 'warning') parseErrors.push(String(msg).split('\n')[0]); },
  });
  let doc = null;
  try {
    doc = parser.parseFromString(svgText, 'image/svg+xml');
  } catch (e) {
    parseErrors.push(String(e.message || e).split('\n')[0]);
  }
  const root = doc?.documentElement ?? null;
  return { doc, root, parseErrors };
}

/** Element children only (skips text, comments, processing instructions). */
export function elementChildren(el) {
  const out = [];
  for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) out.push(n);
  return out;
}

/** Local tag name without prefix, lower-cased. */
export function tag(el) {
  return (el.localName || el.nodeName || '').toLowerCase();
}

/** All descendant elements, depth first, document order. */
export function descendants(el) {
  const out = [];
  const walk = (e) => { for (const c of elementChildren(e)) { out.push(c); walk(c); } };
  walk(el);
  return out;
}

/** Parses a style="a: b; c: d" attribute into a Map. */
export function parseStyleAttr(el) {
  const map = new Map();
  const s = el.getAttribute && el.getAttribute('style');
  if (!s) return map;
  for (const part of s.split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    const v = part.slice(i + 1).trim();
    if (k) map.set(k, v);
  }
  return map;
}

/** Own value of a presentation property: style="" wins over the attribute. */
export function ownProp(el, name) {
  const st = parseStyleAttr(el);
  if (st.has(name)) return st.get(name);
  const a = el.getAttribute && el.getAttribute(name);
  return a === null || a === undefined || a === '' ? undefined : a;
}

/** Inherited presentation property: walks up to (and including) stopAt. */
export function inheritedProp(el, name, stopAt = null) {
  for (let e = el; e && e.nodeType === 1; e = e.parentNode) {
    const v = ownProp(e, name);
    if (v !== undefined && v !== 'inherit') return v;
    if (e === stopAt) break;
  }
  return undefined;
}

/** "12", "12px", "12.5" → number; anything else → NaN. */
export function parsePx(v) {
  if (v === undefined || v === null) return NaN;
  const m = /^\s*(-?\d+(?:\.\d+)?|-?\.\d+)\s*(px)?\s*$/i.exec(String(v));
  return m ? parseFloat(m[1]) : NaN;
}

/** href or xlink:href of an element. */
export function getHref(el) {
  return el.getAttribute('href') || el.getAttributeNS?.(XLINK_NS, 'href') || el.getAttribute('xlink:href') || '';
}

/** First family of a font-family list, without quotes. */
export function firstFamily(v) {
  if (!v) return undefined;
  return v.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
}

/** CSS font-weight → number. */
export function normalizeWeight(v) {
  if (v === undefined) return 400;
  const s = String(v).trim().toLowerCase();
  if (s === 'normal') return 400;
  if (s === 'bold') return 700;
  if (s === 'lighter') return 300;
  if (s === 'bolder') return 800;
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : 400;
}

/** Readable path of a node for error messages: svg > g[Bandeau] > text */
export function describeNode(el) {
  const parts = [];
  for (let e = el; e && e.nodeType === 1; e = e.parentNode) {
    const name = e.getAttribute('data-layer');
    const id = e.getAttribute('id');
    parts.unshift(name ? `${tag(e)}[« ${name} »]` : id ? `${tag(e)}#${id}` : tag(e));
  }
  return parts.join(' › ');
}

/** Line number from xmldom (when available). */
export function lineOf(el) {
  return el.lineNumber ?? null;
}

// ---------- colours ----------
const NAMED = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00',
  orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', gray: '#808080', grey: '#808080', silver: '#c0c0c0',
  navy: '#000080', teal: '#008080', maroon: '#800000', olive: '#808000', lime: '#00ff00', aqua: '#00ffff',
  cyan: '#00ffff', fuchsia: '#ff00ff', magenta: '#ff00ff', gold: '#ffd700', brown: '#a52a2a', beige: '#f5f5dc',
  transparent: 'transparent',
};

/** CSS colour → { r, g, b, a } (0–255, a 0–1), or null for none / url() / unknown. */
export function parseColor(v) {
  if (!v) return null;
  let s = String(v).trim().toLowerCase();
  if (s === 'none' || s.startsWith('url(')) return null;
  if (NAMED[s]) s = NAMED[s];
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    const c = (x) => (x.endsWith('%') ? Math.round(parseFloat(x) * 2.55) : Math.round(parseFloat(x)));
    return { r: c(p[0]), g: c(p[1]), b: c(p[2]), a: p[3] !== undefined ? (p[3].endsWith('%') ? parseFloat(p[3]) / 100 : parseFloat(p[3])) : 1 };
  }
  return null;
}

// ---------- transforms ----------
/** 2D affine matrix [a, b, c, d, e, f] (SVG order). */
export const IDENTITY = [1, 0, 0, 1, 0, 0];
export function multiply(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
export function applyMatrix(m, x, y) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}
export function parseTransform(str) {
  let m = IDENTITY;
  if (!str) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi;
  let t;
  while ((t = re.exec(str))) {
    const a = t[2].split(/[\s,]+/).filter(Boolean).map(Number);
    let n = IDENTITY;
    switch (t[1].toLowerCase()) {
      case 'matrix': n = a.slice(0, 6); break;
      case 'translate': n = [1, 0, 0, 1, a[0] || 0, a[1] || 0]; break;
      case 'scale': n = [a[0], 0, 0, a[1] ?? a[0], 0, 0]; break;
      case 'rotate': {
        const r = ((a[0] || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
        n = [c, s, -s, c, 0, 0];
        if (a.length >= 3) n = multiply(multiply([1, 0, 0, 1, a[1], a[2]], n), [1, 0, 0, 1, -a[1], -a[2]]);
        break;
      }
      case 'skewx': n = [1, 0, Math.tan(((a[0] || 0) * Math.PI) / 180), 1, 0, 0]; break;
      case 'skewy': n = [1, Math.tan(((a[0] || 0) * Math.PI) / 180), 0, 1, 0, 0]; break;
    }
    m = multiply(m, n);
  }
  return m;
}
/** Current transformation matrix of an element (root → element, element's own transform included). */
export function ctmOf(el) {
  const chain = [];
  for (let e = el; e && e.nodeType === 1; e = e.parentNode) chain.unshift(e);
  return chain.reduce((m, e) => multiply(m, parseTransform(e.getAttribute('transform'))), IDENTITY);
}
