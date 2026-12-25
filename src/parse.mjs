// T1.2 — Reads a design SVG into a "scene": a JSON tree of layers.
// The scene is what every later step (render, text, PSD, report) works from.
//
// parseSvg(svgText) → { scene, doc, root, parseErrors }
// scene = { width, height, viewBox, mode: 'convention' | 'fallback', layers: Layer[] }
// Layer = { name, type, path, hidden, locked, opacity, blendMode, effects, children?, text?, image? }
// Each layer also carries a non-enumerable `node` (the xmldom element) for rendering.

import {
  parseXml, elementChildren, tag, descendants, ownProp, inheritedProp, parsePx,
  getHref, firstFamily, normalizeWeight, ROOT_META_TAGS,
} from './svg-utils.mjs';

export function parseSvg(svgText) {
  const { doc, root, parseErrors } = parseXml(svgText);
  if (!root || tag(root) !== 'svg') {
    return { scene: null, doc, root, parseErrors: parseErrors.length ? parseErrors : ['no <svg> root element'] };
  }
  const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const scene = {
    width: parsePx(root.getAttribute('width')),
    height: parsePx(root.getAttribute('height')),
    viewBox: vb.length === 4 && vb.every(Number.isFinite) ? vb : null,
    mode: hasAnyLayer(root) ? 'convention' : 'fallback',
    // data-dpi: real size of the design (2480 px at data-dpi="300" = 21 cm). Used by the PDF page size and the PSD resolution.
    dpi: Number(root.getAttribute('data-dpi')) > 0 ? Number(root.getAttribute('data-dpi')) : null,
    layers: [],
  };
  Object.defineProperty(scene, 'root', { value: root, enumerable: false });
  if (scene.mode === 'convention') {
    scene.layers = readLayers(root, []);
  }
  return { scene, doc, root, parseErrors };
}

export function hasAnyLayer(root) {
  return descendants(root).some((e) => tag(e) === 'g' && e.hasAttribute('data-layer'));
}

export function isLayer(el) {
  return tag(el) === 'g' && el.hasAttribute('data-layer');
}

/** Reads the layers that are direct children of `parent` (non-layer children are ignored here; validate reports them). */
function readLayers(parent, parentPath) {
  const layers = [];
  for (const el of elementChildren(parent)) {
    if (!isLayer(el)) continue;
    layers.push(readLayer(el, parentPath));
  }
  return layers;
}

export function readLayer(el, parentPath) {
  const name = el.getAttribute('data-layer').trim();
  const type = (el.getAttribute('data-type') || '').trim().toLowerCase();
  const path = [...parentPath, name];
  const layer = {
    name,
    type,
    path,
    hidden: el.getAttribute('data-hidden') === 'true' || ownProp(el, 'display') === 'none' || ownProp(el, 'visibility') === 'hidden',
    locked: el.getAttribute('data-locked') === 'true',
    opacity: readOpacity(el),
    blendMode: (ownProp(el, 'mix-blend-mode') || 'normal').toLowerCase(),
    effects: findEffects(el),
  };
  Object.defineProperty(layer, 'node', { value: el, enumerable: false });
  if (type === 'group') layer.children = readLayers(el, path);
  if (type === 'text') layer.text = readText(el);
  if (type === 'image') layer.image = readImage(el);
  if (type === 'shape' || type === 'background') {
    layer.shape = readShapeSummary(el);
    // Baked effects mean the shape must stay an image layer (transforms are fine: vectors follow them).
    if (layer.effects.some((e) => e !== 'transform')) layer.shape.vectorCandidate = false;
  }
  return layer;
}

export function readOpacity(el) {
  const v = ownProp(el, 'opacity');
  if (v === undefined) return 1;
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return 1;
  return String(v).trim().endsWith('%') ? Math.min(1, Math.max(0, n / 100)) : Math.min(1, Math.max(0, n));
}

