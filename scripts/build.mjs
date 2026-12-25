// Builds the skill's single self-contained script: skill/design-to-psd/scripts/export.mjs (+ resvg.wasm, pdfium.wasm).
// The skill then runs with plain Node 18+, offline, without npm install.
import { build } from 'esbuild';
import { copyFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const outDir = 'skill/design-to-psd/scripts';
await build({
  entryPoints: ['src/cli.mjs'],
  outfile: `${outDir}/export.mjs`,
  bundle: true, platform: 'node', format: 'esm', target: 'node18', minify: true, legalComments: 'eof',
  // unicode-properties (used by fontkit for the PDF) reads data.trie next to itself under Node:
  // take its browser variant, which inlines the same data, so the bundle stays one file.
  plugins: [{ name: 'inline-unicode-trie', setup(b) { b.onResolve({ filter: /^#binary-trie$/ }, () => ({ path: resolve('node_modules/unicode-properties/binaryTrie.browser.js') })); } }],
  banner: { js: "// design-to-psd — généré par scripts/build.mjs, ne pas modifier à la main (source : src/).\nimport { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
copyFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm'), `${outDir}/resvg.wasm`);
copyFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm', `${outDir}/pdfium.wasm`);
for (const f of ['export.mjs', 'resvg.wasm', 'pdfium.wasm']) console.log(`${outDir}/${f}`, (statSync(`${outDir}/${f}`).size / 1024).toFixed(0), 'Ko');
