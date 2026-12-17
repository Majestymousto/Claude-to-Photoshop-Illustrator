// T1.3 — Checks a design SVG against the convention (EF-2).
// validateSvg(svgText, { fonts, lang }) → { ok, errors, warnings, scene }
// Errors stop the export; warnings go to the report.

import {
  elementChildren, tag, descendants, ownProp, inheritedProp, parsePx, getHref,
  firstFamily, normalizeWeight, describeNode, ROOT_META_TAGS, LAYER_TYPES, BLEND_MODES,
} from './svg-utils.mjs';
import { parseSvg, isLayer, flattenLayers } from './parse.mjs';
import { buildFallbackScene } from './fallback.mjs';
import { formatMessage, FORBIDDEN_HINTS } from './messages.mjs';

const FORBIDDEN_TAGS = new Set(['foreignobject', 'script', 'iframe', 'link', 'audio', 'video', 'animate', 'animatetransform', 'animatemotion', 'set', 'embed', 'object']);
const GENERIC_NAME = /^(layer|calque|group|groupe|g|untitled|sans titre|copy|copie)\s*\d*$/i;
const MAX_SIDE = 30000;

export function validateSvg(svgText, { fonts = [], lang = 'fr' } = {}) {
  const errors = [];
  const warnings = [];
  const add = (list, severity) => (code, params = {}, extra = {}) =>
    list.push({ code, severity, message: formatMessage(code, params, lang), ...extra });
  const err = add(errors, 'error');
  const warn = add(warnings, 'warning');

  const { scene, root, parseErrors } = parseSvg(svgText);
  if (parseErrors.length) {
    err('XML_INVALID', { detail: parseErrors[0] });
    if (!root) return { ok: false, errors, warnings, scene: null };
  }
  if (!root || tag(root) !== 'svg') {
    err('ROOT_NOT_SVG', { tag: root ? tag(root) : '?' });
    return { ok: false, errors, warnings, scene: null };
  }

  checkRoot(root, scene, err);
  checkSecurity(root, err, lang);

  const fallback = scene.mode === 'fallback';
  if (fallback) {
    buildFallbackScene(scene, root, { lang });
    warn('FALLBACK_MODE');
  } else {
    checkStructure(root, scene, err, warn);
  }

  // Layer content checks. In fallback mode they become warnings: the user did not
  // write this SVG for us, so we export what we can and explain the rest.
  const contentErr = fallback ? warn : err;
  const fontIndex = indexFonts(fonts);
  for (const layer of flattenLayers(scene.layers)) {
    checkLayerContent(layer, contentErr, warn, fontIndex);
  }

  return { ok: errors.length === 0, errors, warnings, scene };
}

// ---------- root ----------
function checkRoot(root, scene, err) {
  const wAttr = root.getAttribute('width');
  const hAttr = root.getAttribute('height');
  if (!wAttr || !hAttr) {
    err('ROOT_SIZE_MISSING');
    return;
  }
  if (!Number.isFinite(scene.width) || !Number.isFinite(scene.height) || scene.width <= 0 || scene.height <= 0) {
    err('ROOT_SIZE_UNIT', { width: wAttr, height: hAttr });
    return;
  }
  const { width, height } = scene;
  if (width > MAX_SIDE || height > MAX_SIDE) err('ROOT_TOO_LARGE', { width, height });
  if (!scene.viewBox) {
    err('ROOT_VIEWBOX_MISSING', { width, height });
  } else {
    const [x, y, w, h] = scene.viewBox;
    if (x !== 0 || y !== 0 || Math.abs(w - width) > 0.01 || Math.abs(h - height) > 0.01) {
      err('ROOT_VIEWBOX_MISMATCH', { viewBox: root.getAttribute('viewBox'), width, height });
    }
  }
}

