# SVG convention for design-to-psd

Every design meant for export is a single SVG file that follows these rules. The exporter refuses a file that breaks a rule and prints what to fix. Write the design this way from the start: do not draw first and convert later.

## 1. The root `<svg>`

```xml
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
```

For print: `<svg … width="2480" height="3508" viewBox="0 0 2480 3508" data-dpi="300">` (A4).

- `width` and `height` are plain numbers in pixels (no `mm`, `%`, `em`). `px` is tolerated.
- `viewBox` is `0 0 width height` with the same numbers. No hidden scaling.
- Maximum 30,000 px per side.
- Add `xmlns:xlink` only if you use `xlink:href`.

- Optional `data-dpi="300"`: the real size of the design, used for the PDF page size and the PSD resolution (2480 px at 300 dpi = 210 mm; with `--scale 2` the PSD is 600 dpi, same size on paper). With `data-dpi`, a page within 0.1 mm of a half millimetre is rounded to it (1004 px = 85 mm); without it the size is exact. Without it, `--dpi` is used (72 by default: 1 px = 1 point).

Common sizes: square post 1080×1080, story 1080×1920, YouTube thumbnail 1280×720, A4 at 300 dpi 2480×3508, business card 85×55 mm at 300 dpi 1004×650.

## 2. Layers

Every visible element lives inside a layer. A layer is a `<g>` with two attributes:

```xml
<g data-layer="Readable name" data-type="text"> … </g>
```

- **Order** — the first layer in the file is the bottom of the Photoshop stack, the last one is on top.
- **First layer** — the background, `data-type="background"`.
- **Nothing outside a layer** — only `<defs>`, `<title>`, `<desc>` and `<metadata>` may sit directly under `<svg>` next to layers.
- **Names** — written in the user's language ("Titre", "Prix", "Photo produit"), 1 to 64 characters, no duplicate among siblings. Never "Layer 1", "g12" or "Group".
- **Groups** — a `data-type="group"` layer contains only other layers. It becomes an open Photoshop group.

### Layer types

| `data-type` | Must contain | Becomes in Photoshop |
|---|---|---|
| `background` | one `<rect>` covering the canvas (flat colour or gradient) | Image layer "Fond" |
| `text` | exactly one `<text>`, nothing else | Editable text layer |
| `image` | one `<image>` (optionally clipped) | Image layer |
| `shape` | shapes: `rect`, `circle`, `ellipse`, `polygon`, `polyline`, `path`, `line` | Shape layer (flat fill) or image layer |
| `group` | other layers only | Layer group |

### Optional layer attributes

| Attribute | Values | Effect |
|---|---|---|
| `data-hidden` | `true` | Layer exported but hidden |
| `data-locked` | `true` | Layer locked in Photoshop |
| `opacity` | 0 to 1 | Layer opacity |
| `style="mix-blend-mode: …"` or `mix-blend-mode` | `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, `exclusion`, `hue`, `saturation`, `color`, `luminosity` | Blend mode |

## 3. Text

- Real `<text>` only, never text converted to paths.
- One `<text>` per text layer. Several lines: one `<tspan>` per line with the same `x` and a `dy`:

```xml
<g data-layer="Slogan" data-type="text">
  <text x="540" y="400" text-anchor="middle" font-family="Montserrat" font-weight="700" font-size="64" fill="#FFFFFF">
    <tspan x="540" dy="0">Première ligne</tspan>
    <tspan x="540" dy="76">Deuxième ligne</tspan>
  </text>
</g>
```

- Allowed attributes (on `<text>`, or on a parent `<g>`): `font-family`, `font-weight`, `font-style`, `font-size`, `fill`, `text-anchor` (`start`, `middle`, `end`), `letter-spacing`, `font-kerning`, `opacity`.
- `font-kerning`: `auto` (default) or `normal` keeps the font's kerning; `none` turns it off. Write it as an attribute (`font-kerning="none"`) or in `style="font-kerning:none"`, on the `<text>` or on a parent `<g>`. The preview and the PSD follow it (`none` exports with automatic kerning off and kerning 0, so Photoshop does not reapply it). Use `none` when the original document was set without kerning: it changes the width of a line by a few pixels (for example 228 px with kerning, 233 px without, for a 25-character date in Inter 18.75 px).
- `font-family` must be one of the embedded fonts (see `polices.md`). Write the family name only, without fallbacks like `, sans-serif`.
- `font-size` in pixels.
- Forbidden: vertical text (`writing-mode`), text on a path (`<textPath>`), rotated characters (`rotate`).

## 4. Images

- Embedded only: `href="data:image/png;base64,…"` or `data:image/jpeg;base64,…`. No web links, no file paths.
- `x`, `y`, `width`, `height` required.
- To crop an image, use a `<clipPath>` defined in `<defs>` and referenced from the `<image>` or its layer.

## 5. Forbidden everywhere

- `<foreignObject>`, `<script>`, `<iframe>`, event attributes (`onclick`, `onload`…).
- External CSS: `<link>`, `@import`, `<style>` that loads a URL. Inline `style="…"` attributes are fine.
- `<use>` that points to another file (`href="autre.svg#id"`). `<use href="#id">` inside the same file is fine.
- Any URL to the web (`http://`, `https://`) except the `xmlns` namespaces.

## 6. Effects

Gradients, shadows (`filter`), blurs, clip paths and masks are allowed. They are drawn into the layer's pixels: the result looks right but the effect itself is not editable in Photoshop. The export report lists them.

## 7. Complete example

```xml
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
  <g data-layer="Fond" data-type="background"><rect width="1080" height="1080" fill="#0E3B2E"/></g>
  <g data-layer="Photo produit" data-type="image"><image href="data:image/png;base64,..." x="140" y="220" width="800" height="600"/></g>
  <g data-layer="Bandeau" data-type="group">
    <g data-layer="Forme bandeau" data-type="shape"><rect x="0" y="860" width="1080" height="220" fill="#F2B705"/></g>
    <g data-layer="Prix" data-type="text"><text x="540" y="1000" text-anchor="middle" font-family="Montserrat" font-weight="800" font-size="96" fill="#0E3B2E">5 000 FCFA</text></g>
  </g>
  <g data-layer="Titre" data-type="text"><text x="540" y="150" text-anchor="middle" font-family="Montserrat" font-weight="700" font-size="80" fill="#FFFFFF">Promo de Noël</text></g>
</svg>
```

## 8. Checklist before export

1. Root has equal `width`/`height`/`viewBox`.
2. First layer is the background.
3. Every element is inside a `data-layer` group with a readable, unique name.
4. Every text is a `<text>` with an embedded font.
5. Every image is a `data:` URI.
6. Nothing from the forbidden list.
