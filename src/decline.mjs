// One design → the same design laid out for other formats (portrait, story, landscape…).
//
// The design is recomposed, not cropped: backgrounds and photos are fitted to the new page, bands stay
// attached to their edge, and the content (titles, logo, cards) moves as rigid rows whose gaps are
// shared out again. Texts stay texts, so every variant exports to PSD, PDF and Illustrator.
import { XMLSerializer } from '@xmldom/xmldom';
import { parseXml, elementChildren, descendants, tag, parsePx, getHref, inheritedProp, ctmOf, SVG_NS } from './svg-utils.mjs';
import { parseSvg, isLayer } from './parse.mjs';
import { renderSvgText, isolateLayerSvg, cropToContent } from './render.mjs';

/** safe: px at the top and bottom that the apps cover with their own buttons. */
export const FORMATS = {
  portrait: { width: 1080, height: 1350, safe: [0, 0] },
  story: { width: 1080, height: 1920, safe: [270, 310] },
  paysage: { width: 1600, height: 900, safe: [0, 0] },
  carre: { width: 1080, height: 1080, safe: [0, 0] },
};
const FORMAT_ALIASES = { square: 'carre', 'carré': 'carre', landscape: 'paysage', vertical: 'story', statut: 'story', reel: 'story', reels: 'story' };
export const formatName = (v) => { const k = String(v).trim().toLowerCase(); return FORMATS[k] ? k : FORMAT_ALIASES[k] || null; };

/** Best format per network. "origine" = the design as it is. */
export const NETWORKS = {
  facebook: 'portrait', instagram: 'portrait', linkedin: 'portrait', x: 'paysage',
  whatsapp: 'origine', qwiper: 'origine', tiktok: 'story', story: 'story',
};
const NETWORK_ALIASES = { twitter: 'x', 'whatsapp channel': 'whatsapp', 'whatsapp-channel': 'whatsapp', stories: 'story' };
export const networkName = (v) => { const k = String(v).trim().toLowerCase(); return NETWORKS[k] ? k : NETWORK_ALIASES[k] || null; };

const ALIGN = { centre: 'xMidYMid', haut: 'xMidYMin', bas: 'xMidYMax', gauche: 'xMinYMid', droite: 'xMaxYMid', center: 'xMidYMid', top: 'xMidYMin', bottom: 'xMidYMax', left: 'xMinYMid', right: 'xMaxYMid' };
export const isCrop = (v) => v in ALIGN;

const r2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 });
const union = (a, b) => box(Math.min(a.x0, b.x0), Math.min(a.y0, b.y0), Math.max(a.x1, b.x1), Math.max(a.y1, b.y1));
const sum = (a) => a.reduce((s, v) => s + v, 0);

// ---------- reading the design ----------

/** Leaf layers in stacking order. A group that carries an effect (opacity is fine) moves as one block. */
function units(root) {
  const out = [];
  const walk = (parent) => {
    for (const el of elementChildren(parent)) {
      if (!isLayer(el)) continue;
      const group = el.getAttribute('data-type') === 'group';
      const tied = ['transform', 'clip-path', 'mask', 'filter'].some((a) => el.getAttribute(a)) || /clip-path|mask|filter|transform/.test(el.getAttribute('style') || '');
      if (group && !tied) walk(el); else out.push(el);
    }
  };
  walk(root);
  return out;
}

/** Position on the page and nature (photo or flat) of one layer, read from its pixels. */
function inspect(svgText, el, W, H) {
  const k = Math.min(1, 540 / Math.max(W, H));
  const r = renderSvgText(isolateLayerSvg(svgText, el), k);
  const c = cropToContent(r);
  if (!c) return null;
  const kx = r.width / W, ky = r.height / H;
  const b = box(c.left / kx, c.top / ky, c.right / kx, c.bottom / ky);
  const { width: cw, height: ch, data: d } = c.imageData, seen = new Set();
  let opaque = 0, inked = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 8) inked++;
    if (d[i + 3] > 250) { opaque++; seen.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4)); }
  }
  const n = d.length / 4, image = [el, ...descendants(el)].some((e) => tag(e) === 'image');
  // Colours of the last row, to carry a band further down.
  const foot = [0, 0.25, 0.5, 0.75, 1].map((t) => { const i = ((ch - 1) * cw + Math.round(t * (cw - 1))) * 4; return '#' + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join(''); });
  return { box: b, photo: image && opaque / n > 0.6, rich: image && seen.size > 60, solid: image ? opaque / n > 0.97 || inked / n > 0.97 : inked / n > 0.97, foot };
}

