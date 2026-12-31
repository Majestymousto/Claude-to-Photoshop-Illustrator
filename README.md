# design-to-psd

🇫🇷 Français · [🇬🇧 English](README.en.md)

[![Tests](https://github.com/Majestymousto/skill-claude-psd/actions/workflows/tests.yml/badge.svg)](https://github.com/Majestymousto/skill-claude-psd/actions/workflows/tests.yml)

**Transforme un design fait avec Claude en PSD à calques pour Photoshop, et en SVG pour Illustrator.**

Tu demandes un visuel à Claude (affiche, flyer, publication 1080 × 1080, story, miniature YouTube, carte de visite…) et tu reçois un PSD propre : chaque élément est un calque bien nommé (« Titre », « Prix », « Photo produit »), le texte reste du texte modifiable, et les couleurs des formes se changent en un clic.

> Projet communautaire, open source (MIT), **non affilié à Anthropic ni à Adobe**.

## État du projet

Version 0.16.0 : le skill est utilisable. La version 1.0 sortira après la recette manuelle complète.

| Phase | Contenu | État |
|---|---|---|
| 0 | Essais techniques : PSD avec texte, rendu des calques, calques de forme, bac à sable claude.ai | ✅ Terminée |
| 1 | Convention SVG, lecture en arbre de calques, validateur, mode dégradé | ✅ Terminée |
| 2 | 14 polices libres embarquées et rendu de chaque calque | ✅ Terminée |
| 3 | Écriture du PSD : calques image, texte modifiable, formes vectorielles (couleur en un clic), groupes, opacité, fusion, verrouillage, ×1/×2/×3, 72/300 ppp | ✅ Terminée |
| 4 | Export Illustrator : SVG nettoyé (groupes nommés, texte modifiable, rendu identique) + script `.jsx` qui transforme les groupes en calques | ✅ Terminée |
| 5 | Commande unique d'export (seulement les fichiers demandés) + rapport clair, script autonome sans installation | ✅ Terminée |
| 5 bis | **Sens inverse** : un PSD existant redevient un design modifiable (textes et formes modifiables, le reste en image), Claude le retravaille, on ressort un PSD + un aperçu | ✅ Terminée |
| 6 | Le skill : SKILL.md, limites, 10 designs d'exemple, installation par commande | ✅ Terminée |
| 7 | Tests automatiques à chaque commit (structure, textes, fidélité, validateur, hors ligne, taille et temps, relecture psd-tools) + grille de recette manuelle | ✅ Terminée |
| 8 | Dépôt public : licence MIT, composants tiers, README français et anglais, guide de contribution, code de conduite, sécurité, journal des versions, modèles d'issues, publication automatique du zip | ✅ Terminée |
| 8 bis | **Polices fournies** : utiliser sa police de marque (.ttf/.otf) avec `--fonts` | ✅ Terminée |
| 8 quater | **Export PDF** (`--pdf`) : vrai texte sélectionnable, polices intégrées, vectoriel, taille réelle, fond perdu, lettres en tracés | ✅ Terminée |
| 8 ter | **Fidélité et PDF** : crénage désactivable (`font-kerning`), méthode pour reproduire une image au pixel près, **import d'un PDF** (textes, polices et positions lus dans le fichier) | ✅ Terminée |
| 8 quinquies | **Modèles et fiches clients** : 5 modèles à remplir, texte trop long réduit puis signalé, photo recadrée sans déformation, fiches clients avec contrôle de lisibilité, modèles perso | ✅ Terminée |
| 8 sexies | **Ton style** : profil de style appris de tes designs et inspirations + tes consignes ; mises à jour automatiques sur claude.ai par la marketplace GitHub | ✅ Terminée |
| 8 septies | **Un design, tous les réseaux** : `decliner` recompose un design en portrait, story, paysage ou carré ; fiches clients partagées avec le skill [publier-reseaux](https://github.com/Majestymousto/publier-reseaux) pour les textes | ✅ Terminée |
| 9 | Recette manuelle complète (Photoshop, Illustrator, Inkscape, GIMP, 3 surfaces Claude) puis version 1.0 | ⏳ |

### Ce qui est déjà prouvé (phase 0)

- Le PSD s'ouvre dans **Photopea** avec des calques nommés, et le texte reste **modifiable** (police et taille reconnues).
- Les **calques de forme** gardent leur couleur modifiable en un clic.
- Tout tourne **sans installation ni réseau**, sous Node 18+, et aussi **dans le bac à sable de claude.ai**.

Détails : [docs/environnement.md](docs/environnement.md), [docs/phase-0-resultats.md](docs/phase-0-resultats.md), [docs/phase-1-resultats.md](docs/phase-1-resultats.md).

## Installation

**Claude Code** (deux commandes) :

```
/plugin marketplace add Majestymousto/skill-claude-psd
/plugin install design-to-psd@design-to-psd
```

**Avec l'outil communautaire `skills`** (Claude Code, Cursor, Codex…) :

```bash
npx skills add Majestymousto/skill-claude-psd
```

**À la main** : copie le dossier `skill/design-to-psd` dans `~/.claude/skills/` (ou `.claude/skills/` dans ton projet).

**claude.ai, avec mises à jour automatiques (recommandé)** : Personnaliser > Plugins > Ajouter > Ajouter une marketplace, tape `Majestymousto/skill-claude-psd`, ajoute le plugin **design-to-psd**, puis active **Synchroniser automatiquement** sur la marketplace. Chaque nouvelle version arrive toute seule (bouton **Vérifier les mises à jour** pour forcer). Claude Code récupère aussi les plugins de ton compte claude.ai.

**claude.ai, à la main** : télécharge `design-to-psd.zip` dans la page [Releases](https://github.com/Majestymousto/skill-claude-psd/releases), puis Personnaliser > Skills > ajouter. Il faudra refaire cette étape à chaque version.

Ensuite, demande simplement à Claude : « Fais-moi une affiche pour ma boutique, en PSD » ou « Modifie le prix dans ce PSD ».

## Exemples

10 designs prêts à exporter dans [`examples/`](examples/) : affiche promo, publication avec groupes, story, miniature YouTube (ombres, dégradé), carte de visite 300 ppp, bannière large, menu, invitation (polices manuscrites), logo, couverture d'ebook.

## Ta charte, tes polices

Donne à Claude ta charte, tes couleurs et tes inspirations : il les respecte. Si ta charte utilise une police qui n'est pas dans les 14 embarquées, **joins son fichier `.ttf` ou `.otf`** : le PSD utilisera ta police de marque (le texte reste modifiable), et le rapport te rappelle d'installer le même fichier sur l'ordinateur qui ouvre le PSD.

```bash
node skill/design-to-psd/scripts/export.mjs design.svg --psd --fonts mes-polices/
```

## Modèles à remplir et fiches clients

5 modèles prêts à remplir : **promo** (post carré), **menu** (A4), **événement** (affiche), **carte de visite** (85 × 55 mm) et **story**. Tu donnes les textes et la photo, le skill les place : un texte un peu long est réduit, un texte trop long est signalé (jamais coupé), la photo est recadrée sans être déformée. S'il manque une information obligatoire, Claude te pose une seule question, et il n'invente jamais un prix, un numéro ou une date.

Une **fiche client** (nom, logo, couleurs, polices, téléphone, adresse, réseaux) s'applique à n'importe quel modèle, et le skill vérifie que le texte reste lisible sur les couleurs du client. Tu peux aussi enregistrer un de tes designs comme modèle. Modèles perso et fiches vont dans ton dossier à toi (`~/design-to-psd` par défaut), pas dans le skill : une mise à jour ne les efface pas.

```bash
node skill/design-to-psd/scripts/export.mjs modeles
node skill/design-to-psd/scripts/export.mjs remplir promo --donnees valeurs.json --client "Boulangerie Soleil"   # aperçu d'abord
node skill/design-to-psd/scripts/export.mjs remplir promo --donnees valeurs.json --client "Boulangerie Soleil" --psd --pdf
```

Détails : [reference/modeles.md](skill/design-to-psd/reference/modeles.md).

## Un design, tous les réseaux

À partir d'un SVG, d'un PSD ou d'un PDF, `decliner` recompose le design en portrait (1080 × 1350), story (1080 × 1920), paysage (1600 × 900) ou carré. Les photos ne sont pas déformées et les textes restent modifiables. Regarde chaque image avant de publier : le calcul est automatique.

```bash
node skill/design-to-psd/scripts/export.mjs decliner affiche.psd --reseaux facebook,instagram,x,story --out out
```

Pour les textes des publications, le skill [publier-reseaux](https://github.com/Majestymousto/publier-reseaux) partage les mêmes fiches clients. Détails : [reference/decliner.md](skill/design-to-psd/reference/decliner.md).

## Ton style

Donne à Claude tes anciens designs ou ceux qui t'inspirent (SVG, PSD, PDF, PNG, JPG) et tes consignes : il en fait un **profil de style** (polices, graisses, majuscules, proportions titre/texte, couleurs, alignement, marges, coins, ombres) et s'en sert pour tes prochains designs et modèles. Tes consignes passent toujours en premier.

```bash
node skill/design-to-psd/scripts/export.mjs analyser-style ancien1.psd ancien2.pdf inspiration.jpg --nom "Mon style" --note "Titres toujours en gras"
node skill/design-to-psd/scripts/export.mjs remplir promo --donnees valeurs.json --style "Mon style"
```

**Il apprend à chaque retour.** Quand tu dis « j'aime le premier » ou « non, pas celui-là », Claude le note dans ton style, par type de visuel (vœux, citation, événement…), et s'en sert la fois suivante :

```bash
node skill/design-to-psd/scripts/export.mjs retour "Mon style" affiche.psd --verdict retenu --type "voeux" --idee "grande année et groupe qui rit"
```

Le style est rangé dans ton dossier personnel (`--dossier`), jamais dans le skill ni sur GitHub. Là où ce dossier n'est pas conservé d'une discussion à l'autre, joins le fichier `styles/<nom>.json`.

Détails : [reference/style.md](skill/design-to-psd/reference/style.md).

## Ce que le skill livre

Seulement ce que la personne demande, pour ne pas faire de travail inutile :

- `nom.psd` (si elle parle de Photoshop ou de PSD) : calques séparés et nommés, texte modifiable, formes modifiables
- `nom-illustrator.svg` + `calques-illustrator.jsx` (si elle parle d'Illustrator) : texte modifiable, groupes changés en calques par le script
- toujours : `nom-apercu.png` (aperçu) et `rapport.md` (ce qui est modifiable, ce qui est en image, les polices à installer)

## Sens inverse : retravailler un PSD existant

Donne un PSD à Claude et demande une modification (« change le prix », « fais une version story », « passe en rouge ») : le skill lit le PSD en calques, Claude le retravaille, et tu récupères un nouveau PSD à calques plus un aperçu PNG.

- Les **textes** et les **formes de couleur unie** redeviennent modifiables.
- Les photos, objets dynamiques et calques à effets sont repris **en image**, à leur place.
- Une police absente est remplacée par la plus proche parmi les 14 polices embarquées (Arial → Inter, Times → Lora…), et le rapport le signale.
- Les effets de calque (ombre, contour…) et les calques de réglage ne sont pas repris : le rapport le dit aussi.

```bash
node skill/design-to-psd/scripts/export.mjs import client.psd     # → client.svg à modifier + image d'origine + rapport
node skill/design-to-psd/scripts/export.mjs client-import/client.svg --psd   # → nouveau PSD + aperçu
```

## Export PDF (pour imprimer ou partager)

```bash
node skill/design-to-psd/scripts/export.mjs design.svg --pdf --out sortie              # PDF fidèle
node skill/design-to-psd/scripts/export.mjs design.svg --pdf --bleed 3mm --out sortie  # avec fond perdu pour l'imprimeur
node skill/design-to-psd/scripts/export.mjs design.svg --pdf-outlines --out sortie     # lettres en tracés
```

- **Vrai texte sélectionnable**, avec les polices intégrées au fichier (seulement les lettres utilisées) : rien à installer, pas de Helvetica de remplacement.
- Formes, dégradés et découpes en **vectoriel** ; ombres et flous en image à 300 dpi.
- Images à leur résolution d'origine, transparence conservée.
- **Taille réelle** grâce à `data-dpi="300"` sur le `<svg>` (2480 px = 21 cm). `--scale` n'agrandit jamais la page.
- Couleurs en RVB (certains imprimeurs demandent du CMJN : le rapport le rappelle).
- `--all` fabrique PSD + Illustrator + PDF.

Pourquoi pas Photopea ? Son export PDF remplace les polices par Helvetica ou transforme le texte en dessins. Si tu dois quand même passer par lui : coche « vectorize text », décoche « rasterize all » et mets la marge à 0.

### Depuis un PDF

Un PDF « natif » (exporté depuis Word, InDesign, Canva…) contient déjà ses textes, ses polices, ses tailles et ses positions : le skill les **lit** au lieu de les deviner sur une image. Si tu as le PDF et une image du même document, donne le PDF.

```bash
node skill/design-to-psd/scripts/export.mjs import client.pdf --page 1 --out travail   # --dpi 150 pour plus de pixels
```

- Une ligne de texte = un calque texte modifiable (les colonnes restent séparées), avec le bon crénage et le bon espacement.
- Les aplats et les filets deviennent des formes modifiables, les images restent des images, les dégradés deviennent des images.
- Une police que le skill n'a pas est remplacée par la plus proche, et le rapport le signale.
- PDF scanné (une simple image) : seule l'image d'origine est produite, Claude recrée alors le design à la main.
- PDF protégé par mot de passe : refusé avec un message clair.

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
npm run build                                   # fabrique skill/design-to-psd/scripts/export.mjs (autonome)
node src/cli.mjs mon-design.svg --psd           # PSD + aperçu + rapport
node src/cli.mjs mon-design.svg --illustrator   # SVG Illustrator + script de calques + aperçu + rapport
node src/cli.mjs mon-design.svg --all --scale 2 # tout, en double résolution
node src/cli.mjs import fichier.psd             # sens inverse : PSD → SVG modifiable
node src/cli.mjs import fichier.pdf --page 1    # sens inverse depuis un PDF
node src/check.mjs examples/01-affiche-promo.svg # vérifie un design et affiche ses calques
node src/check.mjs mon-design.svg --json        # l'arbre des calques en JSON
```

Les tests tournent automatiquement sur GitHub (Node 18, 20 et 22) à chaque commit. La recette manuelle dans les logiciels est dans [docs/recette.md](docs/recette.md).

Le validateur explique chaque erreur en clair (français ou anglais, option `--lang en`), par exemple :

```
✘ Invalide — tests/svg/faux/02-police-inconnue.svg
  • [FONT_UNKNOWN] La police « Comic Sans MS » (calque « Titre ») n'est pas embarquée. Choisis-en une de la liste : Abril Fatface, Anton, Bebas Neue, …
```

### Organisation

```
skill/design-to-psd/   le skill tel qu'il s'installe (SKILL.md, références, script autonome, polices, exemples, modèles)
.claude-plugin/        catalogue pour l'installation dans Claude Code
src/                   code source (lecture, validation, rendu, PSD, Illustrator, import, commande)
scripts/               fabrication du script autonome et des exemples
tests/                 tests automatiques et SVG de test (bons et faux)
examples/              les 10 designs du corpus de test
docs/                  résultats des essais et documentation
spikes/                essais techniques de la phase 0
.github/               intégration continue, publication, modèles d'issues
```

### Pile technique

Node.js 18+, sans module natif : [ag-psd](https://github.com/Agamnentzar/ag-psd) (MIT), [@resvg/resvg-wasm](https://github.com/yisibl/resvg-js) (MPL-2.0), [@xmldom/xmldom](https://github.com/xmldom/xmldom) (MIT), jpeg-js (BSD-3). 14 polices libres SIL OFL 1.1 (Montserrat, Poppins, Inter, Lato, Oswald, Bebas Neue, Anton, Playfair Display, Lora, DM Serif Display, Abril Fatface, Pacifico, Great Vibes, Dancing Script) : voir [la liste](skill/design-to-psd/reference/polices.md).

## Contribuer

Les contributions sont bienvenues : lis [CONTRIBUTING.md](CONTRIBUTING.md) et le [code de conduite](CODE_OF_CONDUCT.md). Pour une faille de sécurité, voir [SECURITY.md](SECURITY.md). Historique : [CHANGELOG.md](CHANGELOG.md).

## Licence

Code sous [licence MIT](LICENSE). Polices sous licence SIL Open Font License 1.1 (voir `skill/design-to-psd/fonts/licences/`). Bibliothèques incluses : [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Photoshop et Illustrator sont des marques d'Adobe. Claude est une marque d'Anthropic. Ce projet n'est affilié à aucune de ces sociétés.
