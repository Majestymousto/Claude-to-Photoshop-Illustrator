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

English aliases: `analyze-style --name … --add`, `styles`, `style`.

- Inputs: SVG (convention or imported), PSD and PDF (read as layers: real fonts, sizes, colours), PNG and JPEG (colours only). For a picture, **look at it yourself** and add what you see as rules with `--note` (layout, mood, type of photos, use of white space…).
- Without `--ajouter`, the designs given replace the ones learnt before; rules are always kept. Several styles can live side by side (one per client, one for social media, one for print…).
- Profiles are saved in the user's own folder, `styles/<name>.md` (readable, the user can edit the rules there) and `styles/<name>.json`. Same folder as templates and client sheets (`--dossier`, default `~/design-to-psd`), never inside the skill.

## How to use a profile

1. Read it: `style "<name>"`.
2. **"Mes règles" come first.** They are the user's explicit wishes and win over everything measured.
3. Then follow the measured habits: title and body fonts and weights, capitals for titles if that is the habit, the title/body ratio, the colours by role (background, main, accent, text), dark or light backgrounds, alignment, margins, rounded or square corners, shadows and gradients only if the user uses them.
4. **Identity, not composition.** Take the colours, fonts, logo treatment, tone and recurring details from the references, never their layout. A new design must not repeat the arrangement of a reference (where the photo, title, boxes and footer sit), even with new photos and new words. Compare with each reference before export and redesign any look-alike. Only an explicit "reproduis ce design" / "refais celui-ci" allows the same layout.
5. Change only what the user asks for in this request. If the request contradicts the style ("this time in pastel"), the request wins for this design.
6. For a template, `--style` applies the colours and the embedded fonts like a client sheet. With `--client` too, the client's colours and fonts win and the style fills the gaps.
