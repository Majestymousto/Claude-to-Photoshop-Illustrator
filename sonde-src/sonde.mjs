// Sonde T0.1 : vérifie le bac à sable (Node, npm, réseau) puis produit un PSD de test
// avec ag-psd + resvg-wasm embarqués, sans node_modules ni réseau.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import os from 'node:os';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { writePsd } from 'ag-psd';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.argv[2] || './sonde-sortie';
mkdirSync(outDir, { recursive: true });
const lines = [];
const log = (s) => { console.log(s); lines.push(s); };
const sh = (c) => { try { return execSync(c, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000 }).toString().trim(); } catch (e) { return 'ÉCHEC : ' + (e.stderr?.toString().trim() || e.message).split('\n')[0]; } };

log('# Rapport de la sonde design-to-psd');
log(`- Node : ${process.version} (${process.platform} ${process.arch})`);
log(`- npm : ${sh('npm -v')}`);
log(`- Python : ${sh('python3 --version')}`);
log(`- Mémoire : ${(os.totalmem() / 2 ** 30).toFixed(1)} Go, processeurs : ${os.cpus().length}`);
log(`- Dossier du skill : ${here}`);
try {
  const ctl = new AbortController(); setTimeout(() => ctl.abort(), 8000);
  const r = await fetch('https://registry.npmjs.org/ag-psd', { signal: ctl.signal });
  log(`- Réseau vers registry.npmjs.org : OUVERT (HTTP ${r.status})`);
} catch (e) { log(`- Réseau vers registry.npmjs.org : FERMÉ (${e.cause?.code || e.name})`); }
try {
  const ctl = new AbortController(); setTimeout(() => ctl.abort(), 8000);
  const r = await fetch('https://example.com', { signal: ctl.signal });
  log(`- Réseau vers example.com : OUVERT (HTTP ${r.status})`);
} catch (e) { log(`- Réseau vers example.com : FERMÉ (${e.cause?.code || e.name})`); }

const t0 = performance.now();
await initWasm(readFileSync(join(here, 'resvg.wasm')));
const font = new Uint8Array(readFileSync(join(here, '..', 'fonts', 'Montserrat-Bold.ttf')));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080"><rect width="1080" height="1080" fill="#0E3B2E"/><text x="540" y="560" text-anchor="middle" font-family="Montserrat" font-weight="700" font-size="80" fill="#FFFFFF">Sonde OK</text></svg>`;
const img = new Resvg(svg, { font: { fontBuffers: [font], loadSystemFonts: false } }).render();
const px = new Uint8ClampedArray(img.pixels); // fond opaque : pas besoin de « déprémultiplier »
const psd = {
  width: 1080, height: 1080,
  imageData: { width: 1080, height: 1080, data: px },
  children: [
    { name: 'Fond', left: 0, top: 0, right: 1080, bottom: 1080, imageData: { width: 1080, height: 1080, data: px } },
    { name: 'Titre', text: { text: 'Sonde OK', transform: [1, 0, 0, 1, 540, 560],
      style: { font: { name: 'Montserrat-Bold' }, fontSize: 80, fillColor: { r: 255, g: 255, b: 255 } },
      paragraphStyle: { justification: 'center' } } },
  ],
};
const buf = writePsd(psd, { noBackground: true });
writeFileSync(join(outDir, 'sonde.psd'), Buffer.from(buf));
writeFileSync(join(outDir, 'sonde.png'), Buffer.from(img.asPng()));
log(`- Rendu resvg-wasm + écriture PSD ag-psd : OK en ${(performance.now() - t0).toFixed(0)} ms (sonde.psd ${(buf.byteLength / 1024).toFixed(0)} Ko)`);
writeFileSync(join(outDir, 'rapport-sonde.md'), lines.join('\n') + '\n');
log(`Fichiers écrits dans ${outDir} : sonde.psd, sonde.png, rapport-sonde.md`);
