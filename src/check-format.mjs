// Text summary of a validation result (used by `check.mjs` and `export.mjs check`).
export function formatCheck(res, file, lang = 'fr') {
  const T = lang === 'en' ? { ok: 'Valid', ko: 'Invalid', e: 'Errors', w: 'Warnings', l: 'Layers', v: 'vector shape' } : { ok: 'Valide', ko: 'Invalide', e: 'Erreurs', w: 'Avertissements', l: 'Calques', v: 'forme vectorielle' };
  const out = [`${res.ok ? '✔ ' + T.ok : '✘ ' + T.ko} — ${file}`];
  if (res.errors.length) { out.push('', `${T.e} (${res.errors.length}) :`); res.errors.forEach((e) => out.push(`  • [${e.code}] ${e.message}`)); }
  if (res.warnings.length) { out.push('', `${T.w} (${res.warnings.length}) :`); res.warnings.forEach((e) => out.push(`  • [${e.code}] ${e.message}`)); }
  if (res.scene) {
    out.push('', `${T.l} (${res.scene.mode}, ${res.scene.width}×${res.scene.height}) :`);
    const print = (layers, depth) => layers.forEach((l) => {
      const extra = l.text ? ` « ${l.text.content.replace(/\n/g, ' / ')} » ${l.text.fontFamily ?? '?'} ${l.text.fontWeight} ${l.text.fontSize}px` : l.shape?.vectorCandidate ? ` (${T.v})` : '';
      out.push(`  ${'  '.repeat(depth)}- ${l.name} [${l.type}]${l.hidden ? ' (hidden)' : ''}${extra}${l.effects?.length ? ' {' + l.effects.join(', ') + '}' : ''}`);
      if (l.children) print(l.children, depth + 1);
    });
    print(res.scene.layers, 0);
  }
  return out.join('\n');
}
