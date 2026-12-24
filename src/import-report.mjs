// P5 bis — import-rapport.md: what came back editable from the PSD, what became an image, what was lost.
const T = {
  fr: {
    title: 'Rapport d’import', files: 'Fichiers produits', layers: 'Calques', notes: 'À savoir',
    summary: (n, t, s, i) => `${n} calques repris : ${t} texte(s) modifiable(s), ${s} forme(s) modifiable(s), ${i} calque(s) en image.`,
    kinds: { group: 'groupe', text: 'texte (modifiable)', shape: 'forme (modifiable)', image: 'image', skipped: 'ignoré' },
    reasons: { 'smart-object': 'objet dynamique', 'text-unsupported': 'texte non lisible', 'complex-shape': 'forme complexe', pixels: 'pixels', gradient: 'dégradé ou effet' },
    pdf: (p, n, dpi) => `Page ${p} sur ${n} du PDF, à ${dpi} dpi (1 point = 1/72 de pouce).`, white: 'ajouté (blanc)',
    bg: 'fond', added: 'ajouté (transparent)',
    codes: {
      EFFECTS_DROPPED: 'les effets de calque (ombre, contour, lueur, incrustation…) ne sont pas repris',
      ADJUSTMENT_SKIPPED: 'calque de réglage ignoré (luminosité, courbes…), les couleurs de l’aperçu peuvent changer',
      FONT_REPLACED: (d) => `police « ${d.from} » remplacée par ${d.to} (pas embarquée dans le skill)`,
      TEXT_STYLES_MERGED: 'le texte avait plusieurs styles (tailles, couleurs ou polices) : un seul est gardé',
      BOX_TEXT_APPROX: 'texte en zone (paragraphe) : position approximative, seuls les retours à la ligne manuels sont gardés',
      VERTICAL_TEXT: 'texte vertical : repris en horizontal',
      CLIPPING_APPLIED: 'masque d’écrêtage appliqué : le calque devient une image',
      EMPTY_LAYER: 'calque vide, ignoré',
      GRADIENT_AS_IMAGE: 'dégradé, motif ou effet du PDF : repris en image',
      STROKE_AS_IMAGE: 'forme avec contour : elle restera modifiable ici, mais deviendra une image dans le PSD',
      TEXT_NO_UNICODE: 'texte sans correspondance Unicode dans le PDF : contenu illisible, repris en image (rien n’a été deviné)',
      PDF_SCANNED: 'PDF scanné (une image, aucun texte) : rien à lire, seul l’original est produit. Recrée le design avec la méthode « reproduire une image existante » du SKILL.md',
    },
    next: 'Étape suivante', nextSteps: (svg) => [
      `Modifie \`${svg}\` (textes, couleurs, positions, nouveaux calques) en gardant la convention.`,
      `Puis lance : \`node scripts/export.mjs ${svg} --psd\` (ajoute \`--illustrator\` pour Illustrator).`,
      'Compare l’aperçu avec `*-original.png` pour vérifier que rien n’a bougé.',
    ],
  },
  en: {
    title: 'Import report', files: 'Files', layers: 'Layers', notes: 'Good to know',
    summary: (n, t, s, i) => `${n} layers imported: ${t} editable text layer(s), ${s} editable shape(s), ${i} image layer(s).`,
    kinds: { group: 'group', text: 'text (editable)', shape: 'shape (editable)', image: 'image', skipped: 'skipped' },
    reasons: { 'smart-object': 'smart object', 'text-unsupported': 'unreadable text', 'complex-shape': 'complex shape', pixels: 'pixels', gradient: 'gradient or effect' },
    pdf: (p, n, dpi) => `Page ${p} of ${n} of the PDF, at ${dpi} dpi (1 point = 1/72 inch).`, white: 'added (white)',
    bg: 'background', added: 'added (transparent)',
    codes: {
      EFFECTS_DROPPED: 'layer effects (shadow, stroke, glow, overlay…) are not kept',
      ADJUSTMENT_SKIPPED: 'adjustment layer skipped (brightness, curves…), preview colours may change',
      FONT_REPLACED: (d) => `font “${d.from}” replaced by ${d.to} (not embedded in the skill)`,
      TEXT_STYLES_MERGED: 'the text had several styles (sizes, colours or fonts): only one is kept',
      BOX_TEXT_APPROX: 'paragraph (box) text: approximate position, only manual line breaks are kept',
      VERTICAL_TEXT: 'vertical text: imported as horizontal',
      CLIPPING_APPLIED: 'clipping mask applied: the layer becomes an image',
      EMPTY_LAYER: 'empty layer, skipped',
      GRADIENT_AS_IMAGE: 'PDF gradient, pattern or effect: kept as an image',
      STROKE_AS_IMAGE: 'shape with a stroke: editable here, but it will become an image in the PSD',
      TEXT_NO_UNICODE: 'text without a Unicode mapping in the PDF: unreadable content, kept as an image (nothing was guessed)',
      PDF_SCANNED: 'scanned PDF (one image, no text): nothing to read, only the original is produced. Rebuild the design with the “reproduce an existing image” method in SKILL.md',
    },
    next: 'Next step', nextSteps: (svg) => [
      `Edit \`${svg}\` (texts, colours, positions, new layers) following the convention.`,
      `Then run: \`node scripts/export.mjs ${svg} --psd\` (add \`--illustrator\` for Illustrator).`,
      'Compare the preview with `*-original.png` to check nothing moved.',
    ],
  },
};

export function noteMessage(n, lang = 'fr') {
  const m = (T[lang] || T.fr).codes[n.code];
  return typeof m === 'function' ? m(n.detail || {}) : m || n.code;
}

export function buildImportReport({ name, svgFile, files, layers, notes, lang = 'fr', pdf = null }) {
  const t = T[lang] || T.fr;
  const real = layers.filter((l) => l.kind !== 'group' && l.kind !== 'skipped' && !l.added);
  const out = [`# ${t.title} : ${name}`, '', ...(pdf ? [t.pdf(pdf.page, pdf.pageCount, pdf.dpi), ''] : []),
    t.summary(real.length, real.filter((l) => l.kind === 'text').length, real.filter((l) => l.kind === 'shape').length, real.filter((l) => l.kind === 'image').length), '',
    `## ${t.files}`, '', ...files.map((f) => `- \`${f}\``), '',
    `## ${t.layers}`, '', `| ${lang === 'en' ? 'Layer' : 'Calque'} | ${lang === 'en' ? 'Became' : 'Devient'} |`, '|---|---|'];
  for (const l of layers) {
    let k = t.kinds[l.kind] || l.kind;
    if (l.kind === 'image' && l.reason) k += ` (${t.reasons[l.reason] || l.reason})`;
    if (l.background) k = `${t.bg} : ${l.addedWhite ? t.white : l.added ? t.added : k}`;
    out.push(`| ${'&nbsp;&nbsp;'.repeat(l.depth)}${String(l.name).replace(/\|/g, '\\|')} | ${k} |`);
  }
  out.push('');
  if (notes.length) {
    out.push(`## ${t.notes}`, '');
    const seen = new Map();
    for (const n of notes) { const m = noteMessage(n, lang); if (!seen.has(m)) seen.set(m, []); seen.get(m).push(n.layer); }
    for (const [m, ls] of seen) out.push(`- ${m} : ${[...new Set(ls)].map((x) => `« ${x} »`).join(', ')}`);
    out.push('');
  }
  if (!svgFile) return out.join('\n');
  out.push(`## ${t.next}`, '', ...t.nextSteps(svgFile).map((s, i) => `${i + 1}. ${s}`), '');
  return out.join('\n');
}
