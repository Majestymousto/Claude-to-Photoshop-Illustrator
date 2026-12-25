// Scene → PDF (PDFKit), for print or sharing, without going through Photopea.
//  - text: real, selectable text with the fonts embedded as subsets (only the letters used);
//    --pdf-outlines turns the letters into paths instead (for a printer that asks for it)
//  - shapes, gradients and clip paths: vector; shadows, blurs, masks and anything else: image at 300 dpi or more
//  - images: the original file (PNG or JPEG) at its own resolution, transparency kept
//  - page: the real size (data-dpi on the root <svg>, else --dpi), optional bleed (--bleed 3mm)
import PDFDocument from 'pdfkit';
import { renderLayer } from './render.mjs';
import { elementToSubpaths, pathFromCommands } from './vector.mjs';
import { encodePng } from './png.mjs';
import {
  tag, descendants, elementChildren, inheritedProp, ownProp, parseColor, parsePx, parseTransform, ctmOf, getHref, multiply, applyMatrix,
} from './svg-utils.mjs';

const BLEND = {
  multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten', 'color-dodge': 'ColorDodge',
  'color-burn': 'ColorBurn', 'hard-light': 'HardLight', 'soft-light': 'SoftLight', difference: 'Difference', exclusion: 'Exclusion',
  hue: 'Hue', saturation: 'Saturation', color: 'Color', luminosity: 'Luminosity',
};
const SHAPES = new Set(['rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'path']);
const MM = 72 / 25.4;

/**
 * @param scene validated scene (fonts resolved)
 * @param svgText the design
 * @param opts { fontsList, fontBuffers, dpi, outlines, bleedMm, name, rasterDpi }
 * @returns Promise<{ buffer, stats, page: { widthMm, heightMm, bleedMm, dpi }, warnings, fonts }>
 */
export async function buildPdf(scene, svgText, { fontsList, fontBuffers, dpi = 72, outlines = false, bleedMm = 0, name = 'design', rasterDpi = 300 } = {}) {
  const W = scene.width, H = scene.height;
  // design px → PDF points. Whole pixels cannot hit 85 mm exactly at 300 dpi (1003.9 px):
  // a page within 0.1 mm of a half-millimetre is snapped to it (A4 stays 210 × 297 mm, not 209.97).
  // Only for a print design (data-dpi): a screen design (1280 × 720) keeps its exact size in points.
  const snap = (px) => { const mm = (px / dpi) * 25.4, t = Math.round(mm * 2) / 2; return scene.dpi && Math.abs(t - mm) <= 0.1 ? t : mm; };
  const wMm = snap(W), hMm = snap(H);
  const kx = (wMm * MM) / W, ky = (hMm * MM) / H, k = (kx + ky) / 2;
  const b = bleedMm * MM; // bleed in points
  const rasterScale = Math.max(1, rasterDpi / dpi);
  const stats = [], warnings = [];
  const usedFonts = new Map(); // postscript → { embedding, outlines }

  // Fonts: refuse to embed a font whose licence forbids it (the user can ask for outlines).
  const fontOf = (ps) => {
    const i = fontsList.findIndex((f) => f.postscript === ps);
    return i < 0 ? null : { face: fontsList[i], bytes: fontBuffers[i] };
  };
  if (!outlines) {
    const blocked = new Set();
    for (const l of flatten(scene.layers)) {
      if (l.hidden || l.type !== 'text' || !l.text?.font) continue;
      const f = fontOf(l.text.font.postscript);
      if (f && ['restricted', 'bitmap-only'].includes(f.face.embedding)) blocked.add(l.text.font.postscript);
    }
    if (blocked.size) return { buffer: null, blockedFonts: [...blocked], stats, warnings };
  }

  const doc = new PDFDocument({
    size: [wMm * MM + 2 * b, hMm * MM + 2 * b], margin: 0, autoFirstPage: true, pdfVersion: '1.7', compress: true, font: null,
    info: { Title: name, Creator: 'design-to-psd', Producer: 'design-to-psd (PDFKit)' },
    displayTitle: true,
  });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((res) => doc.on('end', res));

  if (b > 0) {
    const pb = wMm * MM + 2 * b, ph = hMm * MM + 2 * b;
    doc.page.dictionary.data.TrimBox = [b, b, pb - b, ph - b];
    doc.page.dictionary.data.BleedBox = [0, 0, pb, ph];
  }
  doc.translate(b, b).scale(kx, ky);

  let gsCount = 0;
  const setGs = (opacity, blend) => {
    if (opacity >= 1 && !blend) return;
    const ref = doc.ref({ Type: 'ExtGState', ca: opacity, CA: opacity, ...(blend ? { BM: blend } : {}) });
    ref.end();
    const id = `GsD${++gsCount}`;
    doc.page.ext_gstates[id] = ref;
    doc.addContent(`/${id} gs`);
  };

  const registered = new Set();
  const useFont = (ps) => {
    const f = fontOf(ps);
    if (!f) return null;
    if (!registered.has(ps)) { doc.registerFont(ps, Buffer.from(f.bytes)); registered.add(ps); }
    doc.font(ps);
    return doc._font;
  };

  const raster = (layer) => {
    const px = renderLayer(svgText, layer, rasterScale);
    if (!px) return false;
    const { width, height, data } = px.imageData;
    const png = Buffer.from(encodePng(width, height, data));
    doc.image(png, px.left / rasterScale, px.top / rasterScale, { width: width / rasterScale, height: height / rasterScale });
    return true;
  };

  const drawLayer = (layer, parentOpacity, parentBlend) => {
    if (layer.hidden) { stats.push({ path: layer.path, kind: 'hidden' }); return; }
    const opacity = parentOpacity * (layer.opacity ?? 1);
    const blend = BLEND[layer.blendMode] || parentBlend || null;
    if (layer.type === 'group') {
      stats.push({ path: layer.path, kind: 'group' });
      for (const c of layer.children) drawLayer(c, opacity, blend);
      return;
    }
    doc.save();
    setGs(opacity, blend);
    const el = layer.node;
    const effects = (layer.effects || []).filter((e) => e !== 'transform');
    if (layer.type === 'text' && layer.text && layer.text.font) {
      // Shadows and other filters: drawn as an image under the real text.
      const baked = effects.includes('filter') || effects.includes('mask');
      if (baked) raster(layer);
      drawText(layer);
      stats.push({ path: layer.path, kind: 'text', font: layer.text.font.postscript, outlines, baked });
      usedFonts.set(layer.text.font.postscript, { family: layer.text.font.postscript });
    } else if (layer.type === 'image' && drawImageLayer(el)) {
      stats.push({ path: layer.path, kind: 'image-original' });
    } else if ((layer.type === 'shape' || layer.type === 'background') && vectorizable(el)) {
      drawShapes(el, layer.type === 'background' && b > 0);
      stats.push({ path: layer.path, kind: 'vector', gradient: effects.includes('gradient-or-pattern'), clip: effects.includes('clip-path') });
    } else {
      raster(layer);
      stats.push({ path: layer.path, kind: 'raster', reason: rasterReason(layer, el) });
    }
    doc.restore();
  };

  // ---------- text ----------
  const drawText = (layer) => {
    const t = layer.text;
    const textEl = [layer.node, ...descendants(layer.node)].find((e) => tag(e) === 'text');
    const font = useFont(t.font.postscript);
    if (!font) return;
    const fill = parseColor(t.fill) || { r: 0, g: 0, b: 0, a: 1 };
    const fo = Number(inheritedProp(textEl, 'fill-opacity') ?? 1) * fill.a;
    const features = t.kerning === 'none' ? { kern: false } : undefined;
    const ls = t.letterSpacing || 0;
    doc.save();
    const m = textEl ? ctmOf(textEl) : [1, 0, 0, 1, 0, 0];
    doc.transform(...m);
    const fauxItalic = t.fontStyle !== 'normal' && t.font.style === 'normal';
    for (const line of t.lines) {
      if (!line.text) continue;
      const width = textWidth(font, line.text, t.fontSize, ls, features);
      const x0 = (line.x ?? t.x ?? 0) - (t.anchor === 'middle' ? width / 2 : t.anchor === 'end' ? width : 0);
      const y0 = line.y ?? t.y ?? 0;
      doc.save();
      if (fauxItalic) doc.transform(1, 0, -0.2, 1, 0.2 * y0, 0);
      if (outlines) {
        drawOutlines(font.font, line.text, x0, y0, t.fontSize, ls, features, fill, fo);
      } else {
        doc.fillColor([fill.r, fill.g, fill.b], fo).fontSize(t.fontSize);
        doc.text(line.text, x0, y0, { lineBreak: false, baseline: 'alphabetic', characterSpacing: ls, features });
      }
      doc.restore();
    }
    doc.restore();
  };

  const drawOutlines = (fk, text, x0, y0, size, ls, features, fill, fo) => {
    const run = fk.layout(text, features);
    const s = size / fk.unitsPerEm;
    let pen = 0;
    run.glyphs.forEach((g, i) => {
      const pos = run.positions[i];
      const d = g.path.toSVG();
      if (d) {
        doc.save();
        doc.translate(x0 + pen + pos.xOffset * s, y0 - pos.yOffset * s).scale(s, -s);
        doc.path(d).fillColor([fill.r, fill.g, fill.b], fo).fill('non-zero');
        doc.restore();
      }
      pen += pos.xAdvance * s + ls;
    });
  };

  // ---------- images ----------
  const drawImageLayer = (layerEl) => {
    const all = [layerEl, ...descendants(layerEl)];
    if (all.some((e) => (ownProp(e, 'filter') && ownProp(e, 'filter') !== 'none') || (ownProp(e, 'mask') && ownProp(e, 'mask') !== 'none'))) return false;
    const imgs = all.filter((e) => tag(e) === 'image');
    if (imgs.length !== 1 || all.some((e) => SHAPES.has(tag(e)) && !insideDefs(e, layerEl)) || all.some((e) => tag(e) === 'text')) return false;
    const img = imgs[0];
    const m = /^data:image\/(png|jpe?g);base64,(.*)$/is.exec(getHref(img).trim());
    if (!m) return false;
    const bytes = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
    const x = parsePx(img.getAttribute('x')) || 0, y = parsePx(img.getAttribute('y')) || 0;
    const w = parsePx(img.getAttribute('width')), h = parsePx(img.getAttribute('height'));
    if (!(w > 0 && h > 0)) return false;
    doc.save();
    if (!applyClips(img, layerEl)) { doc.restore(); return false; }
    doc.transform(...ctmOf(img));
    const par = (img.getAttribute('preserveAspectRatio') || 'xMidYMid meet').trim().split(/\s+/);
    const align = par[0], slice = par[1] === 'slice';
    if (align === 'none') {
      doc.image(bytes, x, y, { width: w, height: h });
    } else {
      const a = /x(Min|Mid|Max)Y(Min|Mid|Max)/.exec(align) || [null, 'Mid', 'Mid'];
      const opts = slice ? { cover: [w, h] } : { fit: [w, h] };
      opts.align = { Min: 'left', Mid: 'center', Max: 'right' }[a[1]];
      opts.valign = { Min: 'top', Mid: 'center', Max: 'bottom' }[a[2]];
      if (slice) { doc.rect(x, y, w, h).clip(); }
      doc.image(bytes, x, y, opts);
    }
    doc.restore();
    return true;
  };

  // ---------- shapes ----------
  const drawShapes = (layerEl, extendBackground) => {
    const shapes = [layerEl, ...descendants(layerEl)].filter((e) => SHAPES.has(tag(e)) && !insideDefs(e, layerEl));
    for (const el of shapes) {
      doc.save();
      if (!applyClips(el, layerEl)) { doc.restore(); continue; }
      const own = elementOpacity(el, layerEl);
      const m = ctmOf(el);
      doc.transform(...m);
      let subs = subpathsOf(el);
      if (extendBackground && el === shapes[0] && coversCanvas(subs, m, W, H)) {
        // Bleed: a flat background that covers the page is extended beyond the trim.
        const inv = invert(m), pad = b / Math.min(kx, ky);
        const p0 = applyMatrix(inv, -pad, -pad), p1 = applyMatrix(inv, W + pad, H + pad);
        subs = [rectSub(Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.abs(p1[0] - p0[0]), Math.abs(p1[1] - p0[1]))];
        bleedExtended = true;
      }
      if (!subs.length) { doc.restore(); continue; }
      const fill = inheritedProp(el, 'fill', null) ?? '#000000';
      const stroke = inheritedProp(el, 'stroke', null);
      const rule = (inheritedProp(el, 'fill-rule', null) || 'nonzero') === 'evenodd' ? 'even-odd' : 'non-zero';
      if (fill !== 'none') {
        const fo = num(inheritedProp(el, 'fill-opacity', null), 1) * own;
        const paint = paintOf(fill, el, subs, fo);
        if (paint) { tracePath(subs); doc.fill(paint.color, rule); }
      }
      if (stroke && stroke !== 'none') {
        const so = num(inheritedProp(el, 'stroke-opacity', null), 1) * own;
        const paint = paintOf(stroke, el, subs, so, true);
        const sw = parsePx(inheritedProp(el, 'stroke-width', null) ?? '1');
        if (paint && sw > 0) {
          doc.lineWidth(sw);
          doc.lineCap({ butt: 'butt', round: 'round', square: 'square' }[inheritedProp(el, 'stroke-linecap', null)] || 'butt');
          doc.lineJoin({ miter: 'miter', round: 'round', bevel: 'bevel' }[inheritedProp(el, 'stroke-linejoin', null)] || 'miter');
          doc.miterLimit(num(inheritedProp(el, 'stroke-miterlimit', null), 4));
          const dash = (inheritedProp(el, 'stroke-dasharray', null) || 'none').trim();
          if (dash !== 'none') {
            const arr = dash.split(/[\s,]+/).map(Number).filter((v) => v >= 0);
            if (arr.length && arr.some((v) => v > 0)) doc.dash(arr.length % 2 ? [...arr, ...arr] : arr, { phase: num(inheritedProp(el, 'stroke-dashoffset', null), 0) });
          }
          tracePath(subs);
          doc.stroke(paint.color);
        }
      }
      doc.restore();
    }
  };
  let bleedExtended = false;

  const tracePath = (subs) => {
    for (const s of subs) {
      doc.moveTo(s.start[0], s.start[1]);
      for (const g of s.segs) doc.bezierCurveTo(g[0], g[1], g[2], g[3], g[4], g[5]);
      if (s.closed) doc.closePath();
    }
  };

  /** Solid colour → [r,g,b] with opacity; gradient → PDFKit gradient. Returns { color } or null. */
  const paintOf = (value, el, subs, opacity, isStroke = false) => {
    const url = /^url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/i.exec(String(value).trim());
    if (url) {
      const g = buildGradient(url[1], el, subs, opacity);
      return g ? { color: g } : null;
    }
    const c = parseColor(value);
    if (!c || c.a === 0 && !isStroke && false) return null;
    if (!c) return null;
    doc[isStroke ? 'strokeColor' : 'fillColor']([c.r, c.g, c.b], c.a * opacity);
    return { color: [c.r, c.g, c.b] };
  };

  const root = scene.root || rootOf(scene);
  const byId = new Map();
  if (root) for (const e of descendants(root)) { const id = e.getAttribute && e.getAttribute('id'); if (id) byId.set(id, e); }

  const buildGradient = (id, el, subs, opacity) => {
    const chain = [];
    for (let g = byId.get(id), n = 0; g && n < 10; n++) { chain.push(g); const h = getHref(g); g = h && h.startsWith('#') ? byId.get(h.slice(1)) : null; }
    if (!chain.length) return null;
    const g0 = chain[0], kind = tag(g0);
    if (kind !== 'lineargradient' && kind !== 'radialgradient') return null;
    const attr = (a, d) => { for (const g of chain) { const v = g.getAttribute(a); if (v !== null && v !== '') return v; } return d; };
    const stopsEl = chain.map((g) => elementChildren(g).filter((s) => tag(s) === 'stop')).find((s) => s.length) || [];
    if (!stopsEl.length) return null;
    const bbox = boundsOf(subs);
    const units = attr('gradientUnits', 'objectBoundingBox');
    const frac = (v, d, ref = 1) => { if (v == null) return d; const s = String(v).trim(); return s.endsWith('%') ? (parseFloat(s) / 100) * ref : parseFloat(s); };
    let grad;
    if (kind === 'lineargradient') {
      const ub = units === 'userSpaceOnUse';
      const x1 = frac(attr('x1'), 0, ub ? W : 1), y1 = frac(attr('y1'), 0, ub ? H : 1), x2 = frac(attr('x2'), ub ? W : 1, ub ? W : 1), y2 = frac(attr('y2'), 0, ub ? H : 1);
      grad = doc.linearGradient(x1, y1, x2, y2);
    } else {
      const ub = units === 'userSpaceOnUse', ref = ub ? Math.hypot(W, H) / Math.SQRT2 : 1;
      const cx = frac(attr('cx'), ub ? W / 2 : 0.5, ub ? W : 1), cy = frac(attr('cy'), ub ? H / 2 : 0.5, ub ? H : 1), r = frac(attr('r'), ub ? ref / 2 : 0.5, ref);
      const fx = frac(attr('fx'), cx, ub ? W : 1), fy = frac(attr('fy'), cy, ub ? H : 1);
      grad = doc.radialGradient(fx, fy, 0, cx, cy, r);
    }
    let gm = parseTransform(attr('gradientTransform', ''));
    if (units !== 'userSpaceOnUse') gm = multiply([bbox.w, 0, 0, bbox.h, bbox.x, bbox.y], gm);
    grad.setTransform(...gm);
    let last = 0;
    for (const s of stopsEl) {
      let off = frac(s.getAttribute('offset'), 0);
      off = Math.min(1, Math.max(last, off)); last = off;
      const c = parseColor(ownProp(s, 'stop-color') || '#000000') || { r: 0, g: 0, b: 0, a: 1 };
      const so = num(ownProp(s, 'stop-opacity'), 1) * c.a * opacity;
      grad.stop(off, [c.r, c.g, c.b], so);
    }
    return grad;
  };

  /** Applies the clip paths of the element and of its ancestors inside the layer. Returns false if one cannot be drawn as vector. */
  const applyClips = (el, layerEl) => {
    const chain = [];
    for (let e = el; e; e = e.parentNode) { chain.unshift(e); if (e === layerEl) break; }
    for (const e of chain) {
      const cp = ownProp(e, 'clip-path');
      if (!cp || cp === 'none') continue;
      const id = /url\(\s*['"]?#([^'")\s]+)/i.exec(cp)?.[1];
      const clip = id && byId.get(id);
      if (!clip || tag(clip) !== 'clippath') return false;
      const subs = [];
      const m = ctmOf(e);
      const objBox = clip.getAttribute('clipPathUnits') === 'objectBoundingBox';
      for (const c of descendants(clip)) {
        if (!SHAPES.has(tag(c))) { if (['text', 'use', 'image'].includes(tag(c))) return false; continue; }
        const cm = multiply(m, localMatrix(c, clip));
        for (const s of subpathsOf(c)) subs.push(transformSub(s, cm));
      }
      if (objBox) return false;
      if (!subs.length) return false;
      tracePath(subs);
      doc.clip();
    }
    return true;
  };

  const vectorizable = (layerEl) => {
    const all = [layerEl, ...descendants(layerEl)].filter((e) => !insideDefs(e, layerEl));
    for (const e of all) {
      const t = tag(e);
      if (['text', 'image', 'use', 'foreignobject', 'pattern'].includes(t)) return false;
      if (ownProp(e, 'filter') && ownProp(e, 'filter') !== 'none') return false;
      if (ownProp(e, 'mask') && ownProp(e, 'mask') !== 'none') return false;
      for (const p of ['fill', 'stroke']) {
        const v = ownProp(e, p);
        const id = v && /^url\(\s*['"]?#([^'")\s]+)/i.exec(v)?.[1];
        if (id) { const g = byId.get(id); if (!g || !['lineargradient', 'radialgradient'].includes(tag(g))) return false; if ((g.getAttribute('spreadMethod') || 'pad') !== 'pad') return false; }
      }
      const cp = ownProp(e, 'clip-path');
      if (cp && cp !== 'none') {
        const id = /url\(\s*['"]?#([^'")\s]+)/i.exec(cp)?.[1];
        const clip = id && byId.get(id);
        if (!clip || clip.getAttribute('clipPathUnits') === 'objectBoundingBox' || descendants(clip).some((c) => ['text', 'use', 'image'].includes(tag(c)))) return false;
      }
    }
    return all.some((e) => SHAPES.has(tag(e)));
  };

  for (const l of scene.layers) drawLayer(l, 1, null);
  doc.end();
  await done;
  if (b > 0) {
    // Every shape or image that touches the edge of the page without going past it: a white line may show after trimming.
    const need = (bleedMm / 25.4) * dpi; // bleed in design px
    for (const l of flatten(scene.layers)) {
      if (l.hidden || l.type === 'group' || l.type === 'text') continue;
      if (l.type === 'background' && bleedExtended) continue;
      const g = layerBounds(l.node);
      if (!g) continue;
      const edges = [];
      if (Math.abs(g.x0) <= 0.5) edges.push('left');
      if (Math.abs(g.y0) <= 0.5) edges.push('top');
      if (Math.abs(g.x1 - W) <= 0.5) edges.push('right');
      if (Math.abs(g.y1 - H) <= 0.5) edges.push('bottom');
      if (edges.length) warnings.push({ code: 'PDF_BLEED_EDGE', layer: l.name, edges, bleedMm, px: Math.ceil(need) });
    }
  }
  return {
    buffer: Buffer.concat(chunks), stats, warnings,
    fonts: [...usedFonts.keys()],
    page: { widthMm: wMm, heightMm: hMm, bleedMm, dpi, outlines, bleedExtended },
  };
}

// ---------- helpers ----------
/** Geometric bounds of the shapes and images of a layer, in design px (clip paths ignored). */
function layerBounds(layerEl) {
  const xs = [], ys = [];
  for (const e of [layerEl, ...descendants(layerEl)]) {
    if (insideDefs(e, layerEl)) continue;
    const t = tag(e);
    const m = ctmOf(e);
    if (SHAPES.has(t)) {
      for (const s of subpathsOf(e)) { for (const p of [s.start, ...s.segs.map((g) => [g[4], g[5]])]) { const q = applyMatrix(m, p[0], p[1]); xs.push(q[0]); ys.push(q[1]); } }
    } else if (t === 'image') {
      const x = parsePx(e.getAttribute('x')) || 0, y = parsePx(e.getAttribute('y')) || 0, w = parsePx(e.getAttribute('width')), h = parsePx(e.getAttribute('height'));
      if (w > 0 && h > 0) for (const p of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { const q = applyMatrix(m, p[0], p[1]); xs.push(q[0]); ys.push(q[1]); }
    }
  }
  return xs.length ? { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } : null;
}

function textWidth(font, text, size, ls, features) {
  const run = font.font.layout(text, features);
  const s = size / font.font.unitsPerEm;
  return run.positions.reduce((w, p) => w + p.xAdvance * s, 0) + ls * Math.max(0, [...text].length - 1);
}
function flatten(layers, out = []) { for (const l of layers) { out.push(l); if (l.children) flatten(l.children, out); } return out; }
function rootOf(scene) { const l = scene.layers[0]?.node; let n = l; while (n && n.parentNode && n.parentNode.nodeType === 1) n = n.parentNode; return n; }
function insideDefs(e, stop) { for (let p = e.parentNode; p && p !== stop; p = p.parentNode) if (['defs', 'clippath', 'mask', 'pattern', 'lineargradient', 'radialgradient', 'filter', 'symbol', 'marker'].includes(tag(p))) return true; return false; }
function num(v, d) { const n = parseFloat(v); return Number.isFinite(n) ? n : d; }
function elementOpacity(el, layerEl) {
  let o = 1;
  for (let e = el; e && e !== layerEl; e = e.parentNode) o *= num(ownProp(e, 'opacity'), 1);
  return o;
}
function localMatrix(el, stop) {
  const chain = [];
  for (let e = el; e && e !== stop; e = e.parentNode) chain.unshift(e);
  return chain.reduce((m, e) => multiply(m, parseTransform(e.getAttribute('transform'))), [1, 0, 0, 1, 0, 0]);
}
function subpathsOf(el) {
  const t = tag(el);
  const n = (a) => parsePx(el.getAttribute(a)) || 0;
  if (t === 'line') return [{ start: [n('x1'), n('y1')], segs: [[n('x1'), n('y1'), n('x2'), n('y2'), n('x2'), n('y2')]], closed: false }];
  if (t === 'polyline') {
    const v = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
    const pts = []; for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]);
    if (pts.length < 2) return [];
    return [{ start: pts[0], segs: pts.slice(1).map((p, i) => [pts[i][0], pts[i][1], p[0], p[1], p[0], p[1]]), closed: false }];
  }
  if (t === 'path') return pathFromCommands(el.getAttribute('d') || '');
  return elementToSubpaths(el);
}
function transformSub(s, m) {
  const p = (x, y) => applyMatrix(m, x, y);
  return { start: p(...s.start), segs: s.segs.map((g) => [...p(g[0], g[1]), ...p(g[2], g[3]), ...p(g[4], g[5])]), closed: s.closed };
}
function rectSub(x, y, w, h) {
  const L = (a, c) => [a[0], a[1], c[0], c[1], c[0], c[1]];
  return { start: [x, y], segs: [L([x, y], [x + w, y]), L([x + w, y], [x + w, y + h]), L([x + w, y + h], [x, y + h])], closed: true };
}
function boundsOf(subs) {
  const xs = [], ys = [];
  for (const s of subs) { xs.push(s.start[0]); ys.push(s.start[1]); for (const g of s.segs) { xs.push(g[0], g[2], g[4]); ys.push(g[1], g[3], g[5]); } }
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x || 1, h: Math.max(...ys) - y || 1 };
}
function coversCanvas(subs, m, W, H) {
  if (!subs.length) return false;
  const pts = [];
  for (const s of subs) { pts.push(applyMatrix(m, ...s.start)); for (const g of s.segs) pts.push(applyMatrix(m, g[4], g[5])); }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return subs.length === 1 && subs[0].segs.length <= 4 && Math.min(...xs) <= 0.5 && Math.min(...ys) <= 0.5 && Math.max(...xs) >= W - 0.5 && Math.max(...ys) >= H - 0.5;
}
function invert(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}
function rasterReason(layer, el) {
  const e = layer.effects || [];
  if (e.includes('filter')) return 'effects';
  if (e.includes('mask')) return 'mask';
  if (layer.type === 'image') return 'image-format';
  if (layer.type === 'text') return 'text-font';
  return 'complex';
}
