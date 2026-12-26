# Limits: what stays editable, what becomes an image

## Photoshop (PSD)

| In the SVG | In the PSD |
|---|---|
| `<text>` with an embedded font | Editable text layer (font, size, colour, alignment, letter spacing, line spacing) |
| Shape with one flat colour, no stroke (`rect`, `circle`, `ellipse`, `polygon`, `path`) | Shape layer: double-click the thumbnail to change the colour |
| Shape with a stroke, several colours, a gradient, transparency | Image layer (looks right, not editable as a shape) |
| `filter` (shadow, blur), `mask`, `clip-path` | Drawn into the layer's pixels |
| `<image>` | Image layer |
| `data-type="group"` | Open layer group |
| `opacity`, `mix-blend-mode`, `data-hidden`, `data-locked` | Same setting on the layer |

Known behaviours:

- **"Some text layers need to be updated"**: Photoshop redraws text with its own engine. Click **Update**. The text can move by 1 or 2 pixels and line breaks are kept.
- **Missing font**: Photoshop substitutes a font and shows a warning. Install the fonts listed in the report first. Embedded fonts are free (OFL); fonts the user provided with `--fonts` must be installed from their own file.
- One style per text layer: a single `<text>` cannot mix sizes or colours. Use two text layers.
- Vertical text, text on a path and rotated characters are refused.
- File size: the PSD stores every layer in full. A very large canvas at `--scale 3` can pass 25 MB, then the file is compressed automatically (claude.ai download limit: 30 MB).

## Illustrator (SVG + script)

- Illustrator opens the SVG with everything in a single "Layer 1". The script `calques-illustrator.jsx` (File > Scripts > Other Script…) turns each top-level group into a named layer.
- Texts stay editable, shapes stay vectors, gradients stay gradients.
- Filters (shadow, blur) are imported as SVG filters: they display, but Illustrator may rasterise them on export.
- Inkscape opens the SVG directly, with named groups.

## Reverse direction (PSD → SVG → PSD)

| In the PSD | After import |
|---|---|
| Text layer | Editable text; missing font replaced by the closest embedded one |
| Shape layer, flat colour, no stroke | Editable shape |
| Group | Group |
| Pixel layer, smart object | Image (with its mask applied) |
| Clipped layer | Image cut to its base layer |
| Layer effects (shadow, stroke, glow, overlay) | Not kept (listed in the report) |
| Adjustment layers (curves, levels…) | Skipped (listed in the report) |
| Paragraph (box) text | Approximate position; only manual line breaks are kept |
| Several styles in one text | One style kept |

## Reverse direction from a PDF (PDF → SVG → PSD)

If the user has both the PDF and an image of the same document, use the PDF: its texts, fonts, sizes and positions are read exactly instead of being estimated from pixels.

| In the PDF | After import |
|---|---|
| Text with a Unicode mapping | Editable text, one `<text>` per line; columns are not merged |
| Font embedded in the skill (subset prefix removed) | Same font, weight and PostScript name |
| Other font | Closest embedded font (listed in the report); provide the font file with `--fonts` to keep it |
| Letter spacing | `font-kerning` and `letter-spacing` chosen to match the PDF widths |
| Flat fill (rectangle, circle, path) | Editable shape |
| Straight stroked line (rule) | Filled rectangle, editable |
| Other stroked path | Shape with a stroke: editable in the SVG, image in the PSD |
| Image | Image (embedded PNG) at its original resolution, transparency kept |
| Gradient, pattern, shading, complex effect | Image cut from the page render (listed in the report) |
| Text without a Unicode mapping | Image, listed in the report: the content is never guessed |
| Scanned page (an image, no text) | Only `*-original.png`: rebuild with the "reproduce an existing image" method |
| Password-protected PDF | Refused with a clear message, no bypass |
| Several pages | One page per import (`--page N`, default 1); the report gives the page count |
| Rotation, CropBox | Applied: the SVG has the size and orientation of the page as displayed |
| Size | `--dpi 72` (default) = 1 px per point; `--dpi 150` or `300` for more pixels; written as `data-dpi` in the SVG |
| Font name with an app prefix (`InvoiceInter-SemiBold`) | Recognised family and weight (Inter 600) |

## PDF (`--pdf`)

| In the design | In the PDF |
|---|---|
| Text | Real, selectable text; font embedded as a subset (only the letters used); weight, kerning, letter-spacing, alignment and accents kept |
| Text, `--pdf-outlines` | Letters as vector paths (not selectable), for a printer that asks for it |
| Text with a shadow or filter | Shadow as a 300 dpi image, real text on top |
| Flat or gradient shape, stroke, dashes, clip path | Vector |
| Shape with filter (blur, shadow), mask or pattern | Image at 300 dpi or more |
| Embedded PNG or JPEG image | The original file, at its own resolution, transparency kept |
| Hidden layer | Left out |
| Page size | `data-dpi` (or `--dpi`); `--scale` never enlarges the page |
| `--bleed 3mm` | Page larger by 3 mm per side, trim box set; a flat or gradient background is extended; any other shape or image that touches the edge without going past it is named in a warning |
| Font whose licence forbids embedding | No PDF; use `--pdf-outlines` or another font |
| Colours | RGB (sRGB), no CMYK conversion |

Photopea's own PDF export replaces fonts (Helvetica) or turns text into drawings: use `--pdf`. If a PDF must come from Photopea anyway: tick "vectorize text", untick "rasterize all", margin 0.

## Other formats (`decliner`)

The layout is computed from the position of the layers, not from their meaning: check every picture. A flat PNG or JPEG cannot be recomposed. A layer with a clip path, a filter or a rotation is moved as one block.
