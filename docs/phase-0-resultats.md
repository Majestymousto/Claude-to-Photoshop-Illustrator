# Phase 0 — Résultats des essais techniques

| Essai | Résultat ici | Reste à faire par Majesty |
|---|---|---|
| T0.1 Environnement | ✅ Node 18+, aucun module natif, hors ligne, sans `node_modules` ; **validé sur claude.ai** (Node 22, PSD généré) | Rien |
| T0.2 PSD avec texte | ✅ 3 calques, dont 1 calque texte ; relu par ag-psd et psd-tools ; **validé dans Photopea** | Photoshop : cliquer « Mettre à jour », modifier le texte (si tu as Photoshop) |
| T0.3 Rendu d'un calque | ✅ Pixels RGBA sans module natif ; décision **pngjs non** | Rien |
| T0.4 Calques de forme | ✅ Calques de forme reconnus ; **couleur modifiable dans Photopea** à condition d'écrire chaque tracé avec `operation: 'combine'` | Photoshop (si tu l'as) |

## Fichiers à ouvrir

- `out/t02-psd-texte.psd` : Fond, Forme bandeau, Titre (texte « Promo de Noël », Montserrat Bold 80 px, centré).
- `out/t02-psd-texte-compresse.psd` : le même avec `compress: true`, pour vérifier que Photoshop l'accepte.
- `out/t04-formes.psd` : Fond + 3 calques de forme, avec leurs pixels déjà dessinés.
- `out/t04-formes-sans-pixels.psd` : les mêmes sans pixels, pour voir si le logiciel redessine les formes tout seul.

**Installer Montserrat avant d'ouvrir dans Photoshop** (fichiers dans `fonts/`), sinon Photoshop remplace la police.

## Grille de recette à remplir

| Fichier | Photopea | Photoshop |
|---|---|---|
| t02-psd-texte.psd : s'ouvre, 3 calques nommés | ✅ 17/12 | |
| t02 : message « Mettre à jour » → texte correct et à sa place | | |
| t02 : texte modifiable (changer « Noël ») | ✅ 17/12, police et taille reconnues | |
| t02-compresse : s'ouvre sans erreur | | |
| t04-formes.psd : 3 calques de forme | | |
| t04 : double-clic sur la vignette → couleur modifiable | ✅ 17/12 avec `operation: 'combine'` (sans elle, tout le document prend la couleur) | |
| t04 : le rectangle et le cercle sont des « formes dynamiques » (panneau Propriétés) | | |
| t04-sans-pixels : formes visibles à l'ouverture | | |

## Décisions proposées

1. **Pile confirmée** : ag-psd 34.2.8, @resvg/resvg-wasm 2.6.2, @xmldom/xmldom 0.9, esbuild pour l'assemblage.
2. **pngjs** : retiré de l'export (gardé en dépendance de développement pour les tests).
3. **jpeg-js** : ajouté pour la vignette (BSD-3).
4. **Calques de forme** : la couleur se change en un clic dans Photopea (essai `t04-test-cercles.psd` : seule la variante avec `operation: 'combine'` fonctionne). Proposition : passer les formes simples à aplat (rect, cercle, ellipse, polygone, tracé) en **V1**. Les formes avec dégradé, contour ou filtre restent en image.

## Lancer les essais

```bash
npm install
node spikes/rendu-calque.mjs   # T0.3
node spikes/psd-texte.mjs      # T0.2
node spikes/forme.mjs          # T0.4
```
