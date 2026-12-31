---
name: design-to-psd
description: Turns a design (poster, social post, story, banner, flyer, menu, invitation, business card, logo, book cover) into a layered Photoshop PSD with editable text and shapes, an Illustrator-ready SVG with named layers, and/or a print-ready PDF with selectable text and embedded fonts. Also opens an existing PSD or PDF to edit it and export it again, fills ready-made or saved templates with client sheets (logo, colours, fonts, contacts), learns the user's style from their own or favourite designs, and re-lays one design out for other formats or social networks. Use when the user asks for a PSD, a Photoshop or Photopea file, an Illustrator/AI/vector file with layers, a PDF of a design (print, bleed, outlined text), "editable layers", a design from a template, for a client or in their own style, the same design in other formats, or wants to modify or recreate a PSD or PDF they provide. Do not use for a plain image request (PNG/JPG only) with no editable file. Community project, not affiliated with Anthropic or Adobe.
---

# design-to-psd

Community project (MIT), not an official Anthropic or Adobe tool. Everything runs offline with Node 18+: no install, no network.

Scripts live next to this file. `SKILL_DIR` below means this skill's folder.

## 1. Decide what to produce (save work)

| The user asks for… | Flags |
|---|---|
| Photoshop, PSD, Photopea, "calques modifiables" | `--psd` |
| Illustrator, AI, vector, Inkscape | `--illustrator` |
| PDF, print, "pour l'imprimeur", a file to share or email | `--pdf` |
| the printer wants outlined text ("textes vectorisés", "en tracés") | `--pdf-outlines` |
| bleed for a print shop ("fond perdu", "bleed") | add `--bleed 3mm` |
| several of them, or "all formats" | combine flags; `--all` = PSD + Illustrator + PDF |
| only to see the design | none (preview + report only) |

Never produce a format nobody asked for. A preview PNG and `rapport.md` are always written.

Sizes: `--scale 2` (or 3) for high resolution, `--dpi 300` for print (business card, flyer, A4). For anything printed, put `data-dpi="300"` on the root `<svg>`: the PDF then has the real size (2480 px at 300 dpi = 21 cm, `1004×650` = a 85 × 55 mm card). `--scale` only sharpens images, it never enlarges the PDF page.

The PDF keeps real, selectable text with the fonts embedded (only the letters used), vector shapes, gradients and clip paths, and images at their own resolution. Shadows, blurs and masks become 300 dpi images (listed in the report). Colours are RGB: say so if the user mentions a print shop, some ask for CMYK. If a user font's licence forbids embedding, no PDF is made: offer `--pdf-outlines`. Do not route a PDF through Photopea: its PDF export replaces fonts or turns text into drawings. If the user still exports a PDF from Photopea, tell them to tick "vectorize text", untick "rasterize all" and set the margin to 0.

## 2. Draw the design as an SVG that follows the convention

Read `reference/convention-svg.md` before writing the first design of a conversation. The essentials:

- Root `<svg>` with `width`, `height` in px and the same `viewBox`.
- Every element is inside a layer: `<g data-layer="Readable name" data-type="background|text|image|shape|group">`.
- First layer = background. Last layer = top of the stack.
- Name layers in the user's language ("Titre", "Prix", "Photo produit"), unique, never "Layer 1".
- One `<text>` per text layer, one `<tspan x=… dy=…>` per line. Fonts: only the embedded ones (`reference/polices.md`).
- Images embedded as `data:` URIs only. No web links, no scripts, no `<foreignObject>`.
- A shape with one flat colour and no stroke stays an editable shape in Photoshop. Gradients, strokes, shadows and blurs are allowed but become pixels.

Examples of every kind of design: `examples/*.svg` (poster, groups, story, thumbnail with shadow, business card at 300 dpi, wide banner, menu, invitation with script fonts, logo, ebook cover).

### Brand guidelines and the user's own fonts

When the user gives a brand charter or exact colours, follow them exactly: hex colours as given, the charter's rules, its wording. Do not "improve" a charter. Inspiration designs are different: take their identity, not their layout (see section 6).

If the charter uses a font that is not embedded, ask the user for the font file (`.ttf` or `.otf`; not `.woff`/`.woff2`) instead of substituting. Then:

- write `font-family` with the font's family name exactly as the file declares it (run `check` with `--fonts`: the error message lists every usable family);
- pass the file, or the folder of files, to every command with `--fonts` (repeatable):

```bash
node SKILL_DIR/scripts/export.mjs check design.svg --fonts brand-fonts/
node SKILL_DIR/scripts/export.mjs design.svg --psd --fonts brand-fonts/ --out out
```

The PSD then uses the brand font, and the report reminds the user to install the same file on the computer that opens it. Only if the user has no file, use the closest embedded font and say which one.

### Reproduce an existing image exactly

When the user wants an existing document (image or screenshot) rebuilt as layers:

