# The same design in other formats (décliner)

```bash
node SKILL_DIR/scripts/export.mjs decliner design.svg|.psd|.pdf|.png [--reseaux …] [--formats …] [--cadrage …] [--psd --pdf --illustrator] [--out dir] [--json]
```

English aliases: `adapt`, `--networks`, `--crop`, formats `landscape` and `square`. Without `--reseaux` or `--formats`: portrait, story and landscape.

| Format | Size | Networks |
|---|---|---|
| `portrait` | 1080 × 1350 | facebook, instagram, linkedin |
| `paysage` | 1600 × 900 | x |
| `story` | 1080 × 1920 | story (Instagram, Facebook, WhatsApp status), tiktok |
| `carre` | 1080 × 1080 | |
| original | unchanged | whatsapp (channel), qwiper |

Output: `<name>-<format>.png` (ready to publish), `<name>-<format>.svg` (to edit), the files asked for, and `declinaisons.md`.

## What it does

- Background, photos and fades fill the new page; a photo is cropped by its frame, never stretched. `--cadrage haut|bas|gauche|droite` chooses the part to keep.
- A band at the top or bottom stays on its edge at full width.
- The content moves in rigid rows (a text stays on its button, a logo beside its title). Small gaps are kept, the free height goes to the large ones.
- Story: a photo that filled one side goes above the text. Nothing readable in the top 270 px or bottom 310 px, which the apps cover with their buttons.
- Landscape without a full-page photo: pictures on one side, words on the other.

## Check every picture

Open each PNG next to the original. The notes marked `!` (off the page, under the app's buttons, small, overlapping, low contrast) are measured; these are not, so look for them:

- a logo or a text over a face or over the main subject: try another `--cadrage`, or move the row;
- the subject of the photo cut off: another `--cadrage`;
- a photo washed out in landscape, because the original fades it to white (or dark) under a text placed at the bottom: draw this format as two sides. The words on the left on the plain colour, the photo on the right, cropped on its subject, and a horizontal gradient from the plain colour to transparent between them;
- a large empty area: enlarge the title or the main block;
- a landscape version where everything is small: enlarge the title, shorten or remove a secondary text only if the user agrees.

To fix one, edit its SVG and export it again. Each layer carries a `transform="translate(x y) scale(s)"`: change it there, and move the layers that go together by the same amount.

```bash
node SKILL_DIR/scripts/export.mjs out/affiche-story.svg --psd --out out
```

This export names its preview `affiche-story-apercu.png`: replace `affiche-story.png` with it. If the automatic layout does not suit the design at all, draw that format yourself with the same texts, photos, colours and fonts.

A `!` note is not always a fault: a decorative quote mark with low contrast can stay.
