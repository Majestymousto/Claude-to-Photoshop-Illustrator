# Journal des versions

Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et les versions suivent [Semantic Versioning](https://semver.org/lang/fr/).

## [0.9.0] — 2026-12-17

Première version publique, en attente de la recette manuelle complète (voir `docs/recette.md`) avant la 1.0.

### Ajouté

- Convention SVG (`data-layer`, `data-type`) et validateur avec messages clairs en français et en anglais, mode dégradé pour les SVG sans convention.
- 14 familles de polices libres embarquées (23 fichiers).
- Export PSD : calques image, **texte modifiable**, **formes vectorielles** à couleur modifiable, groupes, opacité, modes de fusion, calques masqués et verrouillés, ×1/×2/×3, 72/300 ppp, compression automatique au-delà de 25 Mo.
- Export Illustrator : SVG nettoyé avec groupes nommés et script `calques-illustrator.jsx` (un calque par groupe).
- Commande unique qui ne produit que ce qui est demandé (`--psd`, `--illustrator`, `--all`), avec aperçu PNG et `rapport.md`.
- Sens inverse : `export.mjs import fichier.psd` rend un PSD existant modifiable (textes et formes), pour le retravailler puis le réexporter.
- `SKILL.md`, `reference/limites.md`, 10 designs d'exemple.
- Installation par `/plugin` dans Claude Code, par `npx skills add`, ou à la main.
- Tests automatiques (structure, texte, fidélité, validateur, hors ligne, taille et temps, relecture psd-tools) sur Node 18, 20 et 22.
