# Contribuer

Merci de ton intérêt ! Ce projet est communautaire et non officiel (ni Anthropic, ni Adobe). Les contributions en français ou en anglais sont bienvenues.

## Préparer l'environnement

```bash
git clone https://github.com/Majestymousto/skill-claude-psd.git
cd skill-claude-psd
npm install
npm test
```

Node.js 18 ou plus récent. Aucun module natif.

## Où est quoi

- `src/` : le code source (lecture du SVG, validation, rendu, écriture du PSD, export Illustrator, import d'un PSD, commande).
- `skill/design-to-psd/` : le skill tel qu'il s'installe. **Ne modifie pas `scripts/export.mjs` à la main** : il est fabriqué par `npm run build` à partir de `src/`.
- `tests/` : tests automatiques (`node:test`) et SVG de test (`tests/svg/bons`, `tests/svg/faux`).
- `examples/` : les 10 designs du corpus, copiés dans `skill/design-to-psd/examples/`.

## Avant d'ouvrir une pull request

1. `npm test` passe.
2. Si tu as modifié `src/` : `npm run build`, puis commite aussi `skill/design-to-psd/scripts/export.mjs` (l'intégration continue vérifie qu'il est à jour).
3. Le README est à jour si le comportement change.
4. Une entrée dans `CHANGELOG.md`.

## Ajouter une police

Seulement des polices sous licence libre (SIL OFL de préférence) que tout le monde peut installer gratuitement.

1. Mets le fichier `.ttf` statique dans `skill/design-to-psd/fonts/` (pour une police variable, crée d'abord une instance statique avec `fontTools.varLib.instancer`).
2. Ajoute sa licence dans `skill/design-to-psd/fonts/licences/OFL-<nom>.txt`.
3. Ajoute une entrée dans `fonts/fonts.json` (famille, graisse, style, nom PostScript exact, fichier, catégorie, licence, lien de téléchargement).
4. Ajoute-la dans `reference/polices.md`.
5. Vérifie que le skill reste sous 30 Mo (`npm test` le contrôle).

## Ajouter un design au corpus

1. Ajoute le design dans `scripts/exemples.mjs` (pas d'image tierce : les images sont générées).
2. `npm run exemples` : écrit `examples/` et le copie dans le skill.
3. `npm test` : le design doit être valide, sans avertissement, sous 30 Mo et 30 s.

## Ajouter un message d'erreur du validateur

Les messages sont dans `src/messages.mjs`, en français et en anglais. Ajoute un SVG faux dans `tests/svg/faux/` et son code attendu dans `tests/phase1.test.mjs`.

## Signaler un problème

Ouvre une issue avec le design (SVG) ou le PSD concerné si possible, le logiciel et sa version, et une capture.
