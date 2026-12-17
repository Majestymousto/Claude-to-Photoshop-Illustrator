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
