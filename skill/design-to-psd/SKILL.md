---
name: design-to-psd
description: Turns a design (poster, social post, story, thumbnail, banner, flyer, menu, invitation, business card, logo, book cover) into a layered Photoshop PSD with editable text and shapes, and/or an Illustrator-ready SVG with named layers. Also opens an existing PSD so it can be edited and exported again. Use when the user asks for a PSD, a Photoshop or Photopea file, an Illustrator/AI/vector file with layers, "editable layers", or wants to modify a PSD they provide. Do not use for a plain image request (PNG/JPG only) with no editable file. Community project, not affiliated with Anthropic or Adobe.
---

# design-to-psd

Community project (MIT), not an official Anthropic or Adobe tool. Everything runs offline with Node 18+: no install, no network.

Scripts live next to this file. `SKILL_DIR` below means this skill's folder.

## 1. Decide what to produce (save work)

| The user asks for… | Flags |
|---|---|
| Photoshop, PSD, Photopea, "calques modifiables" | `--psd` |
| Illustrator, AI, vector, Inkscape | `--illustrator` |
| both, or "all formats" | `--all` |
| only to see the design | none (preview + report only) |

Never produce a format nobody asked for. A preview PNG and `rapport.md` are always written.

Sizes: `--scale 2` (or 3) for high resolution, `--dpi 300` for print (business card, flyer, A4).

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

When the user gives a brand charter, inspirations or exact colours, follow them exactly: hex colours as given, their layout, their wording. Do not "improve" a charter.

If the charter uses a font that is not embedded, ask the user for the font file (`.ttf` or `.otf`; not `.woff`/`.woff2`) instead of substituting. Then:

- write `font-family` with the font's family name exactly as the file declares it (run `check` with `--fonts`: the error message lists every usable family);
- pass the file, or the folder of files, to every command with `--fonts` (repeatable):

```bash
node SKILL_DIR/scripts/export.mjs check design.svg --fonts brand-fonts/
node SKILL_DIR/scripts/export.mjs design.svg --psd --fonts brand-fonts/ --out out
```

The PSD then uses the brand font, and the report reminds the user to install the same file on the computer that opens it. Only if the user has no file, use the closest embedded font and say which one.

## 3. Check, then export

```bash
node SKILL_DIR/scripts/export.mjs check design.svg          # lists layers, or explains each error
node SKILL_DIR/scripts/export.mjs design.svg --psd --out out # only what was asked
```

If `check` fails, fix the SVG using the messages and run it again. Do not show the user the errors unless you cannot fix them.

Exit codes: `0` done, `1` design to fix, `2` wrong command.

## 4. Edit a PSD the user provides (reverse direction)

```bash
node SKILL_DIR/scripts/export.mjs import client.psd --out work   # add --fonts … if the user gave the PSD's fonts
```

This writes `work/client.svg` (convention SVG), `client-original.png`, `client-apercu.png` and `import-rapport.md`.

1. Look at `client-original.png` and read `import-rapport.md`.
2. Edit `client.svg` with small targeted edits (text content, colours, positions, new layers). Image layers hold long base64 data: never print the whole file; each layer is on its own line, so edit by line or with search and replace.
3. Export with the flags the user asked for, e.g. `node SKILL_DIR/scripts/export.mjs work/client.svg --psd --out out`.
4. Compare the new preview with the original.

Text and flat shapes come back editable. Photos, smart objects and layers with clipping become images. Layer effects and adjustment layers are not kept, and missing fonts are replaced by the closest embedded font: the report lists all of it.

## 5. What to tell the user

Answer in the user's language. Give the files, then in a few lines:

- what is editable (texts, shapes) and what is an image, and why (from `rapport.md`);
- the fonts to install (free, links in the report) before opening the file;
- Photoshop may say some text layers "need to be updated": click **Update**, it is normal (text may move by a pixel or two);
- Illustrator: open the SVG, then File > Scripts > Other Script… and choose `calques-illustrator.jsx` to get one layer per group;
- Photopea (free, in the browser) opens the PSD too.

Details on what cannot be kept editable: `reference/limites.md`.