// ---------- placing layers ----------

const wrapTransform = (el, t) => { const old = el.getAttribute('transform'); el.setAttribute('transform', old ? `${t} ${old}` : t); };

/** Moves and scales a layer (page coordinates), whatever groups it sits in. Groups walked by units() carry no transform. */
function place(el, sx, sy, tx, ty) {
  if (Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4) { if (Math.abs(tx) > 0.005 || Math.abs(ty) > 0.005) wrapTransform(el, `translate(${r2(tx)} ${r2(ty)})`); return; }
  wrapTransform(el, `translate(${r2(tx)} ${r2(ty)}) scale(${Math.round(sx * 1e5) / 1e5}${sx === sy ? '' : ` ${Math.round(sy * 1e5) / 1e5}`})`);
}

/** The single <image> or <rect> of a layer when nothing (clip, transform, effect) depends on its position. */
function plain(el, name) {
  const all = [el, ...descendants(el)];
  const drawn = all.filter((e) => ['image', 'rect', 'path', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'use', 'text'].includes(tag(e)));
  if (drawn.length !== 1 || tag(drawn[0]) !== name) return null;
  if (all.some((e) => ['transform', 'clip-path', 'mask', 'filter'].some((a) => e.getAttribute(a)) || /clip-path|mask|filter|transform/.test(e.getAttribute('style') || ''))) return null;
  return drawn[0];
}
/** On whole pixels, rounded outwards: a photo and its fade that end mid-pixel leave a thin visible line. */
const setBox = (e, b) => {
  const x0 = Math.floor(r2(b.x0)), y0 = Math.floor(r2(b.y0)), x1 = Math.ceil(r2(b.x0 + b.w)), y1 = Math.ceil(r2(b.y0 + b.h));
  for (const [k, v] of [['x', x0], ['y', y0], ['width', x1 - x0], ['height', y1 - y0]]) e.setAttribute(k, String(v));
};

let clipId = 0;
/** Photo: fills its new frame without distortion. */
function placePhoto(root, el, from, to, crop) {
  const img = plain(el, 'image');
  if (img) { setBox(img, to); img.setAttribute('preserveAspectRatio', `${ALIGN[crop]} slice`); return; }
  // Clipped or transformed photo: the whole layer is enlarged to cover the frame, then clipped to it.
  const s = Math.max(to.w / from.w, to.h / from.h);
  const pos = { Min: 0, Mid: 0.5, Max: 1 };
  const [, ax, ay] = /x(Min|Mid|Max)Y(Min|Mid|Max)/.exec(ALIGN[crop]);
  const doc = el.ownerDocument;
  const inner = doc.createElementNS(SVG_NS, 'g');
  while (el.firstChild) inner.appendChild(el.firstChild);
  for (const a of ['transform', 'clip-path', 'mask', 'filter']) if (el.getAttribute(a)) { inner.setAttribute(a, el.getAttribute(a)); el.removeAttribute(a); }
  place(inner, s, s, to.x0 - from.x0 * s + (to.w - from.w * s) * pos[ax], to.y0 - from.y0 * s + (to.h - from.h * s) * pos[ay]);
  el.appendChild(inner);
  const id = `cadre-decline-${++clipId}`;
  const clip = doc.createElementNS(SVG_NS, 'clipPath');
  clip.setAttribute('id', id);
  const rect = doc.createElementNS(SVG_NS, 'rect');
  setBox(rect, to);
  clip.appendChild(rect);
  let defs = elementChildren(root).find((e) => tag(e) === 'defs');
  if (!defs) { defs = doc.createElementNS(SVG_NS, 'defs'); root.insertBefore(defs, root.firstChild); }
  defs.appendChild(clip);
  el.setAttribute('clip-path', `url(#${id})`);
}

