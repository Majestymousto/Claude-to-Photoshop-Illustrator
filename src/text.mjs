// T3.2 — Scene text → ag-psd editable text layer data.
import { parseColor, ctmOf } from './svg-utils.mjs';

const JUSTIFY = { start: 'left', middle: 'center', end: 'right' };

/**
 * Builds the `text` object of an ag-psd layer.
 * The anchor of a point text in Photoshop is the baseline origin of the first line:
 * for centred text it is the centre, for right-aligned text the right end — the same as SVG text-anchor.
 */
export function buildTextData(layer, scale = 1) {
  const t = layer.text;
  const textEl = findTextEl(layer.node);
  // Matrix from the <text> user space to document pixels × scale (handles translate/rotate/scale).
  // The export scale goes into the font size (so Photoshop shows the real size), not into the matrix.
  const m = textEl ? ctmOf(textEl) : [1, 0, 0, 1, 0, 0];
  const x = t.x ?? 0, y = t.y ?? 0;
  const transform = [m[0], m[1], m[2], m[3], (m[0] * x + m[2] * y + m[4]) * scale, (m[1] * x + m[3] * y + m[5]) * scale];
  const fill = parseColor(t.fill) || { r: 0, g: 0, b: 0 };
  const font = t.font?.postscript || t.fontFamily;
  const fakeItalic = t.fontStyle !== 'normal' && t.font && t.font.style === 'normal';
  const style = {
    font: { name: font },
    fontSize: t.fontSize * scale,
    fillColor: { r: fill.r, g: fill.g, b: fill.b },
    tracking: t.letterSpacing ? Math.round((t.letterSpacing / t.fontSize) * 1000) : 0,
    // font-kerning:none → no automatic kerning in Photoshop either (the preview draws it without kerning).
    ...(t.kerning === 'none' ? { autoKerning: false, kerning: 0 } : { autoKerning: true }),
    ...(fakeItalic ? { fauxItalic: true } : {}),
  };
  if (t.lines.length > 1 && Number.isFinite(t.lineHeight) && t.lineHeight > 0) {
    style.autoLeading = false;
    style.leading = t.lineHeight * scale;
  }
  return {
    text: t.lines.map((l) => l.text).join('\n'),
    transform,
    antiAlias: 'smooth',
    style,
    paragraphStyle: { justification: JUSTIFY[t.anchor] || 'left' },
  };
}

function findTextEl(node) {
  if (!node) return null;
  if ((node.localName || '').toLowerCase() === 'text') return node;
  const stack = [node];
  while (stack.length) {
    const e = stack.shift();
    for (let c = e.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      if ((c.localName || '').toLowerCase() === 'text') return c;
      stack.push(c);
    }
  }
  return null;
}
