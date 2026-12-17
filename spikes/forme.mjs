// Spike T0.4 — Calques de forme ag-psd (vectorMask + vectorFill [+ vectorOrigination]).
// Usage : node spikes/forme.mjs → out/t04-formes.psd
// Critère : dans Photoshop/Photopea, double-clic sur la vignette du calque = sélecteur de couleur.
import { writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePsd, readPsd } from 'ag-psd';
import { initRenderer, renderSvg, cropToContent } from './rendu-calque.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'out');
const W = 1080, H = 1080;
await initRenderer();

const hex = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });
const px = (v) => ({ units: 'Pixels', value: v });
// Nœud Bézier ag-psd : [ctrlAvantX, ctrlAvantY, ancreX, ancreY, ctrlAprèsX, ctrlAprèsY], en pixels du document
const corner = (x, y) => ({ linked: false, points: [x, y, x, y, x, y] });

function rectPath(x, y, w, h) {
  return { open: false, fillRule: 'non-zero', knots: [corner(x, y), corner(x + w, y), corner(x + w, y + h), corner(x, y + h)] };
}
function ellipsePath(cx, cy, rx, ry) {
  const k = 0.5522847498; // approximation d'un quart de cercle par une courbe de Bézier
  const ox = rx * k, oy = ry * k;
  return { open: false, fillRule: 'non-zero', knots: [
    { linked: true, points: [cx - ox, cy - ry, cx, cy - ry, cx + ox, cy - ry] },
    { linked: true, points: [cx + rx, cy - oy, cx + rx, cy, cx + rx, cy + oy] },
    { linked: true, points: [cx + ox, cy + ry, cx, cy + ry, cx - ox, cy + ry] },
    { linked: true, points: [cx - rx, cy + oy, cx - rx, cy, cx - rx, cy - oy] },
  ] };
}
function polygonPath(pts) {
  return { open: false, fillRule: 'non-zero', knots: pts.map(([x, y]) => corner(x, y)) };
}
// Origine « forme dynamique » (Live Shape) : rectangle = 1, ellipse = 5
function origination(type, x, y, w, h) {
  return { keyDescriptorList: [{
    keyOriginType: type, keyOriginResolution: 72,
    keyOriginShapeBoundingBox: { top: px(y), left: px(x), bottom: px(y + h), right: px(x + w) },
    ...(type === 1 ? { keyOriginRRectRadii: { topRight: px(0), topLeft: px(0), bottomLeft: px(0), bottomRight: px(0) } } : {}),
    keyOriginBoxCorners: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
  }] };
}
// Image déjà dessinée du calque (sinon il serait vide tant que le logiciel ne redessine pas)
function pixelsFor(svgShape) {
  const c = cropToContent(renderSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${svgShape}</svg>`));
  return { left: c.left, top: c.top, right: c.right, bottom: c.bottom, imageData: c.imageData };
}

const star = [];
for (let i = 0; i < 10; i++) {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 70 : 160;
  star.push([Math.round(780 + r * Math.cos(a)), Math.round(700 + r * Math.sin(a))]);
}

const shapes = [
  { name: 'Bandeau (rectangle)', color: '#F2B705', path: rectPath(0, 860, 1080, 220), orig: origination(1, 0, 860, 1080, 220),
    svg: '<rect x="0" y="860" width="1080" height="220" fill="#F2B705"/>' },
  { name: 'Pastille (cercle)', color: '#E63946', path: ellipsePath(260, 600, 160, 160), orig: origination(5, 100, 440, 320, 320),
    svg: '<circle cx="260" cy="600" r="160" fill="#E63946"/>' },
  { name: 'Étoile (tracé)', color: '#FFFFFF', path: polygonPath(star), orig: null,
    svg: `<polygon points="${star.map((p) => p.join(',')).join(' ')}" fill="#FFFFFF"/>` },
];

const bg = cropToContent(renderSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#0E3B2E"/></svg>`));
const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#0E3B2E"/>${shapes.map((s) => s.svg).join('')}</svg>`;
const full = renderSvg(fullSvg);
writeFileSync(join(OUT, 't04-source.svg'), fullSvg);

