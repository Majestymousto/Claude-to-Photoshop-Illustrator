// Generates the 10 designs of the test corpus (cahier des charges §6.1) into examples/.
// The "photos" are small generated pictures (no third-party images), embedded as PNG.
import { writeFileSync, mkdirSync } from 'node:fs';
import { encodePng } from '../src/png.mjs';

mkdirSync('examples', { recursive: true });
const png = (w, h, f) => {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x / w, y / h); d.set([...c, 255], (y * w + x) * 4); }
  return 'data:image/png;base64,' + encodePng(w, h, d).toString('base64');
};
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
// Soft "photo": sky + hills + sun, procedurally drawn.
const paysage = png(240, 160, (u, v) => {
  const hill = 0.62 + 0.08 * Math.sin(u * 7) + 0.04 * Math.sin(u * 17 + 1);
  if (v > hill) return mix([46, 125, 50], [27, 67, 32], (v - hill) / (1 - hill));
  const sun = Math.hypot(u - 0.72, v - 0.3);
  if (sun < 0.09) return [253, 216, 53];
  return mix([129, 212, 250], [255, 224, 178], v / hill);
});
const plat = png(200, 200, (u, v) => {
  const r = Math.hypot(u - 0.5, v - 0.5);
  if (r < 0.28) return mix([230, 81, 0], [255, 167, 38], r / 0.28);
  if (r < 0.42) return [250, 250, 245];
  return mix([93, 64, 55], [62, 39, 35], v);
});
const portrait = png(160, 200, (u, v) => {
  const head = Math.hypot((u - 0.5) * 1.2, v - 0.38) < 0.2, body = v > 0.62 && Math.abs(u - 0.5) < 0.32 - (v - 0.62) * -0.3;
  if (head) return [255, 204, 170];
  if (body) return [33, 150, 243];
  return mix([236, 239, 241], [176, 190, 197], v);
});

