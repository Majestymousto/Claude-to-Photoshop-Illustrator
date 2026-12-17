// Spike T0.2 — Écrire avec ag-psd un PSD de 3 calques dont 1 texte, sans canvas (imageData).
// Usage : node spikes/psd-texte.mjs  → out/t02-psd-texte.psd (+ variante compressée)
import { writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePsd, readPsd } from 'ag-psd';
import jpeg from 'jpeg-js';
import { initRenderer, renderSvg, cropToContent, isolateLayer } from './rendu-calque.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'out');
const W = 1080, H = 1080;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <g data-layer="Fond" data-type="background"><rect width="${W}" height="${H}" fill="#0E3B2E"/></g>
  <g data-layer="Forme bandeau" data-type="shape"><rect x="0" y="860" width="1080" height="220" fill="#F2B705"/></g>
  <g data-layer="Titre" data-type="text"><text x="540" y="150" text-anchor="middle" font-family="Montserrat" font-weight="700" font-size="80" fill="#FFFFFF">Promo de Noël</text></g>
</svg>`;
writeFileSync(join(OUT, 't02-source.svg'), svg);

await initRenderer();
const layerPx = (name) => {
  const c = cropToContent(renderSvg(isolateLayer(svg, name)));
  return { left: c.left, top: c.top, right: c.right, bottom: c.bottom, imageData: c.imageData };
};
const full = renderSvg(svg);

// Vignette JPEG (ag-psd n'écrit la vignette qu'en JPEG ; sans canvas il faut un encodeur pur JS)
function thumbnail(img, maxSide = 160) {
  const s = maxSide / Math.max(img.width, img.height);
  const w = Math.round(img.width * s), h = Math.round(img.height * s);
  const d = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = Math.floor(x / s), sy = Math.floor(y / s);
    for (let k = 0; k < 4; k++) d[(y * w + x) * 4 + k] = img.pixels[(sy * img.width + sx) * 4 + k];
  }
  return { width: w, height: h, data: new Uint8Array(jpeg.encode({ width: w, height: h, data: d }, 85).data) };
}

const psd = {
  width: W, height: H,
  imageData: { width: W, height: H, data: new Uint8ClampedArray(full.pixels) }, // image composée
  imageResources: {
    resolutionInfo: { horizontalResolution: 72, horizontalResolutionUnit: 'PPI', widthUnit: 'Inches',
                      verticalResolution: 72, verticalResolutionUnit: 'PPI', heightUnit: 'Inches' },
    thumbnailRaw: thumbnail(full),
  },
  children: [
    { name: 'Fond', ...layerPx('Fond') },
    { name: 'Forme bandeau', ...layerPx('Forme bandeau') },
    {
      name: 'Titre',
      ...layerPx('Titre'), // EF-7 : l'image déjà dessinée du texte, pour un affichage juste avant « Mettre à jour »
      text: {
        text: 'Promo de Noël',
        transform: [1, 0, 0, 1, 540, 150], // point d'ancrage = x, y du <text> (ligne de base)
        antiAlias: 'smooth',
        style: { font: { name: 'Montserrat-Bold' }, fontSize: 80, fillColor: { r: 255, g: 255, b: 255 }, tracking: 0, autoLeading: true },
        paragraphStyle: { justification: 'center' },
      },
    },
  ],
};

for (const [file, opts] of [['t02-psd-texte.psd', {}], ['t02-psd-texte-compresse.psd', { compress: true }]]) {
  const t = performance.now();
  const buf = writePsd(psd, { noBackground: true, ...opts });
  writeFileSync(join(OUT, file), Buffer.from(buf));
  console.log(`${file} : ${(buf.byteLength / 1024).toFixed(0)} Ko en ${(performance.now() - t).toFixed(0)} ms`);
}

// Relecture avec ag-psd : noms, ordre, positions, texte
const back = readPsd(readFileSync(join(OUT, 't02-psd-texte.psd')), { useImageData: true, skipCompositeImageData: true, skipThumbnail: true, skipLayerImageData: true }); // la relecture aussi passe sans canvas avec ces options
for (const l of back.children) {
  console.log(`  - ${l.name} [${l.left},${l.top} → ${l.right},${l.bottom}]${l.text ? ` texte="${l.text.text}" police=${l.text.style?.font?.name} taille=${l.text.style?.fontSize}` : ''}`);
}