function build(withPixels) {
  return {
    width: W, height: H,
    imageData: { width: W, height: H, data: new Uint8ClampedArray(full.pixels) },
    children: [
      { name: 'Fond', left: 0, top: 0, right: W, bottom: H, imageData: bg.imageData },
      ...shapes.map((s) => ({
        name: s.name,
        ...(withPixels ? pixelsFor(s.svg) : {}),
        vectorFill: { type: 'color', color: hex(s.color) },
        // operation 'combine' obligatoire : sans elle, Photopea remplit tout le document
        // dès qu'on modifie la forme (constaté le 17/12, fichier t04-test-cercles.psd)
        vectorMask: { paths: [{ ...s.path, operation: 'combine' }] },
        ...(s.orig ? { vectorOrigination: s.orig } : {}),
      })),
    ],
  };
}

for (const [file, withPixels] of [['t04-formes.psd', true], ['t04-formes-sans-pixels.psd', false]]) {
  const buf = writePsd(build(withPixels), { noBackground: true });
  writeFileSync(join(OUT, file), Buffer.from(buf));
  console.log(`${file} : ${(buf.byteLength / 1024).toFixed(0)} Ko`);
}
const back = readPsd(readFileSync(join(OUT, 't04-formes.psd')), { skipCompositeImageData: true, skipThumbnail: true, skipLayerImageData: true });
for (const l of back.children) console.log(`  - ${l.name} [${l.left},${l.top} → ${l.right},${l.bottom}] fill=${JSON.stringify(l.vectorFill?.color ?? null)} tracés=${l.vectorMask?.paths?.length ?? 0} origine=${l.vectorOrigination?.keyDescriptorList?.[0]?.keyOriginType ?? '-'}`);

// ---- T0.4 bis : le cercle devient noir et plein écran dans Photopea quand on le modifie.
// Trois variantes à comparer : on change la couleur de chacune de la même façon.
const variantes = [
  { name: 'Cercle 1 (comme avant)', cx: 200, orig: true, op: undefined },
  { name: 'Cercle 2 (sans forme dynamique)', cx: 540, orig: false, op: undefined },
  { name: 'Cercle 3 (opération combiner)', cx: 880, orig: true, op: 'combine' },
];
const cy = 540, r = 140;
const bgTest = cropToContent(renderSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#0E3B2E"/></svg>`));
const testFull = renderSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#0E3B2E"/>${variantes.map((v) => `<circle cx="${v.cx}" cy="${cy}" r="${r}" fill="#E63946"/>`).join('')}</svg>`);
const testPsd = {
  width: W, height: H,
  imageData: { width: W, height: H, data: new Uint8ClampedArray(testFull.pixels) },
  children: [
    { name: 'Fond', left: 0, top: 0, right: W, bottom: H, imageData: bgTest.imageData },
    ...variantes.map((v) => ({
      name: v.name,
      ...pixelsFor(`<circle cx="${v.cx}" cy="${cy}" r="${r}" fill="#E63946"/>`),
      vectorFill: { type: 'color', color: hex('#E63946') },
      vectorMask: { paths: [{ ...ellipsePath(v.cx, cy, r, r), ...(v.op ? { operation: v.op } : {}) }] },
      ...(v.orig ? { vectorOrigination: origination(5, v.cx - r, cy - r, 2 * r, 2 * r) } : {}),
    })),
  ],
};
const tb = writePsd(testPsd, { noBackground: true });
writeFileSync(join(OUT, 't04-test-cercles.psd'), Buffer.from(tb));
console.log(`t04-test-cercles.psd : ${(tb.byteLength / 1024).toFixed(0)} Ko`);
