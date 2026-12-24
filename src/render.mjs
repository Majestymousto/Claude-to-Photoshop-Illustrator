// T2.2 / T2.3 / T2.4 — Rendering with resvg-wasm.
// renderFull: the whole design (composite image + PNG preview).
// renderLayer: one layer alone (with every <defs> kept), cropped to its visible pixels.
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { parseXml, elementChildren, tag, descendants } from './svg-utils.mjs';
import { XMLSerializer } from '@xmldom/xmldom';

let ready = false;
let fontBuffers = [];
let defaultFamily = 'Montserrat';

/** Must be called once with the wasm bytes and the font buffers. */
export async function initRenderer(wasmBytes, fonts, { defaultFontFamily = 'Montserrat' } = {}) {
  if (!ready) {
    await initWasm(wasmBytes);
    ready = true;
  }
  fontBuffers = fonts;
  defaultFamily = defaultFontFamily;
}

function resvgOptions(scale) {
  return {
    fitTo: scale === 1 ? { mode: 'original' } : { mode: 'zoom', value: scale },
    font: { fontBuffers, loadSystemFonts: false, defaultFontFamily: defaultFamily },
    imageRendering: 0,
    shapeRendering: 2,
    textRendering: 1,
  };
}

/** resvg gives premultiplied RGBA (measured in T0.3); PSD wants straight RGBA. */
export function unpremultiply(px) {
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a !== 0 && a !== 255) {
      px[i] = Math.min(255, Math.round((px[i] * 255) / a));
      px[i + 1] = Math.min(255, Math.round((px[i + 1] * 255) / a));
      px[i + 2] = Math.min(255, Math.round((px[i + 2] * 255) / a));
    }
  }
  return px;
}

/**
 * resvg reads font-kerning only from style="…", not from the font-kerning="…" attribute.
 * Move the attribute into the style so the preview and the PSD agree.
 */
export function kerningAttrToStyle(svgText) {
  if (!/font-kerning\s*=/.test(svgText)) return svgText;
  return svgText.replace(/<([A-Za-z][\w:.-]*)(\s[^<>]*?)?(\/?)>/g, (tagText, name, attrs = '', selfClose) => {
    const m = /\sfont-kerning\s*=\s*(["'])([^"']*)\1/.exec(attrs);
    if (!m) return tagText;
    let rest = attrs.replace(m[0], '');
    const st = /\sstyle\s*=\s*(["'])([^"']*)\1/.exec(rest);
    if (st && /font-kerning\s*:/.test(st[2])) return `<${name}${rest}${selfClose}>`; // style wins
    const decl = `font-kerning:${m[2].trim()}`;
    rest = st ? rest.replace(st[0], ` style=${st[1]}${st[2].replace(/;?\s*$/, ';')}${decl}${st[1]}`) : `${rest} style="${decl}"`;
    return `<${name}${rest}${selfClose}>`;
  });
}

/** Renders SVG text. Returns { width, height, pixels (straight RGBA), png? }. */
export function renderSvgText(svgText, scale = 1, { png = false } = {}) {
  if (!ready) throw new Error('initRenderer() was not called');
  const r = new Resvg(kerningAttrToStyle(svgText), resvgOptions(scale));
  const img = r.render();
  const out = { width: img.width, height: img.height, pixels: unpremultiply(new Uint8Array(img.pixels)) };
  if (png) out.png = img.asPng();
  img.free();
  r.free();
  return out;
}

export function renderFull(svgText, scale = 1) {
  return renderSvgText(svgText, scale, { png: true });
}

/** Crops to the non-transparent area. Returns null for an empty layer. */
export function cropToContent({ width, height, pixels }) {
  let top = height, left = width, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (pixels[row + x * 4 + 3] !== 0) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return null;
  const w = right - left + 1, h = bottom - top + 1;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const s = ((top + y) * width + left) * 4;
    data.set(pixels.subarray(s, s + w * 4), y * w * 4);
  }
  return { left, top, right: right + 1, bottom: bottom + 1, imageData: { width: w, height: h, data } };
}

const DEF_TAGS = new Set(['defs', 'lineargradient', 'radialgradient', 'clippath', 'mask', 'filter', 'pattern', 'symbol', 'marker', 'style']);

/** Index path from the root element to `node`. */
function indexPath(node) {
  const path = [];
  for (let n = node; n && n.parentNode && n.parentNode.nodeType === 1; n = n.parentNode) {
    path.unshift(elementChildren(n.parentNode).indexOf(n));
  }
  return path;
}

/**
 * Builds the SVG text of one layer alone.
 * Keeps: the root, the ancestors of the layer (with their transforms), the layer itself,
 * and every definition (gradients, clips, filters…) wherever it was declared.
 * Removes from the layer and its ancestor layers what Photoshop applies itself:
 * opacity, blend mode, hidden state.
 */
export function isolateLayerSvg(svgText, layerNode) {
  const path = indexPath(layerNode);
  const { doc, root } = parseXml(svgText);
  let target = root;
  for (const i of path) target = elementChildren(target)[i];
  if (!target) throw new Error('layer node not found while isolating');

  const ancestors = new Set();
  for (let n = target; n; n = n.parentNode) ancestors.add(n);

  // 1. Copy every definition found outside the target into one root <defs>.
  const keepDefs = doc.createElementNS('http://www.w3.org/2000/svg', 'defs');
  for (const el of descendants(root)) {
    if (!DEF_TAGS.has(tag(el))) continue;
    if (ancestors.has(el)) continue;
    let inside = false;
    for (let p = el.parentNode; p; p = p.parentNode) {
      if (p === target) { inside = true; break; }
      if (p !== root && DEF_TAGS.has(tag(p))) { inside = true; break; } // nested in a def already copied
    }
    if (inside) continue;
    keepDefs.appendChild(el.cloneNode(true));
  }

  // 2. Remove everything that is neither an ancestor nor inside the target.
  const prune = (el) => {
    for (const c of elementChildren(el)) {
      if (c === target) continue;
      if (ancestors.has(c)) { prune(c); continue; }
      el.removeChild(c);
    }
  };
  prune(root);
  root.insertBefore(keepDefs, root.firstChild);

  // 3. Photoshop applies opacity / blend / visibility itself.
  for (const a of ancestors) {
    if (a === root || a.nodeType !== 1) continue;
    for (const attr of ['opacity', 'mix-blend-mode', 'display', 'visibility']) a.removeAttribute(attr);
    const st = a.getAttribute('style');
    if (st) a.setAttribute('style', st.replace(/(^|;)\s*(opacity|mix-blend-mode|display|visibility)\s*:[^;]*/gi, ''));
  }
  return new XMLSerializer().serializeToString(doc);
}

/** Renders one layer, cropped. Returns { left, top, right, bottom, imageData } or null. */
export function renderLayer(svgText, layer, scale = 1) {
  const isolated = isolateLayerSvg(svgText, layer.node);
  return cropToContent(renderSvgText(isolated, scale));
}
