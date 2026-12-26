# Templates (modèles) and client sheets (fiches clients)

A template is an ordinary convention SVG (`convention-svg.md`) whose fillable layers carry `data-champ`. It previews and exports like any design: its texts are the examples.

## Commands

```bash
node SKILL_DIR/scripts/export.mjs modeles                         # list built-in and personal templates
node SKILL_DIR/scripts/export.mjs champs promo                    # fields of a template (--json for the full list)
node SKILL_DIR/scripts/export.mjs remplir promo --donnees valeurs.json [--client "Boulangerie Soleil"] --out out
node SKILL_DIR/scripts/export.mjs remplir promo --donnees valeurs.json --client soleil.json --psd --pdf --out out
node SKILL_DIR/scripts/export.mjs enregistrer-modele mon-design.svg --nom "Affiche fête"
node SKILL_DIR/scripts/export.mjs enregistrer-client fiche.json
node SKILL_DIR/scripts/export.mjs clients
```

English aliases: `templates`, `fields`, `fill --data`, `save-template --name`, `save-client`, `clients`, `--library`, `--replace`.

- `remplir` without export flags writes only the filled SVG, the preview PNG and `rapport.md`: show that preview first, export (`--psd`, `--pdf`, `--illustrator`, `--all`, `--bleed`, `--scale`…) once the user agrees.
- Exit code **3** = required information missing. The output is one sentence listing everything missing (`--json`: `missing` + `question`). Ask the user that one question; never fill the gaps yourself.
- `--sans-correction` keeps unreadable text colours as they are (only reported).

## The user's folder (personal templates and client sheets)

`--dossier D`, else the environment variable `DESIGN_TO_PSD_DOSSIER`, else `~/design-to-psd`. It holds `modeles/*.svg` and `clients/*.json` (with copied logos and font files). A folder inside the skill folder is refused: a skill update would erase it. A personal template with the same name as a built-in one wins.

On claude.ai the sandbox is temporary: give the user the saved files (template SVG, sheet JSON) so they can bring them back next time.

## Built-in templates

| Name | Size | Required fields |
|---|---|---|
| `promo` | 1080 × 1080 post | titre, prix, photo |
| `menu` | A4 at 150 dpi | nom, plat_1, prix_1 (each `prix_N` is required when `plat_N` is given) |
| `evenement` | 1080 × 1350 poster | titre, date, lieu |
| `carte-de-visite` | 85 × 55 mm at 300 dpi | nom_contact, telephone |
| `story` | 1080 × 1920 | titre, photo |

## Field attributes (on the layer `<g>`)

| Attribute | Meaning |
|---|---|
| `data-champ="titre"` | field name (key in the data JSON) |
| `data-champ-libelle="Titre"` | label used in the question to the user |
| `data-champ-requis="oui"` | required: the fill stops if it has no value |
| `data-champ-requis-si="plat_2"` | required only when that other field has a value |
| `data-champ-genre="prix"` | `texte`, `prix`, `date`, `heure`, `telephone`, `email`, `adresse`, `lien`, `photo`, `logo`. Prices, dates, times, phone numbers, e-mails, addresses and links are **never invented** |
| `data-champ-max="40"` | advised maximum length (characters). Longer text is kept whole and reported |
| `data-champ-exemple="…"` | example shown by `champs`. Never used as a value |
| `data-champ-largeur="900"` | text box width in px (default: from the text position to 6 % from the edge) |
| `data-champ-lignes="2"` | maximum number of lines (word wrap) |
| `data-champ-taille-min="0.75"` | smallest size, as a fraction of the template size |
| `data-champ-ancrage="haut"` | `haut` keeps the first baseline, `bas` the last one, `milieu` the centre |
| `data-champ-majuscules="oui"` | text written in capitals |
| `data-champ-ajustement="remplir"` | image: `remplir` (cover, cropped, never stretched) or `contenir` (whole image, for logos) |
| `data-champ-defaut="garder"` | no value: keep the template's own content (else an empty optional field removes its layer) |
| `data-champ-si="logo"` | on any layer: removed when that field is empty (the white box behind a logo, the line under a dish…) |

Text that is too long: the size goes down step by step (2 %) to `taille-min`, wrapping words over the allowed lines. If it still does not fit, the whole text is kept at the smallest size and a **TEXT TOO LONG** warning (console and report) gives the overflow and a target length. Text is never cut.

Photo values: `"photo": "plage.jpg"` or `{ "fichier": "plage.jpg", "cadrage": "haut" }` (`centre`, `haut`, `bas`, `gauche`, `droite`). Paths are relative to the data JSON. JPEG and PNG only; the original file is embedded (no re-encoding) and cropped by the frame. A photo too small for its frame is reported.

## Client sheet

```json
{
  "nom": "Boulangerie Soleil",
  "logo": "logo.png",
  "couleurs": { "principale": "#FFD23F", "secondaire": "#EE4266", "texte": "#2B2B2B", "fond": "#FFF6D5" },
  "polices": { "titre": "Playfair Display", "texte": { "famille": "Ma Police", "fichiers": ["MaPolice-Regular.ttf", "MaPolice-Bold.ttf"] } },
  "telephone": "+227 96 12 34 56", "adresse": "Avenue de la Mairie, Niamey", "email": "", "site": "", "slogan": "",
  "reseaux": { "instagram": "@boulangerie.soleil", "facebook": "", "tiktok": "", "whatsapp": "", "linkedin": "", "x": "" }
}
```

- Optional fields used by the publier-reseaux skill for the texts of the posts: `ton`, `hashtags`, `liens`, `publier_sur`, `regles`, `ecriture`. This skill never changes them: replacing a sheet with `--remplacer` keeps the ones the new sheet does not give.
- `logo` can also be a `data:` URI, so one JSON file can hold the whole sheet.
- Fields named `nom`, `entreprise`, `telephone`, `adresse`, `email`, `site`, `slogan`, `logo`, `instagram`, `facebook`, `tiktok`, `whatsapp`, `linkedin`, `x` take the sheet's value when the data JSON has none. The data JSON always wins.
- In a template, `data-couleur="principale"` (fill, or `stop-color` on a gradient `<stop>`), `data-couleur-trait="…"` (stroke) and `data-police="titre"` (font family, on a text layer) mark what a sheet changes. Roles: `principale`, `secondaire`, `texte`, `fond` (any other name works too).
- A font that is neither embedded nor given as a file is not used (reported); the template's font stays. The closest weight the font really has is used.
- **Legibility**: after filling, every text is compared with what is behind it. Below 3:1 (large text) or 4.5:1 (small text), its colour becomes the first readable one among the sheet's `texte`, `fond`, `principale`, then white or near-black. Each change is in the report.

## Save a design as a template

`enregistrer-modele` keeps existing `data-champ` and adds one to every text and image layer that has none: name from the layer name, current text as example. Texts that look like a price, a date or a phone number become **required** (an old price is never reused silently); other texts and images keep their content when no value is given (`defaut="garder"`). Edit the saved SVG to add widths, lines or roles.
