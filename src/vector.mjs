// SVG geometry → Photoshop vector paths (ag-psd BezierPath), for shape layers.
// Supports rect (with rx/ry), circle, ellipse, polygon, path (M L H V C S Q T A Z).
// Transforms of the element and its ancestors are applied. Coordinates are document pixels × scale.

import { tag, parsePx, ctmOf, applyMatrix, multiply, inheritedProp } from './svg-utils.mjs';

const K = 0.5522847498307936; // circle → cubic Bézier constant

/** Converts one SVG element to a list of subpaths of cubic segments in user space. */
export function elementToSubpaths(el) {
  const t = tag(el);
  const n = (a, d = 0) => { const v = parsePx(el.getAttribute(a)); return Number.isFinite(v) ? v : d; };
  switch (t) {
    case 'rect': {
      const x = n('x'), y = n('y'), w = n('width'), h = n('height');
      if (!(w > 0 && h > 0)) return [];
      let rx = parsePx(el.getAttribute('rx')), ry = parsePx(el.getAttribute('ry'));
      if (!Number.isFinite(rx) && Number.isFinite(ry)) rx = ry;
      if (!Number.isFinite(ry) && Number.isFinite(rx)) ry = rx;
      rx = Math.min(Math.max(rx || 0, 0), w / 2); ry = Math.min(Math.max(ry || 0, 0), h / 2);
      if (!rx || !ry) return [polyline([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true)];
      return [pathFromCommands(`M${x + rx},${y} H${x + w - rx} A${rx},${ry} 0 0 1 ${x + w},${y + ry} V${y + h - ry} A${rx},${ry} 0 0 1 ${x + w - rx},${y + h} H${x + rx} A${rx},${ry} 0 0 1 ${x},${y + h - ry} V${y + ry} A${rx},${ry} 0 0 1 ${x + rx},${y} Z`)[0]];
    }
    case 'circle': {
      const r = n('r');
      return r > 0 ? [ellipse(n('cx'), n('cy'), r, r)] : [];
    }
    case 'ellipse': {
      const rx = n('rx'), ry = n('ry');
      return rx > 0 && ry > 0 ? [ellipse(n('cx'), n('cy'), rx, ry)] : [];
    }
    case 'polygon': {
      const nums = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
      const pts = [];
      for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
      return pts.length >= 3 ? [polyline(pts, true)] : [];
    }
    case 'path':
      return pathFromCommands(el.getAttribute('d') || '');
    default:
      return [];
  }
}

// A subpath: { start: [x,y], segs: [[c1x,c1y,c2x,c2y,x,y], …], closed }
function polyline(pts, closed) {
  const segs = [];
  for (let i = 1; i < pts.length; i++) segs.push(line(pts[i - 1], pts[i]));
  if (closed) segs.push(line(pts[pts.length - 1], pts[0]));
  return { start: pts[0], segs, closed };
}
function line(a, b) {
  return [a[0], a[1], b[0], b[1], b[0], b[1]];
}
function ellipse(cx, cy, rx, ry) {
  const ox = rx * K, oy = ry * K;
  return {
    start: [cx, cy - ry],
    closed: true,
    segs: [
      [cx + ox, cy - ry, cx + rx, cy - oy, cx + rx, cy],
      [cx + rx, cy + oy, cx + ox, cy + ry, cx, cy + ry],
      [cx - ox, cy + ry, cx - rx, cy + oy, cx - rx, cy],
      [cx - rx, cy - oy, cx - ox, cy - ry, cx, cy - ry],
    ],
  };
}

/** SVG path data parser → cubic subpaths. */
export function pathFromCommands(d) {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
  const subs = [];
  let i = 0, cmd = null, cur = [0, 0], start = [0, 0], sub = null, lastC2 = null, lastQ = null;
  const num = () => parseFloat(tokens[i++]);
  const isNum = () => i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]);
  const begin = (p) => { sub = { start: p, segs: [], closed: false }; subs.push(sub); start = p; };
  const push = (seg) => { if (!sub) begin(cur); sub.segs.push(seg); cur = [seg[4], seg[5]]; };
  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? cur[0] : 0, oy = rel ? cur[1] : 0;
    let c2 = null, q = null;
    switch (C) {
      case 'M': { const p = [num() + ox, num() + oy]; cur = p; begin(p); cmd = rel ? 'l' : 'L'; break; }
      case 'L': push(line(cur, [num() + ox, num() + oy])); break;
      case 'H': push(line(cur, [num() + ox, cur[1]])); break;
      case 'V': push(line(cur, [cur[0], num() + oy])); break;
      case 'C': { const s = [num() + ox, num() + oy, num() + ox, num() + oy, num() + ox, num() + oy]; push(s); c2 = [s[2], s[3]]; break; }
      case 'S': {
        const c1 = lastC2 ? [2 * cur[0] - lastC2[0], 2 * cur[1] - lastC2[1]] : cur;
        const s = [c1[0], c1[1], num() + ox, num() + oy, num() + ox, num() + oy]; push(s); c2 = [s[2], s[3]]; break;
      }
      case 'Q': { const qp = [num() + ox, num() + oy]; const e = [num() + ox, num() + oy]; push(quad(cur, qp, e)); q = qp; break; }
      case 'T': {
        const qp = lastQ ? [2 * cur[0] - lastQ[0], 2 * cur[1] - lastQ[1]] : cur;
        const e = [num() + ox, num() + oy]; push(quad(cur, qp, e)); q = qp; break;
      }
      case 'A': {
        const rx = num(), ry = num(), rot = num(), large = num(), sweep = num();
        const e = [num() + ox, num() + oy];
        for (const s of arcToCubics(cur, rx, ry, rot, large, sweep, e)) push(s);
        break;
      }
      case 'Z':
        if (sub) {
          if (cur[0] !== start[0] || cur[1] !== start[1]) sub.segs.push(line(cur, start));
          sub.closed = true;
        }
        cur = start; sub = null;
        break;
      default: i++;
    }
    lastC2 = c2; lastQ = q;
    if (C === 'Z' && isNum()) cmd = rel ? 'l' : 'L';
  }
  return subs.filter((s) => s.segs.length);
}

