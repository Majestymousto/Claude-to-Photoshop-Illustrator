// Builds the skill's single self-contained script: skill/design-to-psd/scripts/export.mjs (+ resvg.wasm, pdfium.wasm).
// The skill then runs with plain Node 18+, offline, without npm install.
import { build } from 'esbuild';
import { copyFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const outDir = 'skill/design-to-psd/scripts';
await build({
  entryPoints: ['src/cli.mjs'],
  outfile: `${outDir}/export.mjs`,
  bundle: true, platform: 'node', format: 'esm', target: 'node18', minify: true, legalComments: 'eof',
  banner: { js: "// design-to-psd — généré par scripts/build.mjs, ne pas modifier à la main (source : src/).\nimport { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
copyFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm'), `${outDir}/resvg.wasm`);
copyFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm', `${outDir}/pdfium.wasm`);
for (const f of ['export.mjs', 'resvg.wasm', 'pdfium.wasm']) console.log(`${outDir}/${f}`, (statSync(`${outDir}/${f}`).size / 1024).toFixed(0), 'Ko');
