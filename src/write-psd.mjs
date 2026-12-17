// T3.1 / T3.3 / T3.4 — Scene → PSD (ag-psd), without canvas.
import { writePsd } from 'ag-psd';
import jpeg from 'jpeg-js';
import { renderFull, renderLayer } from './render.mjs';
import { buildTextData } from './text.mjs';
import { layerToVectorPaths, liveShapeOrigin } from './vector.mjs';
import { parseColor, inheritedProp, descendants, tag } from './svg-utils.mjs';

const BLEND = {
  normal: 'normal', multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten',
  'color-dodge': 'color dodge', 'color-burn': 'color burn', 'hard-light': 'hard light', 'soft-light': 'soft light',
  difference: 'difference', exclusion: 'exclusion', hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity',
};

/**
 * Builds the PSD.
 * options: scale (1|2|3), dpi (72|300), vectorShapes (true), compress ('auto'|true|false)
 * Returns { buffer, stats } where stats lists what each layer became (for the report).
 */
export function buildPsd(scene, svgText, { scale = 1, dpi = 72, vectorShapes = true, compress = 'auto' } = {}) {
  const W = Math.round(scene.width * scale), H = Math.round(scene.height * scale);
  const stats = [];
  const full = renderFull(svgText, scale);

  const toPsd = (layer) => {
    const base = {
      name: layer.name,
      opacity: layer.opacity,
      blendMode: BLEND[layer.blendMode] || 'normal',
      hidden: !!layer.hidden,
      ...(layer.locked ? { protected: { transparency: true, composite: true, position: true } } : {}),
    };
    if (layer.type === 'group') {
      stats.push({ path: layer.path, kind: 'group' });
      return { ...base, opened: true, children: layer.children.map(toPsd) };
    }
    const px = renderLayer(svgText, layer, scale);
    const pixels = px ? { left: px.left, top: px.top, right: px.right, bottom: px.bottom, imageData: px.imageData } : {};
    if (layer.type === 'text' && layer.text) {
      stats.push({ path: layer.path, kind: 'text', font: layer.text.font?.postscript || layer.text.fontFamily, effects: layer.effects });
      return { ...base, ...pixels, text: buildTextData(layer, scale) };
    }
    if (vectorShapes && (layer.type === 'shape' || layer.type === 'background') && layer.shape?.vectorCandidate) {
      const color = parseColor(layer.shape.fills[0]);
      const paths = color ? layerToVectorPaths(layer.node, scale) : [];
      if (color && paths.length) {
        const origin = liveShapeOrigin(layer.node, scale);
        stats.push({ path: layer.path, kind: 'shape', color: layer.shape.fills[0] });
        return {
          ...base, ...pixels,
          vectorFill: { type: 'color', color: { r: color.r, g: color.g, b: color.b } },
          vectorMask: { paths },
          ...(origin ? { vectorOrigination: origin } : {}),
        };
      }
    }
    stats.push({ path: layer.path, kind: 'image', reason: imageReason(layer), effects: layer.effects });
    return { ...base, ...pixels };
  };

  const psd = {
    width: W,
    height: H,
    imageData: { width: W, height: H, data: new Uint8ClampedArray(full.pixels.buffer, full.pixels.byteOffset, full.pixels.length) },
    imageResources: {
      resolutionInfo: {
        horizontalResolution: dpi, horizontalResolutionUnit: 'PPI', widthUnit: 'Inches',
        verticalResolution: dpi, verticalResolutionUnit: 'PPI', heightUnit: 'Inches',
      },
      thumbnailRaw: thumbnail(full),
    },
    children: scene.layers.map(toPsd),
  };

  let buffer = writePsd(psd, { noBackground: true });
  let compressed = false;
  // T3.4: stay under claude.ai's 30 MB download limit. Zip compression only when needed (slower, less compatible).
  if (compress === true || (compress === 'auto' && buffer.byteLength > 25 * 1024 * 1024)) {
    buffer = writePsd(psd, { noBackground: true, compress: true });
    compressed = true;
  }
  return { buffer: new Uint8Array(buffer), stats, width: W, height: H, compressed, previewPng: full.png };
}

function imageReason(layer) {
  if (layer.type === 'image') return 'image';
  if (layer.shape && layer.shape.fills.some((f) => /^url\(/i.test(f))) return 'gradient';
  if (layer.effects?.length) return 'effects';
  if (layer.shape?.hasStroke) return 'stroke';
  if (layer.shape && layer.shape.fills.length > 1) return 'several-colours';
  if (layer.node && /opacity/.test(String(layer.node.toString?.() || ''))) return 'transparency';
  return 'complex';
}

/** JPEG thumbnail (ag-psd only writes JPEG thumbnails; no canvas, so jpeg-js). */
function thumbnail(img, maxSide = 160) {
  const s = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = Math.min(img.width - 1, Math.floor(x / s)), sy = Math.min(img.height - 1, Math.floor(y / s));
    const si = (sy * img.width + sx) * 4, di = (y * w + x) * 4;
    const a = img.pixels[si + 3] / 255;
    // Thumbnails have no alpha: flatten on white.
    for (let k = 0; k < 3; k++) d[di + k] = Math.round(img.pixels[si + k] * a + 255 * (1 - a));
    d[di + 3] = 255;
  }
  return { width: w, height: h, data: new Uint8Array(jpeg.encode({ width: w, height: h, data: d }, 85).data) };
}