function quad(p0, q, p) {
  return [p0[0] + (2 / 3) * (q[0] - p0[0]), p0[1] + (2 / 3) * (q[1] - p0[1]), p[0] + (2 / 3) * (q[0] - p[0]), p[1] + (2 / 3) * (q[1] - p[1]), p[0], p[1]];
}

/** Elliptical arc → cubic segments (SVG implementation notes, F.6). */
function arcToCubics(p0, rx, ry, angle, large, sweep, p1) {
  if (!rx || !ry) return [line(p0, p1)];
  rx = Math.abs(rx); ry = Math.abs(ry);
  const phi = (angle * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (p0[0] - p1[0]) / 2, dy = (p0[1] - p1[1]) / 2;
  const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy;
  const l = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
  const sign = large === sweep ? -1 : 1;
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const coef = sign * Math.sqrt(Math.max(0, num / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
  const cx1 = (coef * rx * y1) / ry, cy1 = (-coef * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (p0[0] + p1[0]) / 2, cy = sin * cx1 + cos * cy1 + (p0[1] + p1[1]) / 2;
  const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
  let t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)));
  const step = dt / n, alpha = (4 / 3) * Math.tan(step / 4);
  const pt = (t) => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  const der = (t) => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = t1 + k * step, b = a + step;
    const pa = pt(a), pb = k === n - 1 ? p1 : pt(b), da = der(a), db = der(b);
    out.push([pa[0] + alpha * da[0], pa[1] + alpha * da[1], pb[0] - alpha * db[0], pb[1] - alpha * db[1], pb[0], pb[1]]);
  }
  return out;
}

