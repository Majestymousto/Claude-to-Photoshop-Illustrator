// Reads the identity of a TrueType/OpenType font file (.ttf, .otf): family, weight, style, PostScript name.
// Enough to use a font the user provides (brand font) without any dependency.

export function readFontInfo(bytes) {
  const buf = Buffer.from(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, bytes.byteLength ?? bytes.length);
  const tag = buf.toString('latin1', 0, 4);
  if (tag === 'wOFF' || tag === 'wOF2') throw new Error('WOFF_UNSUPPORTED');
  if (tag === 'ttcf') throw new Error('TTC_UNSUPPORTED');
  const v = buf.readUInt32BE(0);
  if (v !== 0x00010000 && tag !== 'OTTO' && tag !== 'true') throw new Error('NOT_A_FONT');
  const numTables = buf.readUInt16BE(4);
  const tables = {};
  for (let i = 0; i < numTables; i++) {
    const o = 12 + i * 16;
    tables[buf.toString('latin1', o, o + 4)] = { offset: buf.readUInt32BE(o + 8), length: buf.readUInt32BE(o + 12) };
  }
  if (!tables.name) throw new Error('NOT_A_FONT');
  const names = readNames(buf, tables.name.offset);
  let weight = 400, italic = false, fsType = 0;
  if (tables['OS/2']) {
    weight = buf.readUInt16BE(tables['OS/2'].offset + 4) || 400;
    italic = (buf.readUInt16BE(tables['OS/2'].offset + 62) & 1) === 1;
    fsType = buf.readUInt16BE(tables['OS/2'].offset + 8);
  }
  const sub = names[17] || names[2] || '';
  if (/italic|oblique/i.test(sub)) italic = true;
  const family = names[16] || names[1];
  const postscript = names[6] || `${(family || 'Font').replace(/\s+/g, '')}-${sub.replace(/\s+/g, '') || 'Regular'}`;
  if (!family) throw new Error('NOT_A_FONT');
  return { family, weight: Math.round(weight / 100) * 100 || 400, style: italic ? 'italic' : 'normal', postscript, variable: !!tables.fvar, embedding: embeddingRights(fsType) };
}

function readNames(buf, off) {
  const count = buf.readUInt16BE(off + 2), strOff = off + buf.readUInt16BE(off + 4);
  const out = {}, rank = {};
  for (let i = 0; i < count; i++) {
    const r = off + 6 + i * 12;
    const platform = buf.readUInt16BE(r), encoding = buf.readUInt16BE(r + 2), lang = buf.readUInt16BE(r + 4);
    const id = buf.readUInt16BE(r + 6), len = buf.readUInt16BE(r + 8), o = strOff + buf.readUInt16BE(r + 10);
    if (![1, 2, 6, 16, 17].includes(id)) continue;
    let s, score;
    if (platform === 3 || platform === 0) {
      s = ''; for (let k = 0; k < len; k += 2) s += String.fromCharCode(buf.readUInt16BE(o + k));
      score = platform === 3 && (lang === 0x409 || lang === 0x40c) ? 3 : 2;
    } else if (platform === 1 && encoding === 0) {
      s = buf.toString('latin1', o, o + len); score = 1;
    } else continue;
    s = s.replace(/\0/g, '').trim();
    if (s && (rank[id] ?? 0) < score) { out[id] = s; rank[id] = score; }
  }
  return out;
}

/**
 * OS/2 fsType: may the font be embedded in a PDF?
 * 'installable' (0) and 'editable' (8) allow it, 'preview' (4) allows a read-only PDF,
 * 'restricted' (2) forbids it, and bit 0x0200 forbids embedding the letters as a font (outlines only).
 */
export function embeddingRights(fsType) {
  if (fsType & 0x0200) return 'bitmap-only';
  const usage = fsType & 0x000f;
  if (usage & 0x0008) return 'editable';
  if (usage & 0x0004) return 'preview';
  if (usage & 0x0002) return 'restricted';
  return 'installable';
}
