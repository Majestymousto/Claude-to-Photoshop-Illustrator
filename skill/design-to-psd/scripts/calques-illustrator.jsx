// calques-illustrator.jsx — design-to-psd (community project, not affiliated with Adobe or Anthropic)
//
// Illustrator opens an SVG with all its groups inside a single layer ("Layer 1" / "Calque 1").
// This script moves every top-level group into its own layer, with the same name and order.
//
// How to run: open the *-illustrator.svg file in Illustrator, then
//   File > Scripts > Other Script…  (Fichier > Scripts > Autre script…)  and choose this file.
#target illustrator

(function () {
  var fr = String($.locale || '').toLowerCase().indexOf('fr') === 0;
  var T = fr
    ? { noDoc: 'Ouvre d\'abord le fichier SVG exporté.', done: ' calque(s) créé(s).', nothing: 'Rien à faire : les calques sont déjà séparés.' }
    : { noDoc: 'Open the exported SVG file first.', done: ' layer(s) created.', nothing: 'Nothing to do: layers are already separated.' };

  if (app.documents.length === 0) { alert(T.noDoc); return; }
  var doc = app.activeDocument;
  if (doc.layers.length !== 1) { alert(T.nothing); return; }
  var source = doc.layers[0];
  source.locked = false;
  source.visible = true;

  // Top-level items of the source layer. Index 0 is the topmost item.
  var items = [];
  for (var i = 0; i < source.pageItems.length; i++) {
    if (source.pageItems[i].parent === source) items.push(source.pageItems[i]);
  }
  // Illustrator sometimes wraps the whole SVG in one extra group: unwrap it.
  if (items.length === 1 && items[0].typename === 'GroupItem' && items[0].pageItems.length > 1 && !items[0].clipped) {
    var wrapper = items[0];
    items = [];
    for (var w = 0; w < wrapper.pageItems.length; w++) {
      if (wrapper.pageItems[w].parent === wrapper) items.push(wrapper.pageItems[w]);
    }
  }
  if (items.length < 2) { alert(T.nothing); return; }

  // From bottom to top: each new layer is added on top, so the final order is the original one.
  var created = 0;
  for (var j = items.length - 1; j >= 0; j--) {
    var item = items[j];
    var layer = doc.layers.add();
    layer.name = item.name && item.name.length ? item.name : (fr ? 'Calque ' : 'Layer ') + (items.length - j);
    var hidden = item.hidden;
    item.move(layer, ElementPlacement.PLACEATBEGINNING);
    if (hidden) { item.hidden = false; layer.visible = false; }
    created++;
  }
  if (source.pageItems.length === 0) {
    try { source.remove(); } catch (e) {}
  }
  alert(created + T.done);
})();