/** Flat colour, gradient, fade: stretched to its new frame. */
function placeFlat(el, from, to) {
  const rect = plain(el, 'rect'), img = plain(el, 'image');
  if (rect && !rect.getAttribute('stroke')) { setBox(rect, to); return; }
  if (img) { setBox(img, to); img.setAttribute('preserveAspectRatio', 'none'); return; }
  const sx = to.w / from.w, sy = to.h / from.h;
  place(el, sx, sy, to.x0 - from.x0 * sx, to.y0 - from.y0 * sy);
}

// ---------- rows ----------

/** Content layers whose boxes share the same height range form one rigid row (text on its button, logo beside a title). */
function rowsOf(items) {
  const rows = [];
  for (const it of [...items].sort((a, b) => a.box.y0 - b.box.y0)) {
    const last = rows[rows.length - 1];
    if (last && it.box.y0 < last.box.y1 - 1) { last.items.push(it); last.box = union(last.box, it.box); } else rows.push({ items: [it], box: it.box });
  }
  return rows;
}

/** Side by side blocks of a band: same idea, along x. */
function columnsOf(items, gap) {
  const cols = [];
  for (const it of [...items].sort((a, b) => a.box.x0 - b.box.x0)) {
    const last = cols[cols.length - 1];
    if (last && it.box.x0 < last.box.x1 + gap) { last.items.push(it); last.box = union(last.box, it.box); } else cols.push({ items: [it], box: it.box });
  }
  return cols;
}

/** Content that runs off one side stays attached to it; the other pieces give the margins. */
function blockBox(items, W) {
  const inside = items.filter((it) => it.box.x0 > W * 0.012 && it.box.x1 < W * 0.988);
  const all = items.map((it) => it.box).reduce(union);
  return { all, own: inside.length ? inside.map((it) => it.box).reduce(union) : all, left: all.x0 <= W * 0.012, right: all.x1 >= W * 0.988 };
}

/** New left edge of a block: centred stays centred, else it keeps the margin of the side it leans on. */
function alignX(b, area, target, s) {
  const left = b.x0 - area.x0, right = area.x1 - b.x1, w = b.w * s;
  if (Math.abs(left - right) < area.w * 0.06) return target.x0 + (target.w - w) / 2;
  const room = Math.max(0, target.w - w);
  return left < right ? target.x0 + Math.min(left * s, room) : target.x1 - w - Math.min(right * s, room);
}

/**
 * Lays rows out in `target`. All rows share one horizontal move, so what was aligned stays aligned.
 * Small gaps keep their size (a subtitle stays under its title); the free height goes to the large
 * gaps and to the margins. small: what counts as a small gap, in px of the original design.
 */
function layRows(rows, area, target, s, small, balance, W) {
  const gaps = [rows[0].box.y0 - area.y0, ...rows.slice(1).map((r, i) => r.box.y0 - rows[i].box.y1), area.y1 - rows[rows.length - 1].box.y1].map((g) => Math.max(0, g));
  const base = gaps.map((g) => Math.min(g, small) * s);
  const extra = gaps.map((g) => Math.max(0, g - small));
  const last = gaps.length - 1;
  // Plain background and no large gap inside: the block is centred in the free height.
  if (balance && !extra.slice(1, last).some(Boolean)) { extra[0] = extra[last] = 1; base[0] = base[last] = Math.min(base[0], base[last]); }
  const free = target.h - sum(rows.map((r) => r.box.h * s)) - sum(base);
  const total = sum(extra);
  const share = free > 0
    ? (total > 0 ? extra.map((e) => (free * e) / total) : gaps.map((_, i) => (i === 0 || i === last ? free / 2 : 0)))
    : base.map((b) => (free * b) / Math.max(1, sum(base)));
  const { all, own, left, right } = blockBox(rows.flatMap((r) => r.items), W);
  const x = left === right ? alignX(own, area, target, s) - (own.x0 - all.x0) * s : left ? target.x0 : target.x1 - all.w * s;
  let y = target.y0;
  rows.forEach((row, i) => {
    y += base[i] + share[i];
    for (const it of row.items) place(it.el, s, s, x - all.x0 * s, y - row.box.y0 * s);
    y += row.box.h * s;
  });
}

