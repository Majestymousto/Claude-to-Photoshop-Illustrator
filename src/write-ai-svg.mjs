// T4.1 — "Illustrator" SVG: same drawing, cleaned for Illustrator and Inkscape.
// - data-* attributes of the convention removed;
// - every layer group gets a readable unique id and data-name (Illustrator uses data-name as the group name);
// - font-family lists the PostScript name first (Illustrator matches it), then the family (Inkscape, browsers).
import { XMLSerializer } from '@xmldom/xmldom';
import { parseXml, descendants, tag } from './svg-utils.mjs';
import { flattenLayers } from './parse.mjs';

export function buildIllustratorSvg(svgText, scene) {
  const { doc, root } = parseXml(svgText);
  const all = [root, ...descendants(root)];
  const byIndex = new Map();
  // Map layer nodes of the original scene to the nodes of this fresh copy, through document order.
  const original = [scene.layers[0]?.node?.ownerDocument?.documentElement, ...descendants(scene.layers[0]?.node?.ownerDocument?.documentElement ?? root)];
  original.forEach((n, i) => byIndex.set(n, all[i]));

  const usedIds = new Set(all.map((e) => e.getAttribute('id')).filter(Boolean));
  for (const layer of flattenLayers(scene.layers)) {
    let el = byIndex.get(layer.node);
    if (!el) continue;
    if (tag(el) !== 'g') {
      // Fallback layers that are single elements get wrapped in a named group, so the script can turn them into layers.
      const g = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
      el.parentNode.insertBefore(g, el);
      g.appendChild(el);
      const oldId = el.getAttribute('id');
      // Move the id to the group unless something refers to it (url(#id) or href="#id").
      if (oldId && !svgText.includes('#' + oldId)) { usedIds.delete(oldId); el.removeAttribute('id'); }
      el = g;
    }
    if (el.getAttribute('id')) usedIds.delete(el.getAttribute('id'));
    const id = uniqueId(slug(layer.name), usedIds);
    el.setAttribute('id', id);
    el.setAttribute('data-name', layer.name);
    if (layer.hidden) el.setAttribute('display', 'none');
    if (layer.type === 'text' && layer.text?.font?.postscript) {
      const textEl = [el, ...descendants(el)].find((e) => tag(e) === 'text');
      if (textEl) {
        textEl.setAttribute('font-family', `'${layer.text.font.postscript}', '${layer.text.fontFamily}'`);
        // Remove inherited duplicates on the group so the text attribute wins.
      }
    }
  }
  for (const el of all) {
    for (const a of [...Array.from(el.attributes || [])]) {
      if (/^data-/.test(a.name) && a.name !== 'data-name') el.removeAttribute(a.name);
    }
  }
  if (!root.getAttribute('xmlns:xlink') && svgText.includes('xlink:')) root.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(doc) + '\n';
}

/** Readable XML id: letters, digits, _ and -; accents removed; must not start with a digit. */
export function slug(name) {
  let s = String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  if (!s) s = 'calque';
  if (/^[0-9-]/.test(s)) s = '_' + s;
  return s;
}

function uniqueId(base, used) {
  let id = base, i = 2;
  while (used.has(id)) id = `${base}_${i++}`;
  used.add(id);
  return id;
}
