// Reverse direction from a PDF: a native PDF already holds its texts, fonts, sizes and positions.
// We read them with PDFium (WebAssembly, no native module) instead of guessing from an image,
// and write an SVG that follows the convention, ready to edit and export again.
//  - text: one <text> per line run (same baseline, font, size and colour; columns kept apart)
//  - fonts: subset prefix removed (ABCDEF+Inter-SemiBold → Inter-SemiBold), mapped to an embedded font
//  - spacing: kerning on/off and letter-spacing chosen so the width matches the PDF
//  - flat fills → editable shapes; straight strokes → filled rectangles (a stroked shape would become pixels)
//  - images → embedded PNG; gradients and other complex objects → image cut from the page render
import { init } from '@embedpdf/pdfium';
import { encodePng } from './png.mjs';
import { mapFont } from './import-psd.mjs';
import { renderSvgText } from './render.mjs';

let pdfium = null;

/** Loads the PDFium WebAssembly module once. */
export async function initPdfium(wasmBinary) {
  if (pdfium) return pdfium;
  const P = await init({ wasmBinary });
  P.PDFiumExt_Init();
  pdfium = P;
  return P;
}

export class PdfImportError extends Error {
  constructor(code, detail) { super(code); this.code = code; this.detail = detail; }
}

const OBJ = { TEXT: 1, PATH: 2, IMAGE: 3, SHADING: 4, FORM: 5 };
const SEG = { LINETO: 0, BEZIERTO: 1, MOVETO: 2 };

/**
 * @param {Uint8Array} bytes PDF file
 * @param {{ fontsList: object[], page?: number, dpi?: number }} opts page is 1-based; dpi 72 = 1 px per point
 */