/** Largest scale at which the rows fit, without letting the content take over the picture behind it. */
function rowScale(rows, area, target, small, { fill = 1.15, W = area.w } = {}) {
  const { own: all } = blockBox(rows.flatMap((r) => r.items), W);
  const h = sum(rows.map((r) => r.box.h));
  const gaps = sum(rows.slice(1).map((r, i) => clamp(r.box.y0 - rows[i].box.y1, 0, small))) + small;
  const side = clamp(Math.min(all.x0 - area.x0, area.x1 - all.x1), 0, area.w * 0.12);
  return Math.min(1.35, Math.max(target.w / area.w, (target.w - 2 * side) / all.w), target.h / (h + gaps), (fill * target.h) / area.h);
}

// ---------- the recomposition ----------

/**
 * Returns { svg, notes }. fmt: a key of FORMATS. crop: which part of a photo to keep.
 * Notes say what the layout had to do; checkLayout() and the legibility check judge the result.
 */
export function declineDesign(svgText, fmt, { crop = 'centre' } = {}) {
  const F = FORMATS[fmt];
  const { scene, doc, root } = parseSvg(svgText);
  const W = scene.width, H = scene.height, W2 = F.width, H2 = F.height;
  const notes = [];
  const [safeTop, safeBottom] = F.safe;

  const all = [];
  for (const el of units(root)) {
    const hidden = el.getAttribute('data-hidden') === 'true';
    const info = hidden ? null : inspect(svgText, el, W, H);
    if (!info) { place(el, W2 / W, W2 / W, 0, 0); continue; }
    all.push({ el, name: el.getAttribute('data-layer'), type: el.getAttribute('data-type'), ...info });
  }

  // 1. What each layer is for the page.
  const edge = Math.max(W, H) * 0.012;
  const wide = (b) => b.w >= W * 0.97;
  let bandTop = null, bandBottom = null;
  for (const it of all) {
    const b = it.box;
    it.at = { l: b.x0 <= edge, t: b.y0 <= edge, r: b.x1 >= W - edge, b: b.y1 >= H - edge };
    if (it.type === 'background') it.role = 'fond';
    else if (it.type === 'text') it.role = 'contenu';
    else if (wide(b) && b.h <= H * 0.3 && it.at.b && !it.rich) { it.role = 'bandeau-bas'; bandBottom = bandBottom === null ? b.y0 : Math.min(bandBottom, b.y0); }
    else if (wide(b) && b.h <= H * 0.3 && it.at.t && !it.rich) { it.role = 'bandeau-haut'; bandTop = Math.max(bandTop || 0, b.y1); }
  }
  const top = bandTop ?? 0, bottom = bandBottom ?? H;
  const texts = all.filter((it) => it.type === 'text');
  const holdsText = (b) => texts.some((t) => t.box.x0 >= b.x0 && t.box.x1 <= b.x1 && t.box.y0 >= b.y0 - 2 && t.box.y1 <= b.y1 + 2);
  for (const it of all) {
    if (it.role) continue;
    const b = it.box;
    const sides = [it.at.l, it.at.t, it.at.r, it.at.b].filter(Boolean).length;
    const touches = sides + (bandTop && Math.abs(b.y0 - top) <= edge ? 1 : 0) + (bandBottom && b.y1 >= bottom - edge ? 1 : 0);
    const full = b.w >= W * 0.85, tall = b.h >= (bottom - top) * 0.85;
    if (full && b.h >= H * 0.75) it.role = 'plein';
    else if (sides && b.w * b.h >= W * H * 0.05) {
      if (!it.photo && !full && !tall && holdsText(b)) it.role = 'contenu';
      else it.role = full || (it.solid && (it.photo ? touches >= 2 : tall)) ? 'panneau' : 'decor';
    } else it.role = 'contenu';
  }
  const inBand = (it, a, z) => it.role === 'contenu' && (it.box.y0 + it.box.y1) / 2 >= a && (it.box.y0 + it.box.y1) / 2 <= z;
  const topItems = bandTop ? all.filter((it) => inBand(it, 0, top)) : [];
  const bottomItems = bandBottom ? all.filter((it) => inBand(it, bottom, H)) : [];
  const content = all.filter((it) => it.role === 'contenu' && !topItems.includes(it) && !bottomItems.includes(it));

  // 2. Bands: height follows the page width, but never more than 17 % of a landscape page.
  const bandScale = (h) => (h ? Math.min(W2 / W, Math.max(H2 / H, 0.17 * H2 / h)) : 1);
  const sTop = bandScale(top), sBottom = bandScale(H - bottom);
  const top2 = bandTop ? top * sTop + safeTop : 0;
  const bottom2 = bandBottom ? H2 - (H - bottom) * sBottom - safeBottom : H2;
  const mapX = (x) => (x * W2) / W;
  const mapY = (y) => (y <= top ? (top ? (y * top2) / top : 0) : y >= bottom ? bottom2 + ((y - bottom) * (H2 - bottom2)) / Math.max(1, H - bottom) : top2 + ((y - top) * (bottom2 - top2)) / (bottom - top));

  // 3. A photo that fills one side of a wide-ish design goes on top of a tall one.
  const photos = all.filter((it) => it.photo && it.role === 'panneau');
  const crosses = (p) => all.some((it) => it !== p && it.role !== 'fond' && !it.role.startsWith('bandeau') && it.box.y1 > top && it.box.y0 < bottom
    && Math.min(it.box.x1, p.box.x1) - Math.max(it.box.x0, p.box.x0) > W * 0.03);
  const side = photos.filter((it) => !crosses(it)).find((it) => it.box.h >= (bottom - top) * 0.85 && it.box.w <= W * 0.7 && it.box.w >= W * 0.3);
  const area = box(0, top, W, bottom);
  if (side) { if (side.box.x0 <= edge) area.x0 = side.box.x1; else area.x1 = side.box.x0; area.w = area.x1 - area.x0; }
  const restack = side && H2 / W2 >= 1.6 && W2 / W <= 1.2;
  const target = box(mapX(area.x0), bandTop ? top2 : safeTop, mapX(area.x1), bandBottom ? bottom2 : H2 - safeBottom);
  let sideBox = null;
  if (restack) {
    const y = Math.round(top2 + (bottom2 - top2) * 0.48);
    sideBox = box(0, bandTop ? top2 : 0, W2, y);
    Object.assign(target, box(0, y, W2, target.y1));
    notes.push({ code: 'PHOTO_ON_TOP', layer: side.name });
  }

  // 4. Backgrounds, photos and bands.
  for (const it of all) {
    if (it.role === 'contenu') continue;
    const b = it.box;
    if (it.role === 'decor') {
      // Cut-out shape or ornament attached to an edge: keeps its proportions and its edge.
      const nearBottom = it.at.b && bandBottom;
      const s = nearBottom ? sBottom : Math.min(W2 / W, (bottom2 - top2) / (bottom - top), 1.35);
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      const tx = it.at.r && !it.at.l ? W2 - W * s : it.at.l && !it.at.r ? 0 : mapX(cx) - cx * s;
      const ty = it.at.t && !nearBottom ? 0 : nearBottom ? bottom2 - bottom * s : it.at.b ? H2 - H * s : mapY(cy) - cy * s;
      place(it.el, s, s, tx, ty);
      continue;
    }
    if (it.role === 'bandeau-bas' && safeBottom) {
      // The band keeps its shape; a rectangle in the colours of its last row carries it down to the edge.
      const s = sBottom, ty = bottom2 - bottom * s, make = (n) => root.ownerDocument.createElementNS(SVG_NS, n);
      const inner = make('g'), rect = make('rect');
      while (it.el.firstChild) inner.appendChild(it.el.firstChild);
      place(inner, W2 / W, s, 0, ty);
      setBox(rect, box(0, H * s + ty - 2, W2, H2));
      if (new Set(it.foot).size === 1) rect.setAttribute('fill', it.foot[0]);
      else {
        const grad = make('linearGradient');
        grad.setAttribute('id', `pied-decline-${++clipId}`);
        it.foot.forEach((c, i) => { const st = make('stop'); st.setAttribute('offset', String(i / 4)); st.setAttribute('stop-color', c); grad.appendChild(st); });
        it.el.appendChild(make('defs')).appendChild(grad);
        rect.setAttribute('fill', `url(#pied-decline-${clipId})`);
      }
      it.el.appendChild(inner); it.el.appendChild(rect);
      continue;
    }
    let to = it.role === 'fond' ? box(0, 0, W2, H2) : box(mapX(b.x0), mapY(b.y0), mapX(b.x1), mapY(b.y1));
    if (it === side && sideBox) to = sideBox;
    else if (restack && it.role === 'panneau' && !it.photo && Math.abs(b.w - area.w) < W * 0.05) to = box(0, sideBox.y1, W2, bottom2);
    else if (it.role === 'plein' && !it.photo) {
      // A frame keeps the same margin on every side.
      const m = Math.min(W2 / W, H2 / H);
      to = box(b.x0 <= edge ? 0 : b.x0 * m, b.y0 <= edge ? 0 : Math.max(b.y0 * m, 0), b.x1 >= W - edge ? W2 : W2 - (W - b.x1) * m, b.y1 >= H - edge ? H2 : mapY(b.y1));
    }
    // A picture that ends under a curved band keeps ending under it.
    if (it !== side && bandBottom && b.y1 >= bottom - 2 && b.y1 < H - edge && ['plein', 'panneau'].includes(it.role)) to = box(to.x0, to.y0, to.x1, bottom2 + (b.y1 - bottom) * sBottom);
    if (it.photo && !it.role.startsWith('bandeau')) { placePhoto(root, it.el, b, to, crop); } else placeFlat(it.el, b, to);
  }
  const layBand = (items, from, to, s, offset) => {
    for (const col of columnsOf(items, W * 0.02)) {
      const x = alignX(col.box, box(0, 0, W, 1), box(0, 0, W2, 1), s);
      for (const it of col.items) place(it.el, s, s, x - col.box.x0 * s, to + offset - from * s);
    }
  };
  if (topItems.length) layBand(topItems, 0, 0, sTop, safeTop);
  if (bottomItems.length) layBand(bottomItems, bottom, bottom2, sBottom, 0);

  // 5. Content.
  if (content.length) {
    const rows = rowsOf(content), small = H * 0.06;
    const cover = all.some((it) => it.photo && ['plein', 'panneau', 'decor'].includes(it.role));
    const hasPhoto = (r) => r.items.some((it) => it.photo && it.box.w * it.box.h >= W * H * 0.05);
    const pics = rows.filter(hasPhoto), words = rows.filter((r) => !hasPhoto(r));
    if (!cover && pics.length && words.length && W2 / H2 >= 1.4 && W / H < 1.4) {
      // Landscape: pictures on one side, words on the other.
      const mid = W2 * 0.52;
      const lay = (list, t) => {
        const a = box(Math.min(...list.map((r) => r.box.x0)), list[0].box.y0, Math.max(...list.map((r) => r.box.x1)), list[list.length - 1].box.y1);
        const pad = Math.min(W2, H2) * 0.06, inner = box(t.x0 + pad, t.y0 + pad, t.x1 - pad, t.y1 - pad);
        layRows(list, a, inner, rowScale(list, a, inner, small, { fill: 9, W }), small, true, W);
      };
      lay(pics, box(0, target.y0, mid, target.y1));
      lay(words, box(mid, target.y0, W2, target.y1));
      notes.push({ code: 'TWO_COLUMNS' });
    } else {
      layRows(rows, area, target, rowScale(rows, area, target, small, { fill: restack ? 9 : 1.15, W }), small, !cover || Boolean(side), W);
    }
  }

  root.setAttribute('width', String(W2));
  root.setAttribute('height', String(H2));
  root.setAttribute('viewBox', `0 0 ${W2} ${H2}`);
  root.removeAttribute('data-dpi');
  return { svg: new XMLSerializer().serializeToString(doc), notes };
}

