# design-to-psd

[🇫🇷 Français](README.md) · 🇬🇧 English

[![Tests](https://github.com/Majestymousto/skill-claude-psd/actions/workflows/tests.yml/badge.svg)](https://github.com/Majestymousto/skill-claude-psd/actions/workflows/tests.yml)

**Turns a design made with Claude into a layered Photoshop PSD, and into an SVG for Illustrator. Also reopens an existing PSD so Claude can edit it.**

Ask Claude for a visual (poster, flyer, 1080 × 1080 post, story, YouTube thumbnail, business card…) and get a clean PSD: every element is a well-named layer ("Title", "Price", "Product photo"), text stays editable text, and shape colours change in one click.

> Community project, open source (MIT), **not affiliated with Anthropic or Adobe**.

## Status

Version 0.16.0: the skill works. Version 1.0 will follow the full manual test pass (Photoshop, Illustrator, Inkscape, GIMP, three Claude surfaces), see [docs/recette.md](docs/recette.md).

## Install

**Claude Code**:

```
/plugin marketplace add Majestymousto/skill-claude-psd
/plugin install design-to-psd@design-to-psd
```

**With the community `skills` tool** (Claude Code, Cursor, Codex…):

```bash
npx skills add Majestymousto/skill-claude-psd
```

**By hand**: copy `skill/design-to-psd` into `~/.claude/skills/` (or `.claude/skills/` in your project).

**claude.ai, with automatic updates (recommended)**: Customize > Plugins > Add > Add marketplace, type `Majestymousto/skill-claude-psd`, add the **design-to-psd** plugin, then turn on **Sync automatically** for the marketplace. New versions arrive by themselves (**Check for updates** forces it). Claude Code also gets the plugins of your claude.ai account.

**claude.ai, by hand**: download `design-to-psd.zip` from [Releases](https://github.com/Majestymousto/skill-claude-psd/releases), then Customize > Skills > add. You will have to repeat this for every version.

Then just ask: "Make a poster for my shop, as a PSD" or "Change the price in this PSD".

## What you get

Only what you ask for:

- `name.psd` (when you mention Photoshop or PSD): separate named layers, editable text, editable shapes
- `name-illustrator.svg` + `calques-illustrator.jsx` (when you mention Illustrator): editable text, groups turned into layers by the script
- always: `name-apercu.png` (preview) and `rapport.md` (what is editable, what is an image and why, fonts to install)

## Templates and client sheets

5 ready-to-fill templates: **promo** (square post), **menu** (A4), **event** (poster), **business card** (85 × 55 mm) and **story**. Give the texts and the photo: a slightly long text is shrunk, a text that is too long is reported (never cut), the photo is cropped without distortion. If required information is missing, Claude asks one single question, and never invents a price, a phone number or a date. A **client sheet** (name, logo, colours, fonts, phone, address, social accounts) applies to any template, with a legibility check of the text on the client's colours. You can save your own designs as templates. Personal templates and sheets live in your own folder (`~/design-to-psd` by default), not in the skill. Details: [reference/modeles.md](skill/design-to-psd/reference/modeles.md).

## One design, every network

`decliner` (or `adapt`) lays a SVG, PSD or PDF out again as a portrait, story, landscape or square version, with undistorted photos and editable text. Look at every picture before publishing. The [publier-reseaux](https://github.com/Majestymousto/publier-reseaux) skill writes the texts of the posts and shares the same client sheets. Details: [reference/decliner.md](skill/design-to-psd/reference/decliner.md).

## Your style

Give Claude designs you made or like (SVG, PSD, PDF, PNG, JPG) and your rules: it builds a **style profile** (fonts, weights, capitals, title/body ratio, colours, alignment, margins, corners, shadows) and uses it for your next designs and templates. Your rules always come first. It also learns from every reaction: what you keep, reject or want changed is recorded by kind of design with the `retour` command, and used next time. Details: [reference/style.md](skill/design-to-psd/reference/style.md).

## Your brand, your fonts

Give Claude your brand guidelines, colours and inspirations. If your brand uses a font that is not among the 14 embedded ones, **attach its `.ttf` or `.otf` file**: the PSD uses your brand font (text stays editable), and the report reminds you to install the same file on the computer that opens the PSD (`--fonts file-or-folder`).

## Reverse direction: edit an existing PSD

Give Claude a PSD and ask for a change ("change the price", "make a story version", "make it red"). The skill reads the PSD as layers, Claude edits it, and you get a new layered PSD and a preview.

- **Texts** and **flat-colour shapes** come back editable.
- Photos, smart objects and layers with effects come back as images, in place.
- A missing font is replaced by the closest of the 14 embedded fonts (Arial → Inter, Times → Lora…), and the report says so.
- Layer effects (shadow, stroke…) and adjustment layers are not kept: the report says so too.

```bash
node skill/design-to-psd/scripts/export.mjs import client.psd                # → client.svg to edit + original image + report
node skill/design-to-psd/scripts/export.mjs client-import/client.svg --psd   # → new PSD + preview
```

## PDF export (print or share)

```bash
node skill/design-to-psd/scripts/export.mjs design.svg --pdf --out out              # faithful PDF
node skill/design-to-psd/scripts/export.mjs design.svg --pdf --bleed 3mm --out out  # with bleed for the print shop
node skill/design-to-psd/scripts/export.mjs design.svg --pdf-outlines --out out     # outlined letters
```

- **Real, selectable text**, fonts embedded (only the letters used): nothing to install, no Helvetica fallback.
- Shapes, gradients and clip paths as **vectors**; shadows and blurs as 300 dpi images.
- Images at their original resolution, transparency kept.
- **Real size** with `data-dpi="300"` on the `<svg>` (2480 px = 21 cm). `--scale` never enlarges the page.
- RGB colours (some print shops ask for CMYK: the report says so).
- `--all` makes PSD + Illustrator + PDF.

Why not Photopea? Its PDF export replaces fonts with Helvetica or turns text into drawings. If you must use it: tick "vectorize text", untick "rasterize all" and set the margin to 0.

### From a PDF

A native PDF (exported from Word, InDesign, Canva…) already holds its texts, fonts, sizes and positions: the skill **reads** them instead of guessing from an image. If you have both the PDF and an image of the same document, give the PDF.

```bash
node skill/design-to-psd/scripts/export.mjs import client.pdf --page 1 --out work   # --dpi 150 for more pixels
```

- One text line = one editable text layer (columns stay apart), with matching kerning and spacing.
- Flat fills and rules become editable shapes, images stay images, gradients become images.
- A font the skill does not embed is replaced by the closest one, and the report says so.
- Scanned PDF (just an image): only the original image is produced; Claude then rebuilds the design by hand.
- Password-protected PDF: refused with a clear message.

## How it works

Claude draws the design as an SVG following one simple rule: each layer is a `<g data-layer="Name" data-type="…">` group. Full convention: [skill/design-to-psd/reference/convention-svg.md](skill/design-to-psd/reference/convention-svg.md). An offline Node script reads the SVG, checks the rule, renders each layer and writes the PSD. No install, no network, Node 18+, and it runs inside the claude.ai sandbox.

## Examples

10 ready-to-export designs in [`examples/`](examples/): promo poster, post with groups, story, YouTube thumbnail (shadows, gradient), business card at 300 dpi, wide banner, menu, invitation (script fonts), logo, ebook cover.

## Development

```bash
npm install
npm test                                        # automated tests (also run on every commit, Node 18/20/22)
npm run build                                   # builds skill/design-to-psd/scripts/export.mjs (self-contained)
node src/cli.mjs my-design.svg --psd            # PSD + preview + report
node src/cli.mjs my-design.svg --illustrator    # Illustrator SVG + layer script + preview + report
node src/cli.mjs my-design.svg --all --scale 2  # everything, double resolution
node src/cli.mjs import file.psd                # reverse direction
node src/cli.mjs import file.pdf --page 1       # reverse direction from a PDF
node src/check.mjs my-design.svg --lang en      # check a design and list its layers
```

Stack: [ag-psd](https://github.com/Agamnentzar/ag-psd) (MIT), [@resvg/resvg-wasm](https://github.com/yisibl/resvg-js) (MPL-2.0), [@xmldom/xmldom](https://github.com/xmldom/xmldom) (MIT), jpeg-js (BSD-3), and 14 free SIL OFL 1.1 font families ([list](skill/design-to-psd/reference/polices.md)).

## Contributing

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) (in French, English pull requests are fine too) and the [code of conduct](CODE_OF_CONDUCT.md). Security issues: [SECURITY.md](SECURITY.md). History: [CHANGELOG.md](CHANGELOG.md).

## License

Code under the [MIT licence](LICENSE). Fonts under the SIL Open Font License 1.1 (`skill/design-to-psd/fonts/licences/`). Bundled libraries: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Photoshop and Illustrator are trademarks of Adobe. Claude is a trademark of Anthropic. This project is not affiliated with either company.