/** Effects that will be baked into pixels: listed in the report. */
export function findEffects(el) {
  const found = new Set();
  for (const e of [el, ...descendants(el)]) {
    if (ownProp(e, 'filter') && ownProp(e, 'filter') !== 'none') found.add('filter');
    if (ownProp(e, 'clip-path') && ownProp(e, 'clip-path') !== 'none') found.add('clip-path');
    if (ownProp(e, 'mask') && ownProp(e, 'mask') !== 'none') found.add('mask');
    for (const p of ['fill', 'stroke']) {
      const v = ownProp(e, p);
      if (v && /^url\(/i.test(v)) found.add('gradient-or-pattern');
    }
    const t = ownProp(e, 'transform') || e.getAttribute('transform');
    if (t && /rotate|skew|matrix/i.test(t)) found.add('transform');
  }
  return [...found];
}

/** Text: content split in lines, position and style of the first run. */
export function readText(layerEl) {
  const textEl = [layerEl, ...descendants(layerEl)].find((e) => tag(e) === 'text');
  if (!textEl) return null;
  const get = (p) => inheritedProp(textEl, p);
  const x0 = parsePx(textEl.getAttribute('x'));
  const y0 = parsePx(textEl.getAttribute('y'));
  const lines = [];
  const tspans = elementChildren(textEl).filter((e) => tag(e) === 'tspan');
  if (tspans.length === 0) {
    lines.push({ text: collapse(textEl.textContent), x: x0, y: y0 });
  } else {
    let y = y0;
    // Text directly inside <text> before the first tspan counts as a first line.
    const lead = [];
    for (let n = textEl.firstChild; n && !(n.nodeType === 1 && tag(n) === 'tspan'); n = n.nextSibling) {
      if (n.nodeType === 3) lead.push(n.nodeValue);
    }
    if (collapse(lead.join(''))) lines.push({ text: collapse(lead.join('')), x: x0, y: y0 });
    for (const ts of tspans) {
      const ty = parsePx(ts.getAttribute('y'));
      const dy = parsePx(ts.getAttribute('dy'));
      if (Number.isFinite(ty)) y = ty; else if (Number.isFinite(dy)) y = (Number.isFinite(y) ? y : 0) + dy;
      const tx = parsePx(ts.getAttribute('x'));
      lines.push({ text: collapse(ts.textContent), x: Number.isFinite(tx) ? tx : x0, y });
    }
  }
  const gaps = lines.slice(1).map((l, i) => l.y - lines[i].y).filter(Number.isFinite);
  const size = parsePx(get('font-size'));
  return {
    content: lines.map((l) => l.text).join('\n'),
    lines,
    x: lines[0]?.x ?? x0,
    y: lines[0]?.y ?? y0,
    fontFamily: firstFamily(get('font-family')),
    fontWeight: normalizeWeight(get('font-weight')),
    fontStyle: (get('font-style') || 'normal').toLowerCase(),
    fontSize: Number.isFinite(size) ? size : 16,
    fill: get('fill') || '#000000',
    anchor: (get('text-anchor') || 'start').toLowerCase(),
    letterSpacing: Number.isFinite(parsePx(get('letter-spacing'))) ? parsePx(get('letter-spacing')) : 0,
    kerning: readKerning(get('font-kerning')),
    lineHeight: gaps.length ? gaps[0] : null,
    styledRuns: elementChildren(textEl).some((ts) => tag(ts) === 'tspan' && ['fill', 'font-weight', 'font-size', 'font-family', 'font-style'].some((p) => ownProp(ts, p) !== undefined)),
  };
}

/** font-kerning: auto (default) | normal | none. Anything else counts as auto. */
function readKerning(v) {
  const k = String(v || 'auto').trim().toLowerCase();
  return k === 'none' || k === 'normal' ? k : 'auto';
}

/** Collapses whitespace like SVG does by default (xml:space="default"). */
function collapse(s) {
  return String(s || '').replace(/[\n\r\t]+/g, ' ').replace(/ {2,}/g, ' ').trim();
}

export function readImage(layerEl) {
  const img = [layerEl, ...descendants(layerEl)].find((e) => tag(e) === 'image');
  if (!img) return null;
  const href = getHref(img);
  const m = /^data:([^;,]+)/i.exec(href);
  return {
    x: parsePx(img.getAttribute('x')) || 0,
    y: parsePx(img.getAttribute('y')) || 0,
    width: parsePx(img.getAttribute('width')),
    height: parsePx(img.getAttribute('height')),
    mime: m ? m[1].toLowerCase() : null,
    embedded: /^data:/i.test(href),
  };
}

/** What a shape layer holds; used later to decide "editable shape layer" vs "image layer". */
export function readShapeSummary(layerEl) {
  const shapes = [layerEl, ...descendants(layerEl)].filter((e) => ['rect', 'circle', 'ellipse', 'polygon', 'polyline', 'path', 'line'].includes(tag(e)));
  const fills = [...new Set(shapes.map((s) => inheritedProp(s, 'fill', layerEl) || '#000000'))];
  const strokes = shapes.some((s) => { const v = inheritedProp(s, 'stroke', layerEl); return v && v !== 'none'; });
  return {
    elements: shapes.map((s) => tag(s)),
    fills,
    hasStroke: strokes,
    // A flat, single-colour, stroke-free shape can become a Photoshop shape layer (T0.4).
    vectorCandidate: shapes.length > 0 && fills.length === 1 && !/^url\(/i.test(fills[0]) && fills[0] !== 'none' && !strokes
      && shapes.every((s) => ['rect', 'circle', 'ellipse', 'polygon', 'path'].includes(tag(s)))
      && !shapes.some((s) => { const o = inheritedProp(s, 'fill-opacity', layerEl) ?? (s !== layerEl ? ownProp(s, 'opacity') : undefined); return o !== undefined && parseFloat(o) < 1; })
      && !descendants(layerEl).some((e) => ['image', 'use', 'text'].includes(tag(e))),
  };
}

/** Flattens the layer tree (depth first, bottom to top) — handy for reports and tests. */
export function flattenLayers(layers, out = []) {
  for (const l of layers) {
    out.push(l);
    if (l.children) flattenLayers(l.children, out);
  }
  return out;
}

/** JSON view of the scene without the xmldom nodes. */
export function sceneToJSON(scene) {
  return JSON.parse(JSON.stringify(scene));
}