/** A flat picture (PNG, JPEG) has no layers to move: it is placed whole on a blurred copy of itself. */
export function framePicture(bytes, info, fmt) {
  const F = FORMATS[fmt], [t, b] = F.safe;
  const href = `data:${info.type === 'png' ? 'image/png' : 'image/jpeg'};base64,${Buffer.from(bytes).toString('base64')}`;
  const s = Math.min(F.width / info.width, (F.height - t - b) / info.height);
  const w = info.width * s, h = info.height * s, m = 60;
  const x = (F.width - w) / 2, y = clamp((F.height - h) / 2, t, F.height - b - h);
  return `<svg xmlns="${SVG_NS}" width="${F.width}" height="${F.height}" viewBox="0 0 ${F.width} ${F.height}">
<defs><filter id="flou" x="0" y="0" width="1" height="1"><feGaussianBlur stdDeviation="36"/></filter></defs>
<g data-layer="Fond" data-type="background"><rect width="${F.width}" height="${F.height}" fill="#808080"/></g>
<g data-layer="Fond flou" data-type="image" filter="url(#flou)"><image x="${-m}" y="${-m}" width="${F.width + 2 * m}" height="${F.height + 2 * m}" preserveAspectRatio="xMidYMid slice" href="${href}"/></g>
<g data-layer="Visuel" data-type="image"><image x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" href="${href}"/></g>
</svg>`;
}