1. Measure in the image the ink box (left, right, top, bottom) and the baseline of every text.
2. Pick font, weight and size with `letter-spacing` at 0, and test with and without kerning (`font-kerning="none"`). Keep the version whose width is closest.
3. Use `letter-spacing` only as a last resort: it fixes both ends but shifts the letters in the middle.
4. Measure widths on the exporter's own preview (`*-apercu.png`), never with another text engine.
5. Overlay the preview on the original and fix every gap larger than 1 px.

## 3. Check, then export

```bash
node SKILL_DIR/scripts/export.mjs check design.svg          # lists layers, or explains each error
node SKILL_DIR/scripts/export.mjs design.svg --psd --out out # only what was asked
node SKILL_DIR/scripts/export.mjs design.svg --pdf --bleed 3mm --out out   # print PDF with bleed
```

If `check` fails, fix the SVG using the messages and run it again. Do not show the user the errors unless you cannot fix them.

Exit codes: `0` done, `1` design to fix, `2` wrong command.

## 4. Edit a PSD or PDF the user provides (reverse direction)

```bash
node SKILL_DIR/scripts/export.mjs import client.psd --out work   # add --fonts … if the user gave the PSD's fonts
node SKILL_DIR/scripts/export.mjs import client.pdf --page 1 --out work   # PDF: --page N (default 1), --dpi 72|150|300
```

A native PDF already holds its texts, fonts, sizes and positions: they are read, not guessed. **If the user gives both a PDF and an image of the same document, use the PDF.** At `--dpi 72`, 1 PDF point = 1 px. The report gives the total page count; import each page you need with `--page N`.

PDF specifics: one `<text>` per line (columns stay apart), subset prefixes are dropped (`ABCDEF+Inter-SemiBold` → `Inter-SemiBold`) and fonts the skill does not embed are replaced by the closest one (listed in the report; ask the user for the font file if it matters). Kerning and letter-spacing are set to match the PDF widths. Flat fills and straight rules become editable shapes; gradients, patterns and unreadable text (no Unicode mapping) become images, never guessed text. A **scanned PDF** (only an image) gives only `client-original.png`: rebuild it with "Reproduce an existing image exactly" above. A password-protected PDF is refused: ask the user for an unprotected copy, never try to bypass the protection.

This writes `work/client.svg` (convention SVG), `client-original.png`, `client-apercu.png` and `import-rapport.md`.

1. Look at `client-original.png` and read `import-rapport.md`.
2. Edit `client.svg` with small targeted edits (text content, colours, positions, new layers). Image layers hold long base64 data: never print the whole file; each layer is on its own line, so edit by line or with search and replace.
3. Export with the flags the user asked for, e.g. `node SKILL_DIR/scripts/export.mjs work/client.svg --psd --out out`.
4. Compare the new preview with the original.

For a PSD: text and flat shapes come back editable. Photos, smart objects and layers with clipping become images. Layer effects and adjustment layers are not kept, and missing fonts are replaced by the closest embedded font: the report lists all of it.

## 5. Templates and client sheets

Use a template when the user wants a ready-made layout (promo, menu, event, business card, story), their own saved template, or the same design again for a client. Full reference: `reference/modeles.md`.

```bash
node SKILL_DIR/scripts/export.mjs modeles                          # what exists (built-in + the user's own)
node SKILL_DIR/scripts/export.mjs champs promo --json              # its fields: required, max length, example
node SKILL_DIR/scripts/export.mjs remplir promo --donnees valeurs.json [--client "Nom du client"] --out out
```

1. **Gather the values.** Put what the user gave you in `valeurs.json` (`{"titre": "…", "prix": "…", "photo": "photo.jpg"}`). If required information is missing, ask **one short question that groups everything missing** (the `remplir` output with exit code 3 is that question, ready to use). Do not ask field by field.
2. **Never invent** a price, a phone number, a date, a time, an address, an e-mail or a link, and never reuse a template's example text as a value. Optional fields the user did not give stay empty: their layer is removed.
3. **Preview first.** Run `remplir` without export flags, show the preview PNG and the notes (shrunk texts, crops, colour changes). Export the final files (`--psd`, `--pdf`, …, same flags as section 1) only once the user is happy.
4. A **TEXT TOO LONG** warning means the text overflows even at the smallest size: tell the user and offer a shorter version; nothing was cut. A text a little long is shrunk automatically (reported).
5. Photos are cropped to their frame without distortion (`{"fichier": "x.jpg", "cadrage": "haut"}` to keep the top). Ask for a larger photo if the report says it will be blurry.

Client sheets are shared with the publier-reseaux skill, which writes the texts of the posts. They (`fiche.json`: nom, logo, couleurs principale/secondaire/texte/fond, polices titre/texte, telephone, adresse, email, site, reseaux) apply to any template with `--client`. Unreadable text on the client's colours is fixed automatically and reported. Save a sheet with `enregistrer-client fiche.json`, a design with `enregistrer-modele design.svg --nom "…"`. They go to the user's own folder (`--dossier`, default `~/design-to-psd`), never inside the skill folder, so updates do not erase them. Ask the user where they want that folder the first time; on claude.ai, give them the saved files to keep.

