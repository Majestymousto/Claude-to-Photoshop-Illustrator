# Journal des versions

Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et les versions suivent [Semantic Versioning](https://semver.org/lang/fr/).

## [0.16.0] — 2026-12-31

### Ajouté

- **Le style s'enrichit à chaque retour** : la commande `retour` enregistre ce que tu retiens, refuses ou fais corriger, par type de visuel (vœux, citation, événement…), avec tes mots. Un design retenu est mesuré avec les autres ; un design refusé n'influence jamais les polices ni les couleurs apprises. `--oublier` retire une règle qui ne vaut plus.
- **Claude le fait de lui-même** : il lit le style avant chaque design et note chaque réaction, sans qu'on le demande (SKILL.md, `reference/style.md`).

## [0.15.0] — 2026-12-26

### Ajouté

- **Décliner un design par réseau** : `decliner` recompose un SVG, un PSD ou un PDF en portrait (1080 × 1350), story (1080 × 1920), paysage (1600 × 900) ou carré. Les photos ne sont jamais déformées, les bandeaux restent au bord, les textes restent modifiables, et rien de lisible ne passe sous les boutons des stories. Une image à plat est posée entière sur un fond flou. La commande signale ce qui sort, se chevauche, devient petit ou peu lisible (`reference/decliner.md`).
- **Fiche client partagée avec le skill publier-reseaux** : ton, hashtags, liens, règles et style d'écriture. Remplacer une fiche garde ces champs.

## [0.14.1] — 2026-12-25

### Modifié

- **Règle : ne jamais recopier une mise en page.** Les designs d'inspiration donnent l'identité (couleurs, polices, logo, ton, détails récurrents), jamais la composition. Chaque nouveau design a sa propre disposition, et Claude compare avec les références avant d'exporter (SKILL.md, `reference/style.md`). Seule une demande explicite de reproduction permet de reprendre la même mise en page.

## [0.14.0] — 2026-12-25

### Ajouté

- **Profil de style** : `analyser-style` lit tes designs (SVG, PSD, PDF) et tes inspirations (PNG, JPG : couleurs) et en tire tes habitudes : polices par rôle, graisses, majuscules, rapport titre/texte, couleurs par rôle, fonds clairs ou sombres, alignement, marges, coins, ombres et dégradés. Tes consignes (`--note`) passent toujours en premier. Plusieurs styles possibles, enrichis au fil du temps (`--ajouter`). Commandes `styles` et `style`.
- `remplir … --style` : un modèle prend les couleurs et polices du style (une fiche client passe avant).
- Mise à jour automatique sur claude.ai : installation par la marketplace GitHub du dépôt, avec synchronisation automatique (README).

## [0.13.0] — 2026-12-25

### Ajouté

- **Modèles à remplir** : 5 modèles fournis (promo, menu A4, événement, carte de visite 85 × 55 mm, story), avec des champs `data-champ` (obligatoire, longueur conseillée, exemple, largeur, lignes, genre). Commandes `modeles`, `champs`, `remplir` (puis les options d'export habituelles), `enregistrer-modele`.
- **Texte trop long** : réduction progressive jusqu'à une limite, avec retour à la ligne, puis avertissement « TEXTE TROP LONG » ; un texte n'est jamais coupé.
- **Photos** recadrées sans déformation (cadrage centre, haut, bas, gauche, droite), fichier d'origine conservé ; photo trop petite signalée.
- **Fiches clients** : nom, logo, couleurs, polices (embarquées ou fournies), téléphone, adresse, réseaux ; applicables à tous les modèles, avec vérification et correction de la lisibilité du texte sur son fond. Commandes `clients` et `enregistrer-client`.
- **Dossier personnel** (`--dossier`, par défaut `~/design-to-psd`) pour les modèles et fiches, refusé s'il est dans le dossier du skill.
- **Informations manquantes** : une seule question qui regroupe tout (code de sortie 3), rien n'est inventé (prix, numéros, dates…).

## [0.12.1] — 2026-12-25

### Corrigé

- **Import PDF** : la taille du texte tient compte de l'échelle de la page (un titre de 270 px ne devient plus 562,5 px) ; la graisse est lue dans le nom de la police, même derrière un préfixe (« InvoiceInter-SemiBold » → Inter 600, sans confondre « Printer » avec Inter) ; les images gardent leur résolution d'origine et leur transparence, quel que soit `--dpi` ; le SVG importé porte `data-dpi` (depuis un PDF comme depuis un PSD).
- **PSD** : la résolution vaut data-dpi × `--scale`, la taille imprimée ne change plus avec `--scale`.
- **Fond perdu** : avertissement (console et rapport) pour chaque forme ou image qui touche le bord sans déborder, avec le calque et la correction à faire.
- **Pages écran** : sans `data-dpi`, la page n'est plus arrondie au demi-millimètre (1280 × 720 px = 1280 × 720 pt).

## [0.12.0] — 2026-12-25

### Ajouté

- **Export PDF** `--pdf` (PDFKit, intégré, hors ligne) : vrai texte sélectionnable, polices intégrées en sous-ensemble, graisse, crénage, letter-spacing, alignement et accents respectés ; formes, dégradés, contours, pointillés et découpes en vectoriel ; ombres, flous et masques en image à 300 dpi ; images à leur résolution d'origine avec leur transparence.
- `--pdf-outlines` (lettres en tracés), `--bleed 3mm` (fond perdu, zone de coupe, fond étendu ou avertissement), taille de page réelle avec `data-dpi` sur le `<svg>` (arrondie au demi-millimètre).
- Licence des polices vérifiée avant l'intégration (champ fsType) : si elle l'interdit, pas de PDF et proposition des tracés.
- `--all` inclut désormais le PDF.
- SKILL.md : conseil pour l'export PDF de Photopea.

## [0.11.0] — 2026-12-24

### Ajouté

- **Import d'un PDF** : `import client.pdf --page N [--dpi 72|150|300]` produit un SVG conforme, l'image d'origine, un aperçu et un rapport. Les textes, polices, tailles, couleurs et positions sont lus dans le PDF (moteur PDFium en WebAssembly, intégré, hors ligne). Regroupement par ligne sans fusionner les colonnes, préfixes de sous-ensemble retirés, crénage et espacement ajustés sur les largeurs du PDF, aplats et filets en formes modifiables, rotation et CropBox respectées. PDF scanné, protégé ou sans Unicode : signalé clairement.
- **`font-kerning`** (`auto`, `normal`, `none`) en attribut ou en style, sur un texte ou hérité d'un groupe : l'aperçu et le PSD (`autoKerning`) concordent, et l'import d'un PSD le conserve.
- **Inter Medium (500) et Inter SemiBold (600)** embarquées (Inter 4.001, même taille optique 14 que Regular et Bold) : un texte en 500 ou 600 n'est plus trop fin ou trop gras. 25 fichiers de police.
- SKILL.md : méthode « reproduire une image existante » (mesurer, choisir police/graisse/taille, crénage avant letter-spacing, superposer).

## [0.10.0] — 2026-12-18

### Ajouté

- **Polices fournies par l'utilisateur** : option `--fonts fichier.ttf|dossier` (répétable) sur l'export, `check` et `import`. Le PSD utilise la police de marque, le rapport rappelle de l'installer. Les fichiers `.woff`, `.woff2` et `.ttc` sont signalés clairement.
- Le SKILL.md demande le fichier de police au lieu de substituer quand une charte l'impose.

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