export function importPdf(bytes, { fontsList, page: pageNumber = 1, dpi = 72 } = {}) {
  const P = pdfium;
  if (!P) throw new Error('initPdfium() was not called');
  const M = P.pdfium;
  const mem = new Heap(M);
  const dataPtr = mem.bytes(bytes);
  const doc = P.FPDF_LoadMemDocument(dataPtr, bytes.length, '');
  if (!doc) {
    const err = P.FPDF_GetLastError();
    mem.freeAll();
    throw new PdfImportError(err === 4 ? 'PDF_PASSWORD' : err === 5 ? 'PDF_SECURITY' : 'PDF_UNREADABLE');
  }
  const pageCount = P.FPDF_GetPageCount(doc);
  if (!(pageNumber >= 1 && pageNumber <= pageCount)) {
    P.FPDF_CloseDocument(doc); mem.freeAll();
    throw new PdfImportError('PDF_PAGE_RANGE', { page: pageNumber, pages: pageCount });
  }
  const page = P.FPDF_LoadPage(doc, pageNumber - 1);
  const scale = dpi / 72;
  const rotation = P.FPDFPage_GetRotation(page);
  const wPt = P.FPDF_GetPageWidthF(page), hPt = P.FPDF_GetPageHeightF(page); // CropBox, rotation applied
  const W = Math.max(1, Math.round(wPt * scale)), H = Math.max(1, Math.round(hPt * scale));
  const toDev = pageToDeviceMatrix(P, mem, page, W, H);
  const dev = (x, y) => [toDev[0] * x + toDev[2] * y + toDev[4], toDev[1] * x + toDev[3] * y + toDev[5]];

  // Page render: the reference image ("original") and the source for parts we keep as pixels.
  const original = renderPage(P, M, page, W, H);

  const notes = [];
  const layers = []; // { z, kind, name?, svg, summary }
  const note = (code, detail, layer = '—') => notes.push({ layer, code, ...(detail ? { detail } : {}) });

  // ---------- page objects (stacking order) ----------
  const objIndex = new Map();
  const counters = { aplat: 0, forme: 0, filet: 0, trait: 0, image: 0, degrade: 0 };
  let z = 0;
  const walk = (obj, parentMatrix) => {
    const myZ = z++;
    const type = P.FPDFPageObj_GetType(obj);
    const m = mul(objMatrix(P, mem, obj), parentMatrix);
    objIndex.set(obj, myZ);
    if (type === OBJ.FORM) {
      const n = P.FPDFFormObj_CountObjects(obj);
      for (let i = 0; i < n; i++) walk(P.FPDFFormObj_GetObject(obj, i), m);
      return;
    }
    if (type === OBJ.TEXT) return; // texts come from the text page below, with their z
    if (type === OBJ.PATH) { const l = pathLayer(P, mem, obj, m, dev, scale, counters, W, H); if (l) layers.push({ z: myZ, ...l }); return; }
    if (type === OBJ.IMAGE) {
      const box = deviceBox(P, mem, obj, parentMatrix, dev, W, H);
      if (!box) return;
      // Native resolution: render the image object with a matrix of its own pixel size, then put the matrix back.
      // Rotated page, rotated or flipped image: cut it from the page render instead.
      const bmp = rotation ? 0 : nativeImageBitmap(P, mem, doc, page, obj);
      let png = bmp ? bitmapToPng(P, M, bmp) : null;
      if (bmp) P.FPDFBitmap_Destroy(bmp);
      // A native image keeps its exact place and size; a piece cut from the render keeps the pixel grid.
      const place = png ? deviceBox(P, mem, obj, parentMatrix, dev, W, H, true) : box;
      if (!png) png = cropPng(original, box);
      counters.image++;
      layers.push({ z: myZ, kind: 'image', name: `Image ${counters.image}`, svg: imageSvg(png, place), box, reason: 'pixels' });
      return;
    }
    // Shading (gradient) or anything else: keep the look, as pixels cut from the page render.
    const box = deviceBox(P, mem, obj, parentMatrix, dev, W, H);
    if (!box) return;
    counters.degrade++;
    const name = type === OBJ.SHADING ? `Dégradé ${counters.degrade}` : `Élément ${counters.degrade}`;
    layers.push({ z: myZ, kind: 'image', name, svg: imageSvg(cropPng(original, box), box), box, reason: 'gradient' });
    note('GRADIENT_AS_IMAGE', null, name);
  };
  const nObj = P.FPDFPage_CountObjects(page);
  for (let i = 0; i < nObj; i++) walk(P.FPDFPage_GetObject(page, i), [1, 0, 0, 1, 0, 0]);

  // ---------- text ----------
  const textPage = P.FPDFText_LoadPage(page);
  const runs = readRuns(P, mem, textPage, dev, scale, objIndex);
  P.FPDFText_ClosePage(textPage);
  const realText = runs.some((r) => r.text.trim());
  const imageArea = layers.filter((l) => l.kind === 'image' && l.box).reduce((s, l) => s + l.box.w * l.box.h, 0);
  const scanned = !realText && imageArea >= 0.5 * W * H;

  const used = new Set();
  const uniq = (raw) => {
    let base = String(raw).replace(/\s+/g, ' ').trim().slice(0, 40) || 'Calque';
    let n = base, i = 2;
    while (used.has(n.toLowerCase())) n = `${base} ${i++}`;
    used.add(n.toLowerCase());
    return n;
  };

  let unreadable = 0;
  for (const r of runs) {
    if (!r.text.trim()) continue;
    if (r.unicodeError) {
      unreadable++;
      const box = clampBox(r.ink, W, H);
      if (box) layers.push({ z: r.z, kind: 'image', name: `Texte illisible ${unreadable}`, svg: imageSvg(cropPng(original, box), box), reason: 'text-unsupported' });
      note('TEXT_NO_UNICODE', null, `Texte illisible ${unreadable}`);
      continue;
    }
    const ps = stripSubset(r.font);
    const font = mapFont(ps, fontsList, lookAlikeDefault(ps), r.weight);
    const weight = font.weight;
    const t = { ...r, ps, family: font.family, weight, italic: font.style === 'italic' || /italic|oblique/i.test(ps) };
    const measured = !t.angle ? inkFromRender(original, r.ink) : null;
    if (measured != null) t.inkLen = measured;
    const spacing = fitSpacing(t);
    const name = r.text.trim();
    layers.push({ z: r.z, kind: 'text', name, text: t, spacing, fontReplaced: font.replaced ? `${font.family} ${weight}` : null });
  }

  // ---------- SVG ----------
  layers.sort((a, b) => a.z - b.z);
  const summary = [];
  const body = [];
  // Background: the first object if it is a flat fill covering the page, else a white page.
  const first = layers[0];
  if (first && first.kind === 'shape' && first.coversPage && first.fillOnly) {
    first.forceBackground = true;
  } else {
    const n = uniq('Fond');
    body.push(`<g data-layer="${xml(n)}" data-type="background"><rect width="${W}" height="${H}" fill="#FFFFFF"/></g>`);
    summary.push({ name: n, depth: 0, kind: 'shape', background: true, added: true, addedWhite: true });
  }
  for (const l of layers) {
    const name = uniq(l.forceBackground ? 'Fond' : l.name);
    if (l.kind === 'text') {
      if (l.fontReplaced) note('FONT_REPLACED', { from: l.text.ps || '?', to: l.fontReplaced }, name);
      body.push(`<g data-layer="${xml(name)}" data-type="text">${textSvg(l.text, l.spacing)}</g>`);
      summary.push({ name, depth: 0, kind: 'text' });
    } else if (l.kind === 'shape') {
      const type = l.forceBackground ? 'background' : 'shape';
      body.push(`<g data-layer="${xml(name)}" data-type="${type}">${l.forceBackground ? l.svgBackground : l.svg}</g>`);
      summary.push({ name, depth: 0, kind: 'shape', ...(l.forceBackground ? { background: true } : {}) });
      if (l.strokeKept) note('STROKE_AS_IMAGE', null, name);
    } else {
      body.push(`<g data-layer="${xml(name)}" data-type="image">${l.svg}</g>`);
      summary.push({ name, depth: 0, kind: 'image', reason: l.reason });
    }
  }
  // data-dpi keeps the real size of the page (exporting this SVG to PDF gives the same page size).
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-dpi="${round(dpi, 3)}">\n${body.join('\n')}\n</svg>\n`;

  P.FPDF_ClosePage(page);
  P.FPDF_CloseDocument(doc);
  mem.freeAll();
  return {
    svg: scanned ? null : svg, width: W, height: H, scanned, pageCount, page: pageNumber,
    composite: encodePng(W, H, original.pixels), compositePixels: original.pixels,
    notes, layers: scanned ? [] : summary,
  };
}

// ---------- spacing ----------
/** Chooses kerning on/off, then letter-spacing if needed, so the ink width matches the PDF (±1 px). */
function fitSpacing(t) {
  const target = t.inkLen;
  const chars = [...t.text].length;
  if (!(target > 0) || chars < 2) return { kerning: 'auto', letterSpacing: 0 };
  const measure = (kerning, ls) => inkWidth(t, kerning, ls);
  // For each kerning mode: width without spacing, then the letter-spacing that closes the gap.
  const fit = (kerning) => {
    const w0 = measure(kerning, 0);
    let best = { kerning, letterSpacing: 0, measured: w0, err: Math.abs(w0 - target) };
    if (best.err > 1) {
      const raw = (target - w0) / (chars - 1);
      // A round value (0.5 px steps) if it fits as well: letter-spacing="4" rather than 3.952.
      for (const ls of [Math.round(raw * 2) / 2, round(raw, 3)]) {
        if (!ls) continue;
        const w = measure(kerning, ls), err = Math.abs(w - target);
        if (err < best.err - 1e-9 && (err <= 1 || err < best.err)) { best = { kerning, letterSpacing: ls, measured: w, err }; if (err <= 1) break; }
      }
    }
    return best;
  };
  const auto = fit('auto');
  if (auto.err <= 1 && !auto.letterSpacing) return { ...auto, target };
  const none = fit('none');
  // Prefer the default (kerning on) unless turning it off is clearly closer.
  const pick = none.err + 0.75 < auto.err || (none.err <= 1 && auto.err > 1) || (none.err <= 1 && !none.letterSpacing && auto.letterSpacing) ? none : auto;
  return { kerning: pick.kerning, letterSpacing: pick.letterSpacing, measured: pick.measured, target };
}

function inkWidth(t, kerning, ls) {
  const size = t.sizePx;
  const w = Math.ceil(t.inkLen + 6 * size + 20), h = Math.ceil(3 * size + 10);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${textSvg({ ...t, x: 2 * size, y: 2 * size, angle: 0 }, { kerning, letterSpacing: ls })}</svg>`;
  const { width, height, pixels } = renderSvgText(svg, 1);
  let l = width, r = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (pixels[(y * width + x) * 4 + 3] > 127) { if (x < l) l = x; if (x > r) r = x; }
  return r >= l ? r - l : 0;
}

