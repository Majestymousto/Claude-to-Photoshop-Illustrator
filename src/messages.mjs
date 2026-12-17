// Messages of the validator, in plain language, with how to fix.
// Each entry: { fr, en } — template strings with {placeholders}.
// Reports use the user's language (ENF-12); code and keys stay in English.

export const MESSAGES = {
  XML_INVALID: {
    fr: 'Le fichier n\'est pas un SVG lisible : {detail}. Vérifie les balises ouvertes et fermées.',
    en: 'The file is not readable SVG: {detail}. Check that every tag is closed.',
  },
  ROOT_NOT_SVG: {
    fr: 'La racine du fichier doit être <svg>, pas <{tag}>.',
    en: 'The root element must be <svg>, not <{tag}>.',
  },
  ROOT_SIZE_MISSING: {
    fr: 'La racine <svg> doit avoir width et height en pixels (exemple : width="1080" height="1080").',
    en: 'The <svg> root needs width and height in pixels (e.g. width="1080" height="1080").',
  },
  ROOT_SIZE_UNIT: {
    fr: 'width="{width}" height="{height}" : utilise des nombres en pixels, sans mm, %, em ni pt.',
    en: 'width="{width}" height="{height}": use plain pixel numbers, no mm, %, em or pt.',
  },
  ROOT_VIEWBOX_MISSING: {
    fr: 'Ajoute viewBox="0 0 {width} {height}" à la racine <svg>.',
    en: 'Add viewBox="0 0 {width} {height}" to the <svg> root.',
  },
  ROOT_VIEWBOX_MISMATCH: {
    fr: 'viewBox="{viewBox}" ne correspond pas à la taille {width} × {height}. Écris viewBox="0 0 {width} {height}" (pas de mise à l\'échelle cachée).',
    en: 'viewBox="{viewBox}" does not match the size {width} × {height}. Use viewBox="0 0 {width} {height}" (no hidden scaling).',
  },
  ROOT_TOO_LARGE: {
    fr: 'Le document fait {width} × {height} px : 30 000 px de côté au maximum (au-delà, il faudrait du PSB).',
    en: 'The document is {width} × {height} px: 30,000 px per side at most (larger needs PSB).',
  },
  FALLBACK_MODE: {
    fr: 'Aucun calque data-layer : mode dégradé, chaque élément de premier niveau devient un calque nommé automatiquement. Pour des noms propres, suis la convention.',
    en: 'No data-layer found: fallback mode, each top-level element becomes an automatically named layer. Follow the convention for proper names.',
  },
  OUTSIDE_LAYER: {
    fr: '<{tag}> est hors calque ({where}). Place-le dans un <g data-layer="…" data-type="…">.',
    en: '<{tag}> is outside any layer ({where}). Put it inside a <g data-layer="…" data-type="…">.',
  },
  LAYER_IN_LEAF: {
    fr: 'Le calque « {name} » est dans « {parent} », qui est de type {parentType}. Seul un calque data-type="group" peut contenir d\'autres calques.',
    en: 'Layer "{name}" sits inside "{parent}", which is of type {parentType}. Only a data-type="group" layer can contain layers.',
  },
  FIRST_NOT_BACKGROUND: {
    fr: 'Le premier calque (« {name} ») doit être le fond : data-type="background".',
    en: 'The first layer ("{name}") must be the background: data-type="background".',
  },
  BACKGROUND_NOT_FIRST: {
    fr: 'Le calque « {name} » est de type background mais n\'est pas le premier calque du fichier.',
    en: 'Layer "{name}" is a background but is not the first layer of the file.',
  },
  LAYER_NAME_EMPTY: {
    fr: 'Un calque a un data-layer vide ({where}). Donne-lui un nom lisible, par exemple « Titre ».',
    en: 'A layer has an empty data-layer ({where}). Give it a readable name such as "Title".',
  },
  LAYER_NAME_TOO_LONG: {
    fr: 'Le nom « {name} » fait {length} caractères : 64 au maximum.',
    en: 'The name "{name}" is {length} characters long: 64 at most.',
  },
  LAYER_NAME_DUPLICATE: {
    fr: 'Deux calques s\'appellent « {name} » au même niveau. Donne-leur des noms différents.',
    en: 'Two sibling layers are both called "{name}". Give them different names.',
  },
  LAYER_NAME_GENERIC: {
    fr: 'Le nom « {name} » n\'est pas parlant. Préfère un nom qui décrit le contenu (« Titre », « Prix », « Photo produit »).',
    en: 'The name "{name}" says nothing. Prefer a name that describes the content ("Title", "Price", "Product photo").',
  },
  LAYER_TYPE_MISSING: {
    fr: 'Le calque « {name} » n\'a pas de data-type. Valeurs possibles : background, text, image, shape, group.',
    en: 'Layer "{name}" has no data-type. Allowed: background, text, image, shape, group.',
  },
  LAYER_TYPE_UNKNOWN: {
    fr: 'Le calque « {name} » a data-type="{type}", inconnu. Valeurs possibles : background, text, image, shape, group.',
    en: 'Layer "{name}" has data-type="{type}", which is unknown. Allowed: background, text, image, shape, group.',
  },
  TEXT_COUNT: {
    fr: 'Le calque texte « {name} » contient {count} éléments <text> : il en faut exactement un. Fais un calque par texte.',
    en: 'Text layer "{name}" contains {count} <text> elements: exactly one is needed. Make one layer per text.',
  },
  TEXT_AS_PATHS: {
    fr: 'Le calque texte « {name} » ne contient pas de <text> mais des tracés : le texte a été converti en formes. Réécris-le en <text>.',
    en: 'Text layer "{name}" holds paths instead of <text>: the text was outlined. Write it as <text>.',
  },
  TEXT_LAYER_EXTRA: {
    fr: 'Le calque texte « {name} » contient aussi <{tag}>. Un calque texte ne contient que son <text> : mets le reste dans un autre calque.',
    en: 'Text layer "{name}" also contains <{tag}>. A text layer holds only its <text>: move the rest to another layer.',
  },
  TEXT_EMPTY: {
    fr: 'Le calque texte « {name} » est vide.',
    en: 'Text layer "{name}" is empty.',
  },
  TEXT_POSITION_MISSING: {
    fr: 'Le texte du calque « {name} » n\'a pas de position x et y.',
    en: 'The text in layer "{name}" has no x and y position.',
  },
  FONT_MISSING: {
    fr: 'Le texte du calque « {name} » n\'a pas de font-family. Choisis une police de la liste : {fonts}.',
    en: 'The text in layer "{name}" has no font-family. Pick one from: {fonts}.',
  },
  FONT_UNKNOWN: {
    fr: 'La police « {font} » (calque « {name} ») n\'est pas embarquée. Choisis-en une de la liste : {fonts}. Ou fournis son fichier .ttf/.otf avec --fonts.',
    en: 'Font "{font}" (layer "{name}") is not embedded. Pick one from: {fonts}. Or provide its .ttf/.otf file with --fonts.',
  },
  FONT_WEIGHT_MISSING: {
    fr: 'La graisse {weight} de « {font} » (calque « {name} ») n\'est pas embarquée ; la plus proche ({nearest}) sera utilisée.',
    en: 'Weight {weight} of "{font}" (layer "{name}") is not embedded; the nearest one ({nearest}) will be used.',
  },
  FONT_SIZE_UNIT: {
    fr: 'font-size="{size}" (calque « {name} ») : indique la taille en pixels.',
    en: 'font-size="{size}" (layer "{name}"): give the size in pixels.',
  },
  TEXT_VERTICAL: {
    fr: 'Le texte du calque « {name} » est vertical (writing-mode) : interdit, il peut casser le fichier Photoshop.',
    en: 'The text in layer "{name}" is vertical (writing-mode): forbidden, it can break the Photoshop file.',
  },
  TEXT_ON_PATH: {
    fr: 'Le texte du calque « {name} » suit un tracé (<textPath>) : non pris en charge.',
    en: 'The text in layer "{name}" follows a path (<textPath>): not supported.',
  },
  TEXT_ROTATE: {
    fr: 'Le texte du calque « {name} » utilise rotate sur les caractères : non pris en charge.',
    en: 'The text in layer "{name}" uses per-character rotate: not supported.',
  },
  TEXT_STYLED_RUNS: {
    fr: 'Le calque texte « {name} » mélange plusieurs styles dans ses <tspan>. Pour l\'instant un seul style par calque est garanti : fais plutôt un calque par style.',
    en: 'Text layer "{name}" mixes several styles in its <tspan>s. One style per layer is guaranteed for now: prefer one layer per style.',
  },
  IMAGE_MISSING: {
    fr: 'Le calque image « {name} » ne contient pas d\'<image>.',
    en: 'Image layer "{name}" contains no <image>.',
  },
  IMAGE_NOT_EMBEDDED: {
    fr: 'L\'image du calque « {name} » est liée ({href}). Intègre-la en data:image/png;base64,… ou data:image/jpeg;base64,…',
    en: 'The image in layer "{name}" is linked ({href}). Embed it as data:image/png;base64,… or data:image/jpeg;base64,…',
  },
  IMAGE_FORMAT: {
    fr: 'L\'image du calque « {name} » est en {mime}. Utilise du PNG ou du JPEG.',
    en: 'The image in layer "{name}" is {mime}. Use PNG or JPEG.',
  },
  IMAGE_SIZE_MISSING: {
    fr: 'L\'<image> du calque « {name} » doit avoir width et height.',
    en: 'The <image> in layer "{name}" needs width and height.',
  },
  SHAPE_HAS_TEXT: {
    fr: 'Le calque forme « {name} » contient du texte : il serait mis en image. Mets ce texte dans son propre calque data-type="text".',
    en: 'Shape layer "{name}" contains text: it would be flattened. Move that text to its own data-type="text" layer.',
  },
  LAYER_EMPTY: {
    fr: 'Le calque « {name} » ne contient rien de visible.',
    en: 'Layer "{name}" contains nothing visible.',
  },
  BACKGROUND_CONTENT: {
    fr: 'Le fond « {name} » devrait contenir un <rect> qui couvre toute l\'image.',
    en: 'Background "{name}" should contain a <rect> covering the whole canvas.',
  },
  FORBIDDEN_ELEMENT: {
    fr: '<{tag}> est interdit ({where}). {hint}',
    en: '<{tag}> is forbidden ({where}). {hint}',
  },
  EVENT_ATTRIBUTE: {
    fr: 'L\'attribut {attr} (sur <{tag}>) est du code : interdit.',
    en: 'Attribute {attr} (on <{tag}>) is code: forbidden.',
  },
  EXTERNAL_URL: {
    fr: 'Lien vers internet interdit : {url} ({where}). Tout doit être intégré au fichier.',
    en: 'Link to the web is forbidden: {url} ({where}). Everything must be embedded.',
  },
  EXTERNAL_USE: {
    fr: '<use> pointe vers un autre fichier ({href}). Seul href="#id" dans le même fichier est permis.',
    en: '<use> points to another file ({href}). Only href="#id" in the same file is allowed.',
  },
  EXTERNAL_CSS: {
    fr: 'CSS externe interdit ({where}). Écris les styles dans les attributs ou style="…".',
    en: 'External CSS is forbidden ({where}). Use attributes or style="…".',
  },
  BLEND_MODE_UNKNOWN: {
    fr: 'Mode de fusion « {mode} » inconnu (calque « {name} ») : « normal » sera utilisé.',
    en: 'Unknown blend mode "{mode}" (layer "{name}"): "normal" will be used.',
  },
  GROUP_EMPTY: {
    fr: 'Le groupe « {name} » ne contient aucun calque.',
    en: 'Group "{name}" contains no layer.',
  },
};

export const FORBIDDEN_HINTS = {
  foreignobject: { fr: 'Le HTML dans un SVG ne passe pas dans Photoshop.', en: 'HTML inside SVG cannot go to Photoshop.' },
  script: { fr: 'Aucun code ne doit être dans le design.', en: 'No code may be inside the design.' },
  iframe: { fr: 'Aucun contenu externe.', en: 'No external content.' },
  link: { fr: 'Aucune ressource externe.', en: 'No external resources.' },
  audio: { fr: 'Pas de son dans un design.', en: 'No sound in a design.' },
  video: { fr: 'Pas de vidéo dans un design.', en: 'No video in a design.' },
  animate: { fr: 'Pas d\'animation.', en: 'No animation.' },
  animatetransform: { fr: 'Pas d\'animation.', en: 'No animation.' },
  animatemotion: { fr: 'Pas d\'animation.', en: 'No animation.' },
  set: { fr: 'Pas d\'animation.', en: 'No animation.' },
};

export function formatMessage(code, params = {}, lang = 'fr') {
  const entry = MESSAGES[code];
  if (!entry) return code;
  const tpl = entry[lang] || entry.fr;
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (params[k] === undefined ? `{${k}}` : String(params[k])));
}
