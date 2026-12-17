// T5.1 — rapport.md: what is editable, what became an image and why, fonts to install, how to open.
import { flattenLayers } from './parse.mjs';
import { usedFamilies } from './fonts.mjs';

const T = {
  fr: {
    title: 'Rapport d’export',
    summary: (n, t, s, i) => `${n} calques : ${t} texte(s) modifiable(s), ${s} forme(s) modifiable(s), ${i} calque(s) en image.`,
    files: 'Fichiers produits', layers: 'Calques', name: 'Calque', kind: 'Type', editable: 'Modifiable',
    yes: 'oui', no: 'non (image)', groupK: 'groupe', textK: 'texte', shapeK: 'forme', imageK: 'image', bgK: 'fond',
    reasons: { image: 'c’est une photo ou une image', effects: 'il a un effet (ombre, flou, masque…)', stroke: 'il a un contour', 'several-colours': 'il a plusieurs couleurs', gradient: 'il a un dégradé', transparency: 'une partie est transparente', complex: 'sa forme est trop complexe' },
    why: 'Pourquoi certains calques sont en image', fonts: 'Polices à installer',
    fontsIntro: 'Pour modifier les textes avec la bonne police, installe ces polices avant d’ouvrir le fichier :',
    nofonts: 'Aucun texte modifiable : rien à installer.',
    userFont: 'police que tu as fournie, installe le même fichier sur l’ordinateur qui ouvre le PSD',
    ps: 'Ouvrir dans Photoshop', psSteps: [
      'Installe d’abord les polices ci-dessus.',
      'Ouvre le fichier PSD. Si Photoshop affiche « Certains calques de texte doivent être mis à jour », clique sur **Mettre à jour**. C’est normal : Photoshop redessine le texte avec ses propres réglages, il peut bouger d’un ou deux pixels.',
      'Pour changer la couleur d’une forme : double-clique sur la vignette du calque.',
      'Photopea (gratuit, dans le navigateur) ouvre aussi ce fichier.',
    ],
    ai: 'Ouvrir dans Illustrator', aiSteps: [
      'Installe d’abord les polices ci-dessus.',
      'Ouvre le fichier SVG (Fichier > Ouvrir).',
      'Pour avoir un calque par élément : Fichier > Scripts > Autre script…, puis choisis `calques-illustrator.jsx`.',
      'Inkscape ouvre aussi ce SVG directement, avec les groupes nommés.',
    ],
    warnings: 'Remarques', hidden: '(masqué)',
  },
  en: {
    title: 'Export report',
    summary: (n, t, s, i) => `${n} layers: ${t} editable text layer(s), ${s} editable shape(s), ${i} image layer(s).`,
    files: 'Files', layers: 'Layers', name: 'Layer', kind: 'Type', editable: 'Editable',
    yes: 'yes', no: 'no (image)', groupK: 'group', textK: 'text', shapeK: 'shape', imageK: 'image', bgK: 'background',
    reasons: { image: 'it is a photo or bitmap', effects: 'it has an effect (shadow, blur, mask…)', stroke: 'it has a stroke', 'several-colours': 'it has several colours', gradient: 'it has a gradient', transparency: 'part of it is transparent', complex: 'its shape is too complex' },
    why: 'Why some layers are images', fonts: 'Fonts to install',
    fontsIntro: 'To edit the texts with the right font, install these fonts before opening the file:',
    nofonts: 'No editable text: nothing to install.',
    userFont: 'font you provided, install the same file on the computer that opens the PSD',
    ps: 'Open in Photoshop', psSteps: [
      'Install the fonts above first.',
      'Open the PSD. If Photoshop says “Some text layers need to be updated”, click **Update**. This is normal: Photoshop redraws the text with its own engine and it may move by a pixel or two.',
      'To change a shape colour: double-click the layer thumbnail.',
      'Photopea (free, in the browser) opens this file too.',
    ],
    ai: 'Open in Illustrator', aiSteps: [
      'Install the fonts above first.',
      'Open the SVG (File > Open).',
      'To get one layer per element: File > Scripts > Other Script…, then pick `calques-illustrator.jsx`.',
      'Inkscape opens this SVG directly too, with named groups.',
    ],
    warnings: 'Notes', hidden: '(hidden)',
  },
};

export function buildReport({ scene, stats = null, files, fontsList, warnings = [], lang = 'fr', name }) {
  const t = T[lang] || T.fr;
  const byPath = new Map((stats || []).map((s) => [String(s.path), s]));
  const layers = flattenLayers(scene.layers);
  const rows = [];
  let nText = 0, nShape = 0, nImage = 0;
  const ps = new Set();
  for (const l of layers) {
    const st = byPath.get(String(l.path));
    let kind = l.type, editable;
    if (l.type === 'group') { kind = t.groupK; editable = '—'; }
    else if (st) {
      if (st.kind === 'text') { kind = t.textK; editable = t.yes; nText++; if (l.text?.font?.postscript) ps.add(l.text.font.postscript); }
      else if (st.kind === 'shape') { kind = l.type === 'background' ? t.bgK : t.shapeK; editable = t.yes; nShape++; }
      else { kind = l.type === 'background' ? t.bgK : t[`${l.type}K`] || l.type; editable = `${t.no} : ${t.reasons[st.reason] || st.reason}`; nImage++; }
    } else {
      // Illustrator only: texts stay editable, everything else stays vector.
      if (l.type === 'text') { nText++; if (l.text?.font?.postscript) ps.add(l.text.font.postscript); }
      kind = t[`${l.type === 'background' ? 'bg' : l.type}K`] || l.type; editable = l.type === 'image' ? t.no : t.yes;
      if (l.type === 'image') nImage++; else if (l.type !== 'text') nShape++;
    }
    const indent = '&nbsp;&nbsp;'.repeat((Array.isArray(l.path) ? l.path.length : 1) - 1);
    rows.push(`| ${indent}${esc(l.name)}${l.hidden ? ' ' + t.hidden : ''} | ${kind} | ${editable} |`);
  }
  const fams = usedFamilies(fontsList, [...ps]);
  const out = [];
  out.push(`# ${t.title} : ${name}`, '', t.summary(layers.filter((l) => l.type !== 'group').length, nText, nShape, nImage), '');
  out.push(`## ${t.files}`, '', ...files.map((f) => `- \`${f}\``), '');
  out.push(`## ${t.fonts}`, '');
  if (fams.length) {
    out.push(t.fontsIntro, '');
    for (const f of fams) out.push(`- **${f.family}** (${f.faces.join(', ')}) : ${f.download || t.userFont}`);
  }
  else out.push(t.nofonts);
  out.push('');
  out.push(`## ${t.layers}`, '', `| ${t.name} | ${t.kind} | ${t.editable} |`, '|---|---|---|', ...rows, '');
  if (files.some((f) => f.endsWith('.psd'))) out.push(`## ${t.ps}`, '', ...t.psSteps.map((s, i) => `${i + 1}. ${s}`), '');
  if (files.some((f) => f.endsWith('.jsx'))) out.push(`## ${t.ai}`, '', ...t.aiSteps.map((s, i) => `${i + 1}. ${s}`), '');
  if (warnings.length) out.push(`## ${t.warnings}`, '', ...warnings.map((w) => `- ${w.message}`), '');
  return out.join('\n');
}

function esc(s) { return String(s).replace(/\|/g, '\\|'); }