function textSvg(t, spacing) {
  const attrs = [
    `x="${round(t.x)}"`, `y="${round(t.y)}"`, `font-family="${xml(t.family)}"`, `font-size="${snapSize(t.sizePx)}"`,
    ...(t.weight !== 400 ? [`font-weight="${t.weight}"`] : []),
    ...(t.italic ? ['font-style="italic"'] : []),
    `fill="${t.color}"`,
    ...(spacing.letterSpacing ? [`letter-spacing="${spacing.letterSpacing}"`] : []),
    ...(spacing.kerning === 'none' ? ['font-kerning="none"'] : []),
    ...(t.angle && Math.abs(t.angle) > 0.5 ? [`transform="rotate(${round(t.angle, 3)} ${round(t.x)} ${round(t.y)})"`] : []),
  ];
  return `<text ${attrs.join(' ')}>${xml(t.text.trim())}</text>`;
}

/** Ink width of a horizontal text in the page render, measured like the preview: half-contrast pixels, right − left. */
function inkFromRender(img, ink) {
  const x0 = Math.max(0, Math.floor(ink.left) - 2), x1 = Math.min(img.width - 1, Math.ceil(ink.right) + 2);
  const y0 = Math.max(0, Math.floor(ink.top) - 1), y1 = Math.min(img.height - 1, Math.ceil(ink.bottom) + 1);
  if (x1 <= x0 || y1 <= y0) return null;
  const px = img.pixels, W = img.width;
  const lum = (x, y) => { const i = (y * W + x) * 4; return 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; };
  // background: the most common luminance on the box border
  const hist = new Map();
  for (let x = x0; x <= x1; x++) for (const y of [y0, y1]) { const v = Math.round(lum(x, y) / 4); hist.set(v, (hist.get(v) || 0) + 1); }
  const bg = 4 * [...hist.entries()].sort((a, b) => b[1] - a[1])[0][0];
  let maxC = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) maxC = Math.max(maxC, Math.abs(lum(x, y) - bg));
  if (maxC < 40) return null;
  let l = Infinity, r = -1;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (Math.abs(lum(x, y) - bg) > maxC / 2) { if (x < l) l = x; if (x > r) r = x; }
  return r > l ? r - l : null;
}