const svg = (w, h, body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${defs ? `  <defs>${defs}</defs>\n` : ''}${body.trim()}\n</svg>\n`;
const L = (name, type, inner, extra = '') => `  <g data-layer="${name}" data-type="${type}"${extra}>${inner}</g>\n`;
const T = (x, y, size, text, { font = 'Montserrat', weight = 400, fill = '#FFFFFF', anchor = 'start', ls } = {}) =>
  `<text x="${x}" y="${y}" font-family="${font}"${weight !== 400 ? ` font-weight="${weight}"` : ''} font-size="${size}" fill="${fill}"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${ls ? ` letter-spacing="${ls}"` : ''}>${text}</text>`;
const lines = (x, y, size, dy, arr, opts) => T(x, y, size, arr.map((s, i) => `<tspan x="${x}" dy="${i ? dy : 0}">${s}</tspan>`).join(''), opts);

const designs = {
  // 1. Affiche promo — centred text, image
  '01-affiche-promo': svg(1080, 1350, `
${L('Fond', 'background', '<rect width="1080" height="1350" fill="#0E3B2E"/>')}${L('Photo produit', 'image', `<image href="${plat}" x="190" y="300" width="700" height="700"/>`)}${L('Titre', 'text', T(540, 180, 96, 'Promo de Noël', { weight: 800, anchor: 'middle' }))}${L('Sous-titre', 'text', T(540, 250, 40, 'Tous les plats à emporter', { fill: '#C8E6C9', anchor: 'middle' }))}${L('Bandeau', 'group', `
  ${L('Forme bandeau', 'shape', '<rect x="0" y="1100" width="1080" height="250" fill="#F2B705"/>')}  ${L('Prix', 'text', T(540, 1255, 110, '5 000 FCFA', { weight: 800, fill: '#0E3B2E', anchor: 'middle' }))}  `)}`),

  // 2. Publication carrée — groups
  '02-publication-groupes': svg(1080, 1080, `
${L('Fond', 'background', '<rect width="1080" height="1080" fill="#FFF8E1"/>')}${L('En-tête', 'group', `
  ${L('Pastille logo', 'shape', '<circle cx="110" cy="110" r="50" fill="#E65100"/>')}  ${L('Nom boutique', 'text', T(180, 128, 44, 'Chez Awa', { font: 'Poppins', weight: 700, fill: '#3E2723' }))}  `)}${L('Carte produit', 'group', `
  ${L('Cadre', 'shape', '<rect x="120" y="230" width="840" height="620" rx="40" fill="#FFFFFF"/>')}  ${L('Photo', 'image', `<image href="${plat}" x="340" y="270" width="400" height="400"/>`)}  ${L('Nom du plat', 'text', T(540, 750, 56, 'Thiéboudienne', { font: 'Poppins', weight: 600, fill: '#3E2723', anchor: 'middle' }))}  ${L('Prix', 'text', T(540, 815, 44, '3 500 FCFA', { font: 'Poppins', weight: 700, fill: '#E65100', anchor: 'middle' }))}  `)}${L('Pied', 'group', `
  ${L('Bouton', 'shape', '<rect x="340" y="920" width="400" height="90" rx="45" fill="#2E7D32"/>')}  ${L('Texte bouton', 'text', T(540, 978, 36, 'Commander', { font: 'Poppins', weight: 600, anchor: 'middle' }))}  `)}`),

  // 3. Story — multi-line text
  '03-story-multiligne': svg(1080, 1920, `
${L('Fond', 'background', '<rect width="1080" height="1920" fill="url(#degrade-story)"/>')}${L('Accroche', 'text', lines(540, 520, 110, 130, ['Nouvelle', 'collection', 'disponible'], { font: 'Bebas Neue', fill: '#FFFFFF', anchor: 'middle', ls: 4 }))}${L('Détails', 'text', lines(540, 1050, 48, 66, ['Livraison gratuite à Niamey', 'du 1er au 31 décembre', 'Paiement à la livraison'], { font: 'Lato', fill: '#FCE4EC', anchor: 'middle' }))}${L('Pastille', 'shape', '<circle cx="540" cy="1500" r="130" fill="#FFFFFF"/>')}${L('Remise', 'text', T(540, 1530, 90, '-30%', { font: 'Anton', fill: '#AD1457', anchor: 'middle' }))}${L('Lien', 'text', T(540, 1800, 40, 'Glisse vers le haut', { font: 'Lato', weight: 700, anchor: 'middle' }))}`,
    '<linearGradient id="degrade-story" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#AD1457"/><stop offset="1" stop-color="#4A148C"/></linearGradient>'),

  // 4. Miniature YouTube — shadows, gradient
  '04-miniature-youtube': svg(1280, 720, `
${L('Fond', 'background', '<rect width="1280" height="720" fill="url(#degrade-yt)"/>')}${L('Photo', 'image', `<image href="${portrait}" x="760" y="80" width="480" height="600"/>`, ' filter="url(#ombre)"')}${L('Titre', 'text', lines(60, 260, 120, 130, ['5 ASTUCES', 'PHOTOSHOP'], { font: 'Anton', fill: '#FFEB3B' }))}${L('Ombre du titre', 'shape', '<rect x="60" y="440" width="560" height="16" fill="#000000" opacity="0.4"/>', ' filter="url(#flou)"')}${L('Bandeau durée', 'shape', '<rect x="60" y="500" width="300" height="90" rx="12" fill="#D32F2F"/>')}${L('Durée', 'text', T(210, 563, 56, '10 MIN', { font: 'Oswald', weight: 700, anchor: 'middle' }))}`,
    '<linearGradient id="degrade-yt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0D47A1"/><stop offset="1" stop-color="#00BCD4"/></linearGradient><filter id="ombre" x="-10%" y="-10%" width="130%" height="130%"><feDropShadow dx="12" dy="12" stdDeviation="10" flood-opacity="0.5"/></filter><filter id="flou"><feGaussianBlur stdDeviation="6"/></filter>'),

  // 5. Carte de visite 85 × 55 mm à 300 ppp
  '05-carte-de-visite': svg(1004, 650, `
${L('Fond', 'background', '<rect width="1004" height="650" fill="#FAFAFA"/>')}${L('Bande', 'shape', '<rect x="0" y="0" width="60" height="650" fill="#1B5E20"/>')}${L('Nom', 'text', T(120, 200, 64, 'Aïcha Moussa', { font: 'Playfair Display', weight: 700, fill: '#1B5E20' }))}${L('Métier', 'text', T(120, 260, 34, 'Graphiste indépendante', { font: 'Lato', fill: '#555555' }))}${L('Coordonnées', 'text', lines(120, 440, 30, 44, ['+227 90 00 00 00', 'aicha@exemple.ne', 'Niamey, Niger'], { font: 'Lato', fill: '#333333' }))}${L('Logo', 'shape', '<circle cx="860" cy="150" r="70" fill="#1B5E20"/><circle cx="860" cy="150" r="40" fill="#FAFAFA"/>')}`),

  // 6. Bannière large — file size
  '06-banniere-large': svg(4000, 1000, `
${L('Fond', 'background', '<rect width="4000" height="1000" fill="url(#degrade-ban)"/>')}${L('Paysage', 'image', `<image href="${paysage}" x="2400" y="0" width="1600" height="1000" preserveAspectRatio="xMidYMid slice"/>`)}${L('Titre', 'text', T(200, 480, 220, 'Festival du fleuve', { font: 'DM Serif Display', fill: '#FFFFFF' }))}${L('Dates', 'text', T(210, 640, 90, '12 – 15 février · Niamey', { font: 'Montserrat', weight: 700, fill: '#FFE082' }))}${L('Vague', 'shape', '<path d="M0 880 C 600 800 1200 960 2000 880 S 3400 800 4000 880 L4000 1000 L0 1000 Z" fill="#01579B"/>')}`,
    '<linearGradient id="degrade-ban" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E65100"/><stop offset="0.6" stop-color="#F57C00"/><stop offset="1" stop-color="#FFB300"/></linearGradient>'),

  // 7. Menu — many texts
  '07-menu': svg(1240, 1754, `
${L('Fond', 'background', '<rect width="1240" height="1754" fill="#1C1C1C"/>')}${L('Titre', 'text', T(620, 200, 110, 'Menu', { font: 'Playfair Display', weight: 700, fill: '#D4AF37', anchor: 'middle' }))}${L('Filet', 'shape', '<rect x="420" y="250" width="400" height="4" fill="#D4AF37"/>')}${['Entrées', 'Plats', 'Desserts'].map((cat, ci) => {
    const y0 = 420 + ci * 430;
    const items = [[['Salade d’avocat', '2 000'], ['Nems maison', '2 500'], ['Soupe de poisson', '3 000']], [['Thiéboudienne', '3 500'], ['Poulet yassa', '3 000'], ['Brochettes', '4 000']], [['Thiakry', '1 500'], ['Salade de fruits', '1 500'], ['Beignets', '1 000']]][ci];
    return L(cat, 'group', `
  ${L(`Titre ${cat.toLowerCase()}`, 'text', T(160, y0, 60, cat, { font: 'Playfair Display', fill: '#D4AF37' }))}${items.map(([n, p], i) => `  ${L(n, 'text', T(160, y0 + 100 + i * 90, 44, n, { font: 'Lato', fill: '#EEEEEE' }))}  ${L(`Prix ${n}`, 'text', T(1080, y0 + 100 + i * 90, 44, `${p} F`, { font: 'Lato', weight: 700, fill: '#EEEEEE', anchor: 'end' }))}`).join('')}  `);
  }).join('')}${L('Pied de page', 'text', T(620, 1690, 32, 'Ouvert tous les jours de 11 h à 23 h', { font: 'Lato', fill: '#9E9E9E', anchor: 'middle' }))}`),

  // 8. Invitation — script fonts
  '08-invitation': svg(1500, 2100, `
${L('Fond', 'background', '<rect width="1500" height="2100" fill="#FDF6EC"/>')}${L('Cadre', 'shape', '<rect x="60" y="60" width="1380" height="1980" fill="none" stroke="#B8860B" stroke-width="6"/>')}${L('Invitation', 'text', T(750, 400, 90, 'Vous êtes invités', { font: 'Great Vibes', fill: '#8B6508', anchor: 'middle' }))}${L('Prénoms', 'text', T(750, 800, 170, 'Mariam &amp; Ibrahim', { font: 'Dancing Script', weight: 700, fill: '#5D4037', anchor: 'middle' }))}${L('Événement', 'text', T(750, 1000, 70, 'pour leur mariage', { font: 'Pacifico', fill: '#B8860B', anchor: 'middle' }))}${L('Infos', 'text', lines(750, 1400, 56, 80, ['Samedi 20 juin 2027 à 16 h', 'Salle des fêtes de Niamey'], { font: 'Lora', fill: '#3E2723', anchor: 'middle' }))}${L('Ornement', 'shape', '<path d="M550 1650 Q750 1550 950 1650 Q750 1600 550 1650 Z" fill="#B8860B"/>')}`),

  // 9. Logo simple — shapes
  '09-logo': svg(1000, 1000, `
${L('Fond', 'background', '<rect width="1000" height="1000" fill="#FFFFFF"/>')}${L('Symbole', 'group', `
  ${L('Hexagone', 'shape', '<polygon points="500,150 803,325 803,675 500,850 197,675 197,325" fill="#00695C"/>')}  ${L('Goutte', 'shape', '<path d="M500 300 C 600 450 650 520 650 580 A150 150 0 0 1 350 580 C 350 520 400 450 500 300 Z" fill="#80CBC4"/>')}  ${L('Reflet', 'shape', '<ellipse cx="450" cy="600" rx="35" ry="60" fill="#FFFFFF" opacity="0.7"/>')}  `)}${L('Nom', 'text', T(500, 960, 80, 'EAU VIVE', { font: 'Oswald', weight: 700, fill: '#00695C', anchor: 'middle', ls: 12 }))}`),

  // 10. Couverture d'ebook — clipped image
  '10-couverture-ebook': svg(1600, 2560, `
${L('Fond', 'background', '<rect width="1600" height="2560" fill="#263238"/>')}${L('Illustration', 'image', `<image href="${paysage}" x="0" y="0" width="1600" height="1500" preserveAspectRatio="xMidYMid slice" clip-path="url(#decoupe)"/>`)}${L('Titre', 'text', lines(800, 1750, 150, 170, ['Le Fleuve', 'et la Lune'], { font: 'Playfair Display', weight: 700, fill: '#FFFFFF', anchor: 'middle' }))}${L('Auteur', 'text', T(800, 2300, 70, 'Hadiza Abdou', { font: 'Montserrat', fill: '#B0BEC5', anchor: 'middle', ls: 6 }))}${L('Collection', 'text', T(800, 2450, 40, 'ROMAN', { font: 'Montserrat', weight: 700, fill: '#FFD54F', anchor: 'middle', ls: 14 }))}`,
    '<clipPath id="decoupe"><path d="M0 0 H1600 V1300 Q800 1560 0 1300 Z"/></clipPath>'),
};

for (const [name, content] of Object.entries(designs)) writeFileSync(`examples/${name}.svg`, content);
console.log(Object.keys(designs).length, 'designs écrits dans examples/');
