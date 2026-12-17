# Phase 1 — Convention et lecture du SVG

| Tâche | Livrable | État |
|---|---|---|
| T1.1 Convention | `skill/design-to-psd/reference/convention-svg.md` | ✅ Rédigée (racine, calques, 5 types, texte, images, interdits, effets, exemple, liste de contrôle) |
| T1.2 Lecture en scène JSON | `src/parse.mjs` | ✅ Arbre des calques : nom, type, chemin, ordre, opacité, fusion, masquage, verrouillage, effets ; texte (lignes, police, graisse, taille, couleur, alignement, interligne, approche) ; image ; forme (« candidate vectorielle » si aplat sans contour ni effet) |
| T1.3 Validation | `src/validate.mjs` + `src/messages.mjs` | ✅ 40 messages en clair, en français et en anglais, avec la correction à faire |
| T1.4 Mode dégradé | `src/fallback.mjs` | ✅ Un calque par élément de premier niveau, nommé d'après le texte, l'id lisible ou le type (« Forme 1 ») |

## Essayer

```bash
npm install
npm test                                        # 28 tests (Node 18 et 22)
node src/check.mjs examples/affiche-promo.svg   # affiche l'arbre des calques
node src/check.mjs tests/svg/faux/02-police-inconnue.svg
node src/check.mjs design.svg --json            # la scène complète en JSON
node src/check.mjs design.svg --lang en         # messages en anglais
```

## Corpus de test

- `tests/svg/bons/` : affiche promo (image, groupe, 2 textes), story 1080 × 1920 (dégradé, ombre, texte sur 3 lignes, mode de fusion, calque verrouillé), SVG sans `data-layer` (mode dégradé).
- `tests/svg/faux/` : 20 SVG volontairement faux, chacun avec son code d'erreur attendu.

## Choix faits

- **Erreurs bloquantes / avertissements** : la sécurité (script, foreignObject, liens web, CSS externe, `on…`) bloque toujours, même en mode dégradé. En mode dégradé, les autres problèmes deviennent des avertissements : on exporte ce qu'on peut.
- **Graisse absente** : avertissement, la graisse embarquée la plus proche est utilisée.
- **Plusieurs styles dans un même texte** (`<tspan fill=…>`) : avertissement pour l'instant ; à traiter en T3.2 avec les `styleRuns` d'ag-psd.
- **Formes** : une forme à aplat, sans contour ni effet, est marquée `vectorCandidate` ; elle deviendra un vrai calque de forme (essai T0.4 réussi dans Photopea).