// ---------- text runs ----------
function readRuns(P, mem, tp, dev, scale, objIndex) {
  const n = P.FPDFText_CountChars(tp);
  const d4 = mem.alloc(32), mx = mem.alloc(24), u = mem.alloc(16), nameBuf = mem.alloc(256), flags = mem.alloc(4);
  const runs = [];
  let cur = null;
  const close = () => { if (cur && cur.chars.length) runs.push(finishRun(cur)); cur = null; };
  for (let i = 0; i < n; i++) {
    const code = P.FPDFText_GetUnicode(tp, i);
    const generated = P.FPDFText_IsGenerated(tp, i) === 1;
    if (code === 0x0d || code === 0x0a || code === 0x02) { close(); continue; }
    const ch = String.fromCodePoint(code || 0xfffd);
    P.FPDFText_GetCharOrigin(tp, i, d4, d4 + 8);
    const [ox, oy] = dev(mem.f64(d4), mem.f64(d4 + 8));
    let box = null;
    if (!generated && P.FPDFText_GetCharBox(tp, i, d4, d4 + 8, d4 + 16, d4 + 24)) {
      const l = mem.f64(d4), r = mem.f64(d4 + 8), b = mem.f64(d4 + 16), t = mem.f64(d4 + 24);
      const pts = [dev(l, b), dev(r, b), dev(l, t), dev(r, t)];
      box = { left: Math.min(...pts.map((p) => p[0])), right: Math.max(...pts.map((p) => p[0])), top: Math.min(...pts.map((p) => p[1])), bottom: Math.max(...pts.map((p) => p[1])) };
      if (box.right - box.left < 0.01) box = null; // spaces
    }
    // Font size in page points: the size set by Tf, times the scale of the text matrix and of the CTM.
    let mscale = 1;
    if (P.FPDFText_GetMatrix(tp, i, mx)) { const c = mem.f32(mx + 8), d = mem.f32(mx + 12); const h = Math.hypot(c, d); if (h > 1e-6) mscale = h; }
    const size = P.FPDFText_GetFontSize(tp, i) * mscale;
    const len = P.FPDFText_GetFontInfo(tp, i, nameBuf, 256, flags);
    const font = len > 1 ? mem.utf8(nameBuf, len - 1) : '';
    P.FPDFText_GetFillColor(tp, i, u, u + 4, u + 8, u + 12);
    const color = hex({ r: mem.u32(u), g: mem.u32(u + 4), b: mem.u32(u + 8) });
    const weight = P.FPDFText_GetFontWeight(tp, i);
    const err = P.FPDFText_HasUnicodeMapError(tp, i) === 1 || code === 0 || code === 0xfffd;
    const obj = P.FPDFText_GetTextObject(tp, i);
    const zz = objIndex.get(obj) ?? 1e9;
    const sizePx = size * scale;
    // Writing direction of this char on the device (page rotation and text matrix applied).
    let cdir = [1, 0];
    if (P.FPDFText_GetMatrix(tp, i, mx)) {
      const a = mem.f32(mx), b = mem.f32(mx + 4);
      const [x0, y0] = dev(0, 0), [x1, y1] = dev(a, b);
      const L = Math.hypot(x1 - x0, y1 - y0);
      if (L > 1e-6) cdir = [(x1 - x0) / L, (y1 - y0) / L];
    }
    if (cur) {
      const last = cur.chars[cur.chars.length - 1];
      const dx = ox - last.ox, dy = oy - last.oy;
      const along = cur.dir ? dx * cur.dir[0] + dy * cur.dir[1] : dx;
      const across = cur.dir ? -dx * cur.dir[1] + dy * cur.dir[0] : dy;
      const sameStyle = cur.font === font && Math.abs(cur.sizePx - sizePx) < 0.05 && cur.color === color;
      const gapTooBig = box && cur.lastBox && along > 0 && gapAlong(cur.lastBox, box, cur.dir) > 1.2 * sizePx;
      if (!sameStyle || Math.abs(across) > 0.3 * sizePx || along < -0.5 * sizePx || gapTooBig) close();
    }
    if (!cur) cur = { chars: [], font, sizePx, color, weight, z: zz, err: false, dir: cdir, lastBox: null };
    cur.chars.push({ ch, ox, oy, box });
    if (box) cur.lastBox = box;
    if (err && !generated) cur.err = true;
    cur.z = Math.min(cur.z, zz);
  }
  close();
  return runs;
}

