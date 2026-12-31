# Style profiles (learn the user's style)

A style profile records what the user's designs have in common (fonts by role, weights, capitals, title/body size ratio, colours by role, alignment, margins, corners, shadows, gradients) plus **their own rules**, written in their words. Claude reads it before drawing, so new designs look like the user's.

## Commands

```bash
node SKILL_DIR/scripts/export.mjs analyser-style a.svg b.psd c.pdf inspiration.jpg --nom "Mon style" --note "Titres toujours en gras" --note "Jamais plus de 3 couleurs"
node SKILL_DIR/scripts/export.mjs analyser-style d.psd --nom "Mon style" --ajouter        # add a design, keep the others
node SKILL_DIR/scripts/export.mjs analyser-style --nom "Mon style" --note "Beaucoup d'espace vide"   # add a rule only
node SKILL_DIR/scripts/export.mjs styles                                                  # list
node SKILL_DIR/scripts/export.mjs style "Mon style"                                       # read it (--json for the data)
node SKILL_DIR/scripts/export.mjs remplir promo --donnees v.json --style "Mon style"     # a template in this style
```

English aliases: `analyze-style --name … --add`, `styles`, `style`, `feedback … --verdict kept|rejected|fix --idea … --remark … --forget …`.

- Inputs: SVG (convention or imported), PSD and PDF (read as layers: real fonts, sizes, colours), PNG and JPEG (colours only). For a picture, **look at it yourself** and add what you see as rules with `--note` (layout, mood, type of photos, use of white space…).
- Without `--ajouter`, the designs given replace the ones learnt before; rules are always kept. Several styles can live side by side (one per client, one for social media, one for print…).
- Profiles are saved in the user's own folder, `styles/<name>.md` (readable, the user can edit the rules there) and `styles/<name>.json`. Same folder as templates and client sheets (`--dossier`, default `~/design-to-psd`), never inside the skill.

## Learning from each reaction

```bash
node SKILL_DIR/scripts/export.mjs retour "Mon style" a.psd b.psd --verdict retenu --type "citation" --idee "phrase courte sur fond uni"
node SKILL_DIR/scripts/export.mjs retour "Mon style" c.psd --verdict refuse --type "citation" --remarque "trop chargé"
node SKILL_DIR/scripts/export.mjs retour "Mon style" d.psd --verdict corriger --remarque "la photo est coupée" --note "Personnes toujours entières"
node SKILL_DIR/scripts/export.mjs retour "Mon style" --oublier "fond sombre" --note "Fonds clairs"
```

- `retenu`: the design is measured with the others, so the fonts, colours and margins of the profile move towards what the user really picks. Give the PSD or SVG rather than the PNG (a PNG only teaches colours).
- `refuse`: never measured, and taken out of the measured designs if it was there. `corriger`: only noted.
- A new verdict on the same file name replaces the old one and keeps its remarks. Use a new file name for a new version of a design.
- `--type`: reuse the same word for the same kind of design; the profile groups by it.
- `--oublier` removes the one rule containing these words; if several match, it lists them and changes nothing.
- The files live in the user's own folder. Where that folder is not kept between conversations (claude.ai outside a project), give the user `styles/<name>.json` and ask them to attach it next time, or to add it to their project's files.

## How to use a profile

1. Read it: `style "<name>"`.
2. **"Mes règles" come first.** They are the user's explicit wishes and win over everything measured.
3. Then follow the measured habits: title and body fonts and weights, capitals for titles if that is the habit, the title/body ratio, the colours by role (background, main, accent, text), dark or light backgrounds, alignment, margins, rounded or square corners, shadows and gradients only if the user uses them.
4. **Identity, not composition.** Take the colours, fonts, logo treatment, tone and recurring details from the references, never their layout. A new design must not repeat the arrangement of a reference (where the photo, title, boxes and footer sit), even with new photos and new words. Compare with each reference before export and redesign any look-alike. Only an explicit "reproduis ce design" / "refais celui-ci" allows the same layout.
5. Change only what the user asks for in this request. If the request contradicts the style ("this time in pastel"), the request wins for this design.
6. For a template, `--style` applies the colours and the embedded fonts like a client sheet. With `--client` too, the client's colours and fonts win and the style fills the gaps.
