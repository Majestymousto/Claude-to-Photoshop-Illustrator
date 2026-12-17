# design-to-psd

**Transforme un design fait avec Claude en PSD à calques pour Photoshop, et en SVG pour Illustrator.**

Tu demandes un visuel à Claude (affiche, flyer, publication 1080 × 1080, story, miniature YouTube, carte de visite…) et tu reçois un PSD propre : chaque élément est un calque bien nommé (« Titre », « Prix », « Photo produit »), le texte reste du texte modifiable, et les couleurs des formes se changent en un clic.

> Projet communautaire, open source (MIT), **non affilié à Anthropic ni à Adobe**.

## État du projet

🚧 En développement — version 0.1.0.

| Phase | Contenu | État |
|---|---|---|
| 0 | Essais techniques : PSD avec texte, rendu des calques, calques de forme, bac à sable claude.ai | ✅ Terminée |
| 1 | Convention SVG, lecture en arbre de calques, validateur, mode dégradé | ✅ Terminée |
| 2 | Polices embarquées et rendu de chaque calque | ⏳ À venir |
| 3 | Écriture du PSD (calques image, texte, forme, groupes) | ⏳ |
| 4 | Export Illustrator (SVG nettoyé + script de calques) | ⏳ |
| 5 | Rapport d'export et commande unique | ⏳ |
| 5 bis | **Sens inverse** : importer un PSD existant, le faire retravailler par Claude, ressortir un PSD + un aperçu PNG | ⏳ |
| 6 | Le skill (SKILL.md) | ⏳ |
| 7 | Tests et recette (Photopea, Photoshop, Illustrator, Inkscape, GIMP) | ⏳ |
| 8–9 | Dépôt public, documentation et lancement | ⏳ |

### Ce qui est déjà prouvé (phase 0)

- Le PSD s'ouvre dans **Photopea** avec des calques nommés, et le texte reste **modifiable** (police et taille reconnues).
- Les **calques de forme** gardent leur couleur modifiable en un clic.
- Tout tourne **sans installation ni réseau**, sous Node 18+, et aussi **dans le bac à sable de claude.ai**.

Détails : [docs/environnement.md](docs/environnement.md), [docs/phase-0-resultats.md](docs/phase-0-resultats.md), [docs/phase-1-resultats.md](docs/phase-1-resultats.md).

## Ce que le skill livrera

Pour chaque design, 5 fichiers :

1. `nom.psd` : calques séparés et nommés, texte modifiable, formes modifiables
2. `nom-illustrator.svg` : texte modifiable, groupes nommés
3. `calques-illustrator.jsx` : script qui transforme les groupes en calques dans Illustrator
4. `nom-apercu.png` : aperçu
5. `rapport.md` : ce qui est modifiable, ce qui est en image, les polices à installer

## Sens inverse (prévu)

Donne un PSD à Claude et demande une modification (« change le prix », « fais une version story », « passe en rouge ») : le skill lit le PSD en calques, Claude le retravaille, et tu récupères un nouveau PSD à calques plus un aperçu PNG.

## Comment ça marche

Claude dessine le design en SVG en suivant une règle simple : chaque calque est un groupe `<g data-layer="Nom" data-type="…">`. Voir la convention complète : [skill/design-to-psd/reference/convention-svg.md](skill/design-to-psd/reference/convention-svg.md).

```xml
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
  <g data-layer="Fond" data-type="background"><rect width="1080" height="1080" fill="#0E3B2E"/></g>
  <g data-layer="Titre" data-type="text">
    <text x="540" y="150" text-anchor="middle" font-family="Montserrat" font-weight="700" font-size="80" fill="#FFFFFF">Promo de Noël</text>
  </g>
</svg>
```

Un script Node, hors ligne, lit ce SVG, vérifie la règle, dessine chaque calque et écrit le PSD.

## Pour les développeurs

```bash
npm install
npm test                                        # tests automatiques
node src/check.mjs examples/affiche-promo.svg   # vérifie un design et affiche ses calques
node src/check.mjs mon-design.svg --json        # l'arbre des calques en JSON
```

Le validateur explique chaque erreur en clair (français ou anglais, option `--lang en`), par exemple :

```
✘ Invalide — tests/svg/faux/02-police-inconnue.svg
  • [FONT_UNKNOWN] La police « Comic Sans MS » (calque « Titre ») n'est pas embarquée. Choisis-en une de la liste : Montserrat.
```

### Organisation

```
skill/design-to-psd/   le skill tel qu'il sera installé (convention, polices)
src/                   code source (lecture, validation, mode dégradé)
tests/                 tests automatiques et SVG de test (bons et faux)
examples/              designs d'exemple
docs/                  résultats des essais et documentation
spikes/                essais techniques de la phase 0
```

### Pile technique

Node.js 18+, sans module natif : [ag-psd](https://github.com/Agamnentzar/ag-psd) (MIT), [@resvg/resvg-wasm](https://github.com/yisibl/resvg-js) (MPL-2.0), [@xmldom/xmldom](https://github.com/xmldom/xmldom) (MIT), jpeg-js (BSD-3). Polices libres SIL OFL 1.1.

## Licence

Code sous licence MIT. Polices sous licence SIL Open Font License 1.1 (voir `skill/design-to-psd/fonts/OFL.txt`).