function gapAlong(a, b, dir) {
  // distance between the end of box a and the start of box b along the writing direction
  const proj = (bx, f) => { const xs = [bx.left, bx.right], ys = [bx.top, bx.bottom]; const v = []; for (const x of xs) for (const y of ys) v.push(x * dir[0] + y * dir[1]); return f(...v); };
  return proj(b, Math.min) - proj(a, Math.max);
}

function finishRun(r) {
  const boxes = r.chars.map((c) => c.box).filter(Boolean);
  const ink = boxes.length
    ? { left: boxes[0].left, right: boxes[boxes.length - 1].right, top: Math.min(...boxes.map((b) => b.top)), bottom: Math.max(...boxes.map((b) => b.bottom)) }
    : { left: r.chars[0].ox, right: r.chars[0].ox, top: r.chars[0].oy, bottom: r.chars[0].oy };
  const dir = r.dir || [1, 0];
  const inkLen = boxes.length ? Math.max(0, -gapAlong(boxes[boxes.length - 1], boxes[0], dir)) : 0;
  const angle = r.dir ? (Math.atan2(r.dir[1], r.dir[0]) * 180) / Math.PI : 0;
  return {
    text: r.chars.map((c) => c.ch).join(''), x: r.chars[0].ox, y: r.chars[0].oy, sizePx: r.sizePx, color: r.color,
    font: r.font, weight: r.weight > 0 ? r.weight : 0, z: r.z, unicodeError: r.err, ink, inkLen, angle: Math.abs(angle) < 0.5 ? 0 : angle,
  };
}

