// Spike T0.3 — Dessiner un calque isolé avec resvg-wasm et une police fournie,
// récupérer les pixels RGBA bruts, sans module natif.
// Usage : node spikes/rendu-calque.mjs  (écrit out/t03-*.png et affiche un bilan)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const OUT = join(root, 'out');
mkdirSync(OUT, { recursive: true });

let ready = false;
export async function initRenderer() {
  if (ready) return;
  const wasmPath = require.resolve('@resvg/resvg-wasm/index_bg.wasm');
  await initWasm(readFileSync(wasmPath));
  ready = true;
}

export const fontBuffers = ['Montserrat-Regular.ttf', 'Montserrat-Bold.ttf', 'Montserrat-ExtraBold.ttf']
  .map((f) => new Uint8Array(readFileSync(join(root, 'skill', 'design-to-psd', 'fonts', f))));

/** Rend un SVG en RGBA brut. resvg renvoie des pixels PRÉMULTIPLIÉS (mesuré) ;
 *  ag-psd attend du RGBA droit, d'où unpremultiply(). */
export function renderSvg(svg, scale = 1) {
  const r = new Resvg(svg, {
    fitTo: scale === 1 ? { mode: 'original' } : { mode: 'zoom', value: scale },
    font: { fontBuffers, loadSystemFonts: false, defaultFontFamily: 'Montserrat' },
  });
  const img = r.render();
  const out = { width: img.width, height: img.height, pixels: unpremultiply(new Uint8Array(img.pixels)) };
  img.free(); r.free();
  return out;
}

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

/** Recadre à la zone non transparente : donne l'image du calque et sa position. */
export function cropToContent({ width, height, pixels }) {
  let top = height, left = width, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (pixels[(y * width + x) * 4 + 3] !== 0) {
      if (x < left) left = x; if (x > right) right = x;
      if (y < top) top = y; if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null; // calque vide
  const w = right - left + 1, h = bottom - top + 1;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const s = ((top + y) * width + left) * 4;
    data.set(pixels.subarray(s, s + w * 4), y * w * 4);
  }
  return { left, top, right: right + 1, bottom: bottom + 1, imageData: { width: w, height: h, data } };
}

/** Garde un seul calque (et les <defs>) dans une copie du SVG. Version spike : par regex. */
export function isolateLayer(svg, layerName) {
  // Le vrai parseur (T1.2) utilisera xmldom ; ici on veut seulement prouver le rendu isolé.
  const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const keep = new Set();
  const all = Array.from(doc.getElementsByTagName('g'));
  const target = all.find((g) => g.getAttribute('data-layer') === layerName);
  if (!target) throw new Error(`Calque introuvable : ${layerName}`);
  for (let n = target; n; n = n.parentNode) keep.add(n);
  const prune = (el) => {
    for (const c of Array.from(el.childNodes)) {
      if (c.nodeType !== 1) continue;
      if (c.tagName === 'defs') continue;
      if (keep.has(c)) { if (c !== target) prune(c); continue; }
      el.removeChild(c);
    }
  };
  prune(doc.documentElement);
  return new XMLSerializer().serializeToString(doc);
}

// ---------- exécution directe ----------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { PNG } = require('pngjs');
  const t0 = performance.now();
  await initRenderer();
  const tInit = performance.now() - t0;

  const svg = readFileSync(join(root, 'spikes', 'design-test.svg'), 'utf8');
  const report = [];

  // 1. Vérifier le format des pixels : prémultiplié ou non ?
  const probe = renderSvg('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="#FF8000" fill-opacity="0.5"/></svg>');
  const raw = new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="#FF8000" fill-opacity="0.5"/></svg>').render();
  const p = Array.from(raw.pixels.slice(0, 4));
  report.push(`Pixel test (#FF8000 à 50 %) : brut resvg = [${p}] (${p[0] < 200 ? 'PRÉMULTIPLIÉ' : 'droit'}) ; après unpremultiply = [${Array.from(probe.pixels.slice(0, 4))}]`);
  // Contre-vérification : asPng() décodé par pngjs doit donner les mêmes pixels droits
  const fromPng = PNG.sync.read(Buffer.from(new Resvg(svg, { font: { fontBuffers, loadSystemFonts: false } }).render().asPng())).data;

  // 2. Rendu global + rendu de chaque calque isolé
  const full = renderSvg(svg);
  let diff = 0; for (let i = 0; i < fromPng.length; i++) if (Math.abs(fromPng[i] - full.pixels[i]) > 1) diff++;
  report.push(`Rendu global : ${full.width}×${full.height}, ${full.pixels.length} octets ; écarts > 1 avec asPng()+pngjs : ${diff} octets`);
  for (const name of ['Fond', 'Forme bandeau', 'Prix', 'Titre']) {
    const t = performance.now();
    const layer = cropToContent(renderSvg(isolateLayer(svg, name)));
    const ms = (performance.now() - t).toFixed(0);
    report.push(`Calque « ${name} » : position (${layer.left}, ${layer.top}) taille ${layer.imageData.width}×${layer.imageData.height} en ${ms} ms`);
    // Contrôle : écrire ce PNG avec pngjs uniquement pour inspection visuelle
    const png = new PNG({ width: layer.imageData.width, height: layer.imageData.height });
    png.data = Buffer.from(layer.imageData.data);
    writeFileSync(join(OUT, `t03-calque-${name.replace(/\s+/g, '-')}.png`), PNG.sync.write(png));
  }
  // 3. Vérifier que la police fournie est bien utilisée : rendu Montserrat vs police inconnue
  const a = renderSvg('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="80"><text x="10" y="60" font-family="Montserrat" font-weight="800" font-size="48">Promo</text></svg>');
  const b = renderSvg('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="80"><text x="10" y="60" font-family="Police-Inexistante" font-size="48">Promo</text></svg>');
  const inkA = cropToContent(a), inkB = cropToContent(b);
  report.push(`Texte Montserrat ExtraBold : ${inkA ? inkA.imageData.width + '×' + inkA.imageData.height : 'VIDE'} ; police inconnue (repli Montserrat par défaut) : ${inkB ? inkB.imageData.width + '×' + inkB.imageData.height : 'VIDE'}`);

  writeFileSync(join(OUT, 't03-apercu.png'), Buffer.from(new Resvg(svg, { font: { fontBuffers, loadSystemFonts: false } }).render().asPng()));
  report.push(`Init WebAssembly : ${tInit.toFixed(0)} ms ; total : ${(performance.now() - t0).toFixed(0)} ms`);
  console.log(report.join('\n'));
}