// ---------- control ----------

/** What a person should look at: text off the page, under the app's buttons, too small, or over another text. */
export function checkLayout(svgText, fmt) {
  const F = FORMATS[fmt];
  const { root } = parseSvg(svgText);
  const notes = [], texts = [];
  for (const el of units(root)) {
    if (el.getAttribute('data-hidden') === 'true') continue;
    const isText = el.getAttribute('data-type') === 'text', logo = /logo/i.test(el.getAttribute('data-layer'));
    if (!isText && !logo) continue;
    const name = el.getAttribute('data-layer');
    // Room around the page, to see what sticks out.
    const pad = 200, { root: r0, doc: d0 } = parseXml(isolateLayerSvg(svgText, el));
    r0.setAttribute('width', String(F.width + 2 * pad)); r0.setAttribute('height', String(F.height + 2 * pad));
    r0.setAttribute('viewBox', `${-pad} ${-pad} ${F.width + 2 * pad} ${F.height + 2 * pad}`);
    const c = cropToContent(renderSvgText(new XMLSerializer().serializeToString(d0), 0.5));
    if (!c) { notes.push({ code: 'LAYER_OUT', layer: name }); continue; }
    const b = box(c.left * 2 - pad, c.top * 2 - pad, c.right * 2 - pad, c.bottom * 2 - pad);
    if (b.x0 < -2 || b.y0 < -2 || b.x1 > F.width + 2 || b.y1 > F.height + 2) notes.push({ code: 'LAYER_OUT', layer: name });
    else if (b.y0 < F.safe[0] - 4 || b.y1 > F.height - F.safe[1] + 4) notes.push({ code: 'UNSAFE_ZONE', layer: name });
    if (isText) {
      const t = descendants(el).find((e) => tag(e) === 'text');
      const m = t && ctmOf(t);
      const px = (parsePx(inheritedProp(t, 'font-size')) || 16) * Math.hypot(m[2], m[3]);
      const share = px / F.width, chars = (t.textContent || '').trim().length;
      if (share < 0.0135 && chars > 2) notes.push({ code: 'TEXT_SMALL', layer: name, size: Math.round(px) });
      texts.push({ name, b });
    }
  }
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i].b, b = texts[j].b;
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (ox > 4 && oy > 4 && ox * oy > 0.05 * Math.min(a.w * a.h, b.w * b.h)) notes.push({ code: 'TEXT_OVERLAP', layer: texts[i].name, other: texts[j].name });
  }
  return notes;
}