// ---------- paths ----------
function pathLayer(P, mem, obj, m, dev, scale, counters, W, H) {
  const n = P.FPDFPath_CountSegments(obj);
  if (n < 2) return null;
  const pt = mem.alloc(8);
  const subs = [];
  let cur = null;
  for (let i = 0; i < n; i++) {
    const seg = P.FPDFPath_GetPathSegment(obj, i);
    P.FPDFPathSegment_GetPoint(seg, pt, pt + 4);
    const [x, y] = dev(...apply(m, mem.f32(pt), mem.f32(pt + 4)));
    const type = P.FPDFPathSegment_GetType(seg);
    if (type === SEG.MOVETO || !cur) { cur = { pts: [], cmds: [`M${round(x)} ${round(y)}`] }; subs.push(cur); cur.pts.push([x, y]); }
    else if (type === SEG.LINETO) { cur.cmds.push(`L${round(x)} ${round(y)}`); cur.pts.push([x, y]); }
    else if (type === SEG.BEZIERTO) { cur.bezier = (cur.bezier || 0) + 1; cur.buf = (cur.buf || []).concat([[x, y]]); if (cur.buf.length === 3) { cur.cmds.push(`C${cur.buf.map((p) => `${round(p[0])} ${round(p[1])}`).join(' ')}`); cur.pts.push(cur.buf[2]); cur.buf = []; } }
    if (P.FPDFPathSegment_GetClose(seg)) { cur.cmds.push('Z'); cur.closed = true; }
  }
  const fm = mem.alloc(4), sk = mem.alloc(4);
  P.FPDFPath_GetDrawMode(obj, fm, sk);
  const fillMode = mem.i32(fm), stroke = mem.i32(sk) === 1;
  const c = mem.alloc(16);
  P.FPDFPageObj_GetFillColor(obj, c, c + 4, c + 8, c + 12);
  const fill = { hex: hex({ r: mem.u32(c), g: mem.u32(c + 4), b: mem.u32(c + 8) }), a: mem.u32(c + 12) / 255 };
  P.FPDFPageObj_GetStrokeColor(obj, c, c + 4, c + 8, c + 12);
  const strokeC = { hex: hex({ r: mem.u32(c), g: mem.u32(c + 4), b: mem.u32(c + 8) }), a: mem.u32(c + 12) / 255 };
  const swp = mem.alloc(4);
  P.FPDFPageObj_GetStrokeWidth(obj, swp);
  const lineScale = Math.sqrt(Math.abs((m[0] * m[3] - m[1] * m[2])) || 1) * scale * Math.sqrt(Math.abs(det2(dev)));
  const sw = Math.max(mem.f32(swp), 0.1) * lineScale;
  const d = subs.map((s) => s.cmds.join('')).join('');
  const op = (a) => (a < 1 ? ` fill-opacity="${round(a, 3)}"` : '');

  // Straight stroked line → filled rectangle (stays an editable shape in the PSD).
  if (stroke && fillMode === 0 && subs.length === 1 && subs[0].pts.length === 2 && !subs[0].bezier) {
    const [[x1, y1], [x2, y2]] = subs[0].pts;
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len > 0.01) {
      const nx = (-(y2 - y1) / len) * sw / 2, ny = ((x2 - x1) / len) * sw / 2;
      const poly = [[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]];
      counters.filet++;
      const axis = Math.abs(x1 - x2) < 0.01 || Math.abs(y1 - y2) < 0.01;
      const shape = axis
        ? `<rect x="${round(Math.min(...poly.map((p) => p[0])))}" y="${round(Math.min(...poly.map((p) => p[1])))}" width="${round(Math.max(...poly.map((p) => p[0])) - Math.min(...poly.map((p) => p[0])))}" height="${round(Math.max(...poly.map((p) => p[1])) - Math.min(...poly.map((p) => p[1])))}" fill="${strokeC.hex}"${op(strokeC.a)}/>`
        : `<polygon points="${poly.map((p) => `${round(p[0])},${round(p[1])}`).join(' ')}" fill="${strokeC.hex}"${op(strokeC.a)}/>`;
      return { kind: 'shape', name: `Filet ${counters.filet}`, svg: shape };
    }
  }
  const xs = subs.flatMap((s) => s.pts.map((p) => p[0])), ys = subs.flatMap((s) => s.pts.map((p) => p[1]));
  const bb = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  const isRect = subs.length === 1 && !subs[0].bezier && (subs[0].pts.length === 4 || subs[0].pts.length === 5) && subs[0].pts.every(([x, y]) => (Math.abs(x - bb.x) < 0.01 || Math.abs(x - bb.x - bb.w) < 0.01) && (Math.abs(y - bb.y) < 0.01 || Math.abs(y - bb.y - bb.h) < 0.01));
  const coversPage = bb.x <= 0.5 && bb.y <= 0.5 && bb.x + bb.w >= W - 0.5 && bb.y + bb.h >= H - 0.5;
  const fillAttr = fillMode ? `fill="${fill.hex}"${op(fill.a)}${fillMode === 1 ? ' fill-rule="evenodd"' : ''}` : 'fill="none"';
  const strokeAttr = stroke ? ` stroke="${strokeC.hex}" stroke-width="${round(sw, 3)}"${strokeC.a < 1 ? ` stroke-opacity="${round(strokeC.a, 3)}"` : ''}` : '';
  if (!fillMode && !stroke) return null;
  const name = isRect && fillMode && !stroke ? `Aplat ${++counters.aplat}` : stroke && !fillMode ? `Trait ${++counters.trait}` : `Forme ${++counters.forme}`;
  const svg = isRect && fillMode && !stroke
    ? `<rect x="${round(bb.x)}" y="${round(bb.y)}" width="${round(bb.w)}" height="${round(bb.h)}" ${fillAttr}/>`
    : `<path d="${d}" ${fillAttr}${strokeAttr}/>`;
  return {
    kind: 'shape', name, svg, strokeKept: stroke, coversPage, fillOnly: !!fillMode && !stroke && fill.a === 1,
    svgBackground: `<rect width="${W}" height="${H}" fill="${fill.hex}"/>`,
  };
}