/** Subpath (user space) → ag-psd knots in document pixels. */
function toKnots(sub, m) {
  const P = (x, y) => applyMatrix(m, x, y);
  const nodes = [{ p: P(...sub.start), in: P(...sub.start), out: null }];
  for (const s of sub.segs) {
    nodes[nodes.length - 1].out = P(s[0], s[1]);
    nodes.push({ p: P(s[4], s[5]), in: P(s[2], s[3]), out: null });
  }
  const last = nodes[nodes.length - 1];
  const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
  if (sub.closed && nodes.length > 1 && same(last.p, nodes[0].p)) {
    nodes[0].in = last.in;
    nodes.pop();
  }
  return nodes.map((nd) => {
    const inP = nd.in || nd.p, outP = nd.out || nd.p;
    // "linked" = smooth point: in, anchor and out are aligned.
    const cross = (inP[0] - nd.p[0]) * (outP[1] - nd.p[1]) - (inP[1] - nd.p[1]) * (outP[0] - nd.p[0]);
    const linked = !same(inP, nd.p) && !same(outP, nd.p) && Math.abs(cross) < 1e-3;
    return { linked, points: [inP[0], inP[1], nd.p[0], nd.p[1], outP[0], outP[1]] };
  });
}

/**
 * All drawable shapes inside a layer → ag-psd vector mask paths.
 * Each element's first subpath carries operation 'combine' (needed by Photopea, see T0.4);
 * its other subpaths belong to the same component, so holes (even-odd) are kept.
 */
export function layerToVectorPaths(layerEl, scale = 1) {
  const S = [scale, 0, 0, scale, 0, 0];
  const paths = [];
  const shapes = [layerEl, ...descendantsOf(layerEl)].filter((e) => ['rect', 'circle', 'ellipse', 'polygon', 'path'].includes(tag(e)));
  for (const el of shapes) {
    const m = multiply(S, ctmOf(el));
    const fillRule = (inheritedProp(el, 'fill-rule') || 'nonzero') === 'evenodd' ? 'even-odd' : 'non-zero';
    elementToSubpaths(el).forEach((sub, k) => {
      const knots = toKnots(sub, m);
      if (knots.length < 2) return;
      paths.push({ open: !sub.closed, fillRule, knots, ...(k === 0 ? { operation: 'combine' } : {}) });
    });
  }
  return paths;
}

function descendantsOf(el) {
  const out = [];
  const walk = (e) => { for (let c = e.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) { out.push(c); walk(c); } };
  walk(el);
  return out;
}

/** Live-shape origin for a lone axis-aligned rect or circle/ellipse (Photoshop "Properties" panel). */
export function liveShapeOrigin(layerEl, scale = 1) {
  const shapes = [layerEl, ...descendantsOf(layerEl)].filter((e) => ['rect', 'circle', 'ellipse', 'polygon', 'path'].includes(tag(e)));
  if (shapes.length !== 1) return null;
  const el = shapes[0], t = tag(el);
  const m = multiply([scale, 0, 0, scale, 0, 0], ctmOf(el));
  if (m[1] !== 0 || m[2] !== 0) return null; // rotated or skewed
  const px = (v) => ({ units: 'Pixels', value: v });
  const box = (x, y, w, h) => {
    const [l, tp] = applyMatrix(m, x, y), [r, b] = applyMatrix(m, x + w, y + h);
    return { left: Math.min(l, r), top: Math.min(tp, b), right: Math.max(l, r), bottom: Math.max(tp, b) };
  };
  const n = (a) => parsePx(el.getAttribute(a)) || 0;
  let type, bb, radii = 0;
  if (t === 'rect') { type = 1; bb = box(n('x'), n('y'), n('width'), n('height')); radii = (parsePx(el.getAttribute('rx')) || 0) * m[0]; }
  else if (t === 'circle') { type = 5; bb = box(n('cx') - n('r'), n('cy') - n('r'), 2 * n('r'), 2 * n('r')); }
  else if (t === 'ellipse') { type = 5; bb = box(n('cx') - n('rx'), n('cy') - n('ry'), 2 * n('rx'), 2 * n('ry')); }
  else return null;
  return {
    keyDescriptorList: [{
      keyOriginType: type,
      keyOriginResolution: 72,
      keyOriginShapeBoundingBox: { top: px(bb.top), left: px(bb.left), bottom: px(bb.bottom), right: px(bb.right) },
      ...(type === 1 ? { keyOriginRRectRadii: { topRight: px(radii), topLeft: px(radii), bottomLeft: px(radii), bottomRight: px(radii) } } : {}),
      keyOriginBoxCorners: [{ x: bb.left, y: bb.top }, { x: bb.right, y: bb.top }, { x: bb.right, y: bb.bottom }, { x: bb.left, y: bb.bottom }],
    }],
  };
}