## 6. Learn and follow the user's style

The goal: the more designs you make together, the less the user has to explain. Do steps 1 and 3 **every time, without being asked**.

1. **Before any design**, find the user's folder (section 5; in a shared project, look there first for `styles/`), run `styles`, and read the style of the brand concerned with `style "<name>"`. The request only needs a subject ("a post for 8 March"): take format, tone, fonts, colours, recurring details and the kind of picture from the style. Ask only for facts you cannot know (a date, a price), never for a preference the style already answers.
2. **Look at the same kind of design** in the style (greetings, quote, event…): start from what was kept, avoid what was rejected. Nothing yet for this kind: use the rules and the habits, and offer 2 or 3 clearly different directions, so the choice teaches something.
3. **After each reaction** ("I like the first", "no", "the title is cut", a list of the ones they picked), record it at once:

```bash
node SKILL_DIR/scripts/export.mjs retour "Ma marque" a.psd b.psd --verdict retenu --type "voeux" --idee "grande année derrière un groupe qui rit"
node SKILL_DIR/scripts/export.mjs retour "Ma marque" c.psd --verdict refuse --type "voeux" --idee "fond dégradé sans photo" --remarque "ce n'est pas bon"
node SKILL_DIR/scripts/export.mjs retour "Ma marque" --note "Jamais de personne coupée"      # a rule for every design
```

   `--verdict`: `retenu`, `refuse` or `corriger`. `--remarque` is the user's own words; `--idee` is your one-line description. The style is created if it does not exist. Silence is not approval: record only what the user said. A remark about one design stays a `--remarque`; it becomes a `--note` when the user states it as a rule or makes it twice. When a wish contradicts an old rule, remove that one with `--oublier "words of the rule"`. Then tell the user in one line what you learnt, so they can correct it.

Styles, client sheets and the user's designs are private. Never put them in the skill folder or in a public repository.

### Learn from designs the user gives

When the user gives designs they made or like ("voilà mes anciens designs", "inspire-toi de ça", "garde mon style"), build a style profile, then use it for their next designs. Full reference: `reference/style.md`.

```bash
node SKILL_DIR/scripts/export.mjs analyser-style ancien1.psd ancien2.pdf inspiration.jpg --nom "Mon style" --note "Titres toujours en gras"
node SKILL_DIR/scripts/export.mjs style "Mon style"     # read it before drawing
```

- Turn every preference the user states ("plus de gras", "toujours du jaune", "beaucoup d'espace") into a `--note`: rules always win over what was measured. Look at pictures yourself and add what you see as notes; only their colours are read automatically.
- Before a new design, if the user has a style (`styles` lists them), read it and follow it: rules first, then fonts, weights, capitals, size ratio, colours by role, alignment, margins. The current request wins where it differs.
- Templates: `remplir <modèle> … --style "Mon style"` (a client sheet with `--client` wins over the style).
- **Never copy a reference layout.** Inspirations give the identity (colours, fonts, logo use, tone, recurring details such as a footer band or quote marks), never the composition. Each new design needs its own layout: do not reuse a reference's placement of photo, title, boxes and footer, even with other photos and words. Before exporting, compare each design with every reference: if one has the same arrangement, redesign it. Also vary layouts inside a batch. This does not apply when the user asks to reproduce or edit a given design (section "Reproduce an existing image exactly").

## 7. The same design in other formats

When the user wants a design for several networks or formats ("décline-le", "en story", "pour chaque réseau"):

```bash
node SKILL_DIR/scripts/export.mjs decliner affiche.psd --reseaux facebook,instagram,x,story --out out   # .svg, .psd, .pdf
node SKILL_DIR/scripts/export.mjs decliner affiche.svg --formats portrait,story,paysage --psd --out out
```

It writes one ready-to-publish PNG and one editable SVG per format, says which file goes on which network, and lists what to check. The design is recomposed, not cropped. **Look at every picture before giving it**: the layout is computed, the judgement is yours. Read `reference/decliner.md` to fix what looks wrong. A PNG or JPEG has no layers: it is only placed whole on a blurred background, so look for the PSD, PDF or SVG first.

## 8. What to tell the user

Answer in the user's language. Give the files, then in a few lines:

- what is editable (texts, shapes) and what is an image, and why (from `rapport.md`);
- the fonts to install (free, links in the report) before opening the file;
- Photoshop may say some text layers "need to be updated": click **Update**, it is normal (text may move by a pixel or two);
- Illustrator: open the SVG, then File > Scripts > Other Script… and choose `calques-illustrator.jsx` to get one layer per group;
- Photopea (free, in the browser) opens the PSD too.
- PDF: page size, fonts embedded (nothing to install), what became an image, RGB colours (from the PDF part of `rapport.md`).

Details on what cannot be kept editable: `reference/limites.md`.