// ---------- geometry ----------
/** Exact page → device matrix (PageToDevice rounds to integers, so we ask for a 64× larger device). */
function pageToDeviceMatrix(P, mem, page, W, H) {
  const K = 64, o = mem.alloc(8);
  const map = (x, y) => { P.FPDF_PageToDevice(page, 0, 0, W * K, H * K, 0, x, y, o, o + 4); return [mem.i32(o) / K, mem.i32(o + 4) / K]; };
  const p0 = map(0, 0), px = map(1000, 0), py = map(0, 1000);
  return [(px[0] - p0[0]) / 1000, (px[1] - p0[1]) / 1000, (py[0] - p0[0]) / 1000, (py[1] - p0[1]) / 1000, p0[0], p0[1]];
}
function det2(dev) { const a = dev(0, 0), b = dev(1, 0), c = dev(0, 1); return ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 1; }
function objMatrix(P, mem, obj) {
  const p = mem.alloc(24);
  if (!P.FPDFPageObj_GetMatrix(obj, p)) return [1, 0, 0, 1, 0, 0];
  return [0, 1, 2, 3, 4, 5].map((i) => mem.f32(p + i * 4));
}
const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function deviceBox(P, mem, obj, parentMatrix, dev, W, H, exact = false) {
  const p = mem.alloc(16);
  if (!P.FPDFPageObj_GetBounds(obj, p, p + 4, p + 8, p + 12)) return null;
  const l = mem.f32(p), b = mem.f32(p + 4), r = mem.f32(p + 8), t = mem.f32(p + 12);
  const pts = [[l, b], [r, b], [l, t], [r, t]].map(([x, y]) => dev(...apply(parentMatrix, x, y)));
  const b2 = { left: Math.min(...pts.map((q) => q[0])), right: Math.max(...pts.map((q) => q[0])), top: Math.min(...pts.map((q) => q[1])), bottom: Math.max(...pts.map((q) => q[1])) };
  if (exact) return { x: round(b2.left), y: round(b2.top), w: round(b2.right - b2.left), h: round(b2.bottom - b2.top) };
  return clampBox(b2, W, H);
}
function clampBox(b, W, H) {
  const x = Math.max(0, Math.floor(b.left)), y = Math.max(0, Math.floor(b.top));
  const r = Math.min(W, Math.ceil(b.right)), bt = Math.min(H, Math.ceil(b.bottom));
  return r > x && bt > y ? { x, y, w: r - x, h: bt - y } : null;
}

// ---------- pixels ----------
function nativeImageBitmap(P, mem, doc, page, obj) {
  const wh = mem.alloc(8);
  if (!P.FPDFImageObj_GetImagePixelSize(obj, wh, wh + 4)) return P.FPDFImageObj_GetRenderedBitmap(doc, page, obj);
  const pw = mem.u32(wh), ph = mem.u32(wh + 4);
  const m = mem.alloc(24);
  if (!pw || !ph || pw * ph > 60e6 || !P.FPDFPageObj_GetMatrix(obj, m)) return P.FPDFImageObj_GetRenderedBitmap(doc, page, obj);
  const orig = [0, 1, 2, 3, 4, 5].map((i) => mem.f32(m + i * 4));
  if (Math.abs(orig[1]) > 1e-6 || Math.abs(orig[2]) > 1e-6 || orig[0] <= 0 || orig[3] <= 0) return 0;
  const big = mem.alloc(24);
  const dv = new DataView(mem.M.HEAPU8.buffer);
  [pw, 0, 0, ph, 0, 0].forEach((v, i) => dv.setFloat32(big + i * 4, v, true));
  P.FPDFPageObj_SetMatrix(obj, big);
  const bmp = P.FPDFImageObj_GetRenderedBitmap(doc, page, obj);
  const back = mem.alloc(24);
  const dv2 = new DataView(mem.M.HEAPU8.buffer);
  orig.forEach((v, i) => dv2.setFloat32(back + i * 4, v, true));
  P.FPDFPageObj_SetMatrix(obj, back);
  return bmp;
}