// ---------- security (ENF-10), always errors ----------
function checkSecurity(root, err, lang) {
  for (const el of [root, ...descendants(root)]) {
    const t = tag(el);
    const where = describeNode(el);
    if (FORBIDDEN_TAGS.has(t)) {
      const hint = FORBIDDEN_HINTS[t]?.[lang] ?? FORBIDDEN_HINTS[t]?.fr ?? '';
      err('FORBIDDEN_ELEMENT', { tag: el.localName || t, where, hint });
      continue;
    }
    for (let i = 0; i < (el.attributes?.length ?? 0); i++) {
      const a = el.attributes[i];
      const name = a.name.toLowerCase();
      if (/^on/.test(name)) err('EVENT_ATTRIBUTE', { attr: a.name, tag: t });
      if (name === 'xmlns' || name.startsWith('xmlns:')) continue;
      const urls = String(a.value).match(/(https?:)?\/\/[^\s)'"]+/gi) || [];
      const isHref = name === 'href' || name === 'xlink:href';
      if (isHref && /^\s*(https?:|\/\/|file:|ftp:)/i.test(a.value)) {
        if (t !== 'use' && t !== 'image') err('EXTERNAL_URL', { url: a.value.slice(0, 80), where });
      } else if (urls.some((u) => /^https?:|^\/\//i.test(u)) && /url\(|@import/i.test(a.value)) {
        err('EXTERNAL_URL', { url: urls[0].slice(0, 80), where });
      }
    }
    if (t === 'use') {
      const href = getHref(el);
      if (href && !href.startsWith('#')) err('EXTERNAL_USE', { href: href.slice(0, 80) });
    }
    if (t === 'style') {
      const css = el.textContent || '';
      if (/@import|url\(\s*['"]?(https?:|\/\/)/i.test(css)) err('EXTERNAL_CSS', { where });
    }
  }
}

// ---------- structure of the layer tree ----------
function checkStructure(root, scene, err, warn) {
  // 1. Nothing drawable outside a layer, at any level.
  const walk = (parent, parentLayer) => {
    for (const el of elementChildren(parent)) {
      const t = tag(el);
      if (isLayer(el)) {
        if (parentLayer && (parentLayer.getAttribute('data-type') || '').toLowerCase() !== 'group') {
          err('LAYER_IN_LEAF', {
            name: el.getAttribute('data-layer'),
            parent: parentLayer.getAttribute('data-layer'),
            parentType: parentLayer.getAttribute('data-type') || '?',
          });
        }
        walk(el, el);
        continue;
      }
      const isRootLevel = parent === root;
      const inGroup = parentLayer && (parentLayer.getAttribute('data-type') || '').toLowerCase() === 'group';
      if (isRootLevel && (ROOT_META_TAGS.has(t) || t === 'style')) continue;
      if (inGroup && (t === 'title' || t === 'desc' || t === 'defs')) continue;
      if (FORBIDDEN_TAGS.has(t)) continue; // already reported as forbidden
      if (isRootLevel || inGroup) {
        err('OUTSIDE_LAYER', { tag: el.localName || t, where: describeNode(el) });
        continue;
      }
      // Inside a leaf layer: look deeper for misplaced nested layers.
      walk(el, parentLayer);
    }
  };
  walk(root, null);

  // 2. Background first, and only first.
  const top = scene.layers;
  if (top.length && top[0].type !== 'background') err('FIRST_NOT_BACKGROUND', { name: top[0].name });
  flattenLayers(top).forEach((l, i) => {
    if (l.type === 'background' && !(top[0] === l)) err('BACKGROUND_NOT_FIRST', { name: l.name });
  });

  // 3. Names and types.
  const checkLevel = (layers) => {
    const seen = new Map();
    for (const l of layers) {
      if (!l.name) err('LAYER_NAME_EMPTY', { where: describeNode(l.node) });
      else {
        if ([...l.name].length > 64) err('LAYER_NAME_TOO_LONG', { name: l.name.slice(0, 40) + '…', length: [...l.name].length });
        if (GENERIC_NAME.test(l.name)) warn('LAYER_NAME_GENERIC', { name: l.name }, { layer: l.path });
        const key = l.name.toLocaleLowerCase();
        if (seen.has(key)) err('LAYER_NAME_DUPLICATE', { name: l.name });
        seen.set(key, true);
      }
      if (!l.type) err('LAYER_TYPE_MISSING', { name: l.name });
      else if (!LAYER_TYPES.has(l.type)) err('LAYER_TYPE_UNKNOWN', { name: l.name, type: l.type });
      if (l.blendMode && !BLEND_MODES.has(l.blendMode)) warn('BLEND_MODE_UNKNOWN', { name: l.name, mode: l.blendMode });
      if (l.type === 'group') {
        if (!l.children.length) warn('GROUP_EMPTY', { name: l.name });
        checkLevel(l.children);
      }
    }
  };
  checkLevel(top);
}

// ---------- content of each layer ----------
function checkLayerContent(layer, err, warn, fontIndex) {
  const el = layer.node;
  const self = [el, ...descendants(el)];
  // Only the layer's own content, not nested layers (reported elsewhere).
  const own = self.filter((e) => !isInsideNestedLayer(e, el));
  const tags = own.map(tag);
  const name = layer.name;

  if (layer.type === 'text') {
    const texts = own.filter((e) => tag(e) === 'text');
    if (texts.length === 0) {
      if (tags.some((t) => ['path', 'polygon', 'g', 'use'].includes(t) && t !== 'g')) err('TEXT_AS_PATHS', { name });
      else err('TEXT_COUNT', { name, count: 0 });
      return;
    }
    if (texts.length > 1) err('TEXT_COUNT', { name, count: texts.length });
    const allowed = new Set(['g', 'text', 'tspan', 'title', 'desc', 'defs', 'lineargradient', 'radialgradient', 'stop', 'filter', 'clippath']);
    const inDefs = (e) => { for (let p = e.parentNode; p && p !== el.parentNode; p = p.parentNode) if (tag(p) === 'defs') return true; return false; };
    const extra = own.find((e) => !allowed.has(tag(e)) && !inDefs(e) && !tag(e).startsWith('fe'));
    if (extra) err('TEXT_LAYER_EXTRA', { name, tag: extra.localName });
    const t = layer.text;
    if (!t || !t.content) err('TEXT_EMPTY', { name });
    if (t && (!Number.isFinite(t.x) || !Number.isFinite(t.y))) err('TEXT_POSITION_MISSING', { name });
    const textEl = texts[0];
    if (textEl && (inheritedProp(textEl, 'writing-mode') || '').match(/tb|vertical/i)) err('TEXT_VERTICAL', { name });
    if (own.some((e) => tag(e) === 'textpath')) err('TEXT_ON_PATH', { name });
    if (own.some((e) => (tag(e) === 'text' || tag(e) === 'tspan') && e.getAttribute('rotate'))) err('TEXT_ROTATE', { name });
    if (t?.styledRuns) warn('TEXT_STYLED_RUNS', { name }, { layer: layer.path });
    const sizeRaw = textEl && inheritedProp(textEl, 'font-size');
    if (sizeRaw !== undefined && !Number.isFinite(parsePx(sizeRaw))) err('FONT_SIZE_UNIT', { name, size: sizeRaw });
    checkFont(layer, err, warn, fontIndex);
    return;
  }

  if (layer.type === 'image') {
    const imgs = own.filter((e) => tag(e) === 'image');
    if (!imgs.length) { err('IMAGE_MISSING', { name }); return; }
    for (const img of imgs) {
      const href = getHref(img);
      if (!/^data:/i.test(href)) { err('IMAGE_NOT_EMBEDDED', { name, href: (href || '(vide)').slice(0, 60) }); continue; }
      const mime = (/^data:([^;,]+)/i.exec(href) || [])[1]?.toLowerCase();
      if (mime && !['image/png', 'image/jpeg', 'image/jpg'].includes(mime)) warn('IMAGE_FORMAT', { name, mime }, { layer: layer.path });
      if (!Number.isFinite(parsePx(img.getAttribute('width'))) || !Number.isFinite(parsePx(img.getAttribute('height')))) {
        err('IMAGE_SIZE_MISSING', { name });
      }
    }
    if (own.some((e) => tag(e) === 'text')) err('SHAPE_HAS_TEXT', { name });
    return;
  }

  if (layer.type === 'shape' || layer.type === 'background') {
    if (own.some((e) => tag(e) === 'text')) err('SHAPE_HAS_TEXT', { name });
    for (const img of own.filter((e) => tag(e) === 'image')) {
      const href = getHref(img);
      if (!/^data:/i.test(href)) err('IMAGE_NOT_EMBEDDED', { name, href: (href || '(vide)').slice(0, 60) });
    }
    const drawn = own.filter((e) => ['rect', 'circle', 'ellipse', 'polygon', 'polyline', 'path', 'line', 'use', 'image'].includes(tag(e)));
    if (!drawn.length) warn('LAYER_EMPTY', { name }, { layer: layer.path });
    if (layer.type === 'background' && !own.some((e) => tag(e) === 'rect')) warn('BACKGROUND_CONTENT', { name }, { layer: layer.path });
  }
}

function isInsideNestedLayer(e, layerEl) {
  for (let p = e; p && p !== layerEl; p = p.parentNode) {
    if (p !== e && isLayer(p)) return true;
    if (p === e && isLayer(e) && e !== layerEl) return true;
  }
  return false;
}

// ---------- fonts ----------
function indexFonts(fonts) {
  const byFamily = new Map();
  for (const f of fonts) {
    const k = f.family.toLowerCase();
    if (!byFamily.has(k)) byFamily.set(k, { family: f.family, faces: [] });
    byFamily.get(k).faces.push(f);
  }
  return byFamily;
}

export function listFamilies(fontIndex) {
  return [...fontIndex.values()].map((f) => f.family).join(', ') || '(aucune)';
}

/** Picks the embedded face for family/weight/style; returns { face, exact }. */
export function matchFont(fontIndex, family, weight = 400, style = 'normal') {
  const fam = fontIndex.get(String(family || '').toLowerCase());
  if (!fam) return null;
  const sameStyle = fam.faces.filter((f) => (f.style || 'normal') === (style === 'oblique' ? 'italic' : style));
  const pool = sameStyle.length ? sameStyle : fam.faces;
  const face = pool.reduce((best, f) => (Math.abs(f.weight - weight) < Math.abs(best.weight - weight) ? f : best));
  return { face, exact: face.weight === weight && (face.style || 'normal') === style };
}

function checkFont(layer, err, warn, fontIndex) {
  const t = layer.text;
  if (!t) return;
  const fonts = listFamilies(fontIndex);
  if (!t.fontFamily) { err('FONT_MISSING', { name: layer.name, fonts }); return; }
  if (fontIndex.size === 0) return; // no font list given: skip
  const m = matchFont(fontIndex, t.fontFamily, t.fontWeight, t.fontStyle);
  if (!m) { err('FONT_UNKNOWN', { name: layer.name, font: t.fontFamily, fonts }); return; }
  if (!m.exact) warn('FONT_WEIGHT_MISSING', { name: layer.name, font: t.fontFamily, weight: t.fontWeight, nearest: m.face.weight }, { layer: layer.path });
  layer.text.font = { postscript: m.face.postscript, file: m.face.file, weight: m.face.weight, style: m.face.style || 'normal' };
}