function renderPage(P, M, page, W, H) {
  const bmp = P.FPDFBitmap_Create(W, H, 1);
  P.FPDFBitmap_FillRect(bmp, 0, 0, W, H, 0xffffffff);
  P.FPDF_RenderPageBitmap(bmp, page, 0, 0, W, H, 0, 0x01 | 0x10); // annotations, RGBA byte order
  const buf = P.FPDFBitmap_GetBuffer(bmp), stride = P.FPDFBitmap_GetStride(bmp);
  const pixels = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) pixels.set(M.HEAPU8.subarray(buf + y * stride, buf + y * stride + W * 4), y * W * 4);
  P.FPDFBitmap_Destroy(bmp);
  return { width: W, height: H, pixels };
}
function bitmapToPng(P, M, bmp) {
  const w = P.FPDFBitmap_GetWidth(bmp), h = P.FPDFBitmap_GetHeight(bmp), stride = P.FPDFBitmap_GetStride(bmp), fmt = P.FPDFBitmap_GetFormat(bmp);
  const buf = P.FPDFBitmap_GetBuffer(bmp);
  if (!w || !h || !buf) return null;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = (y * w + x) * 4;
    if (fmt === 1) { const g = M.HEAPU8[buf + y * stride + x]; out[d] = out[d + 1] = out[d + 2] = g; out[d + 3] = 255; continue; }
    const bpp = fmt === 2 ? 3 : 4, s = buf + y * stride + x * bpp;
    out[d] = M.HEAPU8[s + 2]; out[d + 1] = M.HEAPU8[s + 1]; out[d + 2] = M.HEAPU8[s]; out[d + 3] = fmt === 4 ? M.HEAPU8[s + 3] : 255;
  }
  return { w, h, data: encodePng(w, h, out) };
}
function cropPng(img, box) {
  const out = new Uint8Array(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) out.set(img.pixels.subarray(((box.y + y) * img.width + box.x) * 4, ((box.y + y) * img.width + box.x + box.w) * 4), y * box.w * 4);
  return { w: box.w, h: box.h, data: encodePng(box.w, box.h, out) };
}
function imageSvg(png, box) {
  return `<image x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" preserveAspectRatio="none" href="data:image/png;base64,${Buffer.from(png.data).toString('base64')}"/>`;
}

// ---------- fonts ----------
export function stripSubset(name) { return String(name || '').replace(/^[A-Z]{6}\+/, ''); }
function lookAlikeDefault() { return 'Montserrat'; }
function nearestWeight(list, family, weight) {
  const faces = list.filter((f) => f.family === family);
  return faces.length ? faces.slice().sort((a, b) => Math.abs(a.weight - weight) - Math.abs(b.weight - weight))[0].weight : weight;
}

// ---------- wasm memory ----------
class Heap {
  constructor(M) { this.M = M; this.ptrs = []; }
  alloc(n) { const p = this.M.wasmExports.malloc(n); this.ptrs.push(p); this.M.HEAPU8.fill(0, p, p + n); return p; }
  bytes(b) { const p = this.alloc(b.length); this.M.HEAPU8.set(b, p); return p; }
  f64(p) { return new DataView(this.M.HEAPU8.buffer).getFloat64(p, true); }
  f32(p) { return new DataView(this.M.HEAPU8.buffer).getFloat32(p, true); }
  i32(p) { return new DataView(this.M.HEAPU8.buffer).getInt32(p, true); }
  u32(p) { return new DataView(this.M.HEAPU8.buffer).getUint32(p, true); }
  utf8(p, n) { return Buffer.from(this.M.HEAPU8.subarray(p, p + n)).toString('utf8'); }
  freeAll() { for (const p of this.ptrs) this.M.wasmExports.free(p); this.ptrs = []; }
}

/** 269.99 → 270: float rounding of the PDF matrix, not a real size. */
const snapSize = (v) => (Math.abs(v - Math.round(v)) < 0.02 ? Math.round(v) : Number(Number(v).toFixed(2)));
const round = (v, n = 2) => Number(Number(v).toFixed(n));
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
