# Recette manuelle (avant chaque version)

Les tests automatiques (`npm test`, lancés à chaque commit par GitHub Actions) vérifient la structure, les textes, la fidélité, le validateur, le fonctionnement hors ligne, la taille et le temps. Cette grille couvre ce qu'un robot ne peut pas voir : l'ouverture dans les vrais logiciels.

Pour préparer les fichiers :

```bash
for f in examples/*.svg; do node skill/design-to-psd/scripts/export.mjs "$f" --all --out recette; done
```

Les polices à installer sont listées dans chaque `rapport.md` (toutes gratuites).

## 1. Logiciels (cahier des charges §6.3)

Coche chaque case, et ajoute une capture dans `docs/captures/` si un cas échoue.

| Design | Photopea : ouvre, calques nommés, texte et couleur modifiables | Photoshop : « Mettre à jour », texte modifié, décalage < 2 px | Illustrator : SVG + script `.jsx`, un calque par groupe | Inkscape : groupes nommés, texte modifiable | GIMP : ouvre le PSD, calques présents |
|---|---|---|---|---|---|
| 01 affiche promo | ☐ | ☐ | ☐ | ☐ | ☐ |
| 02 publication groupes | ☐ | ☐ | ☐ | ☐ | ☐ |
| 03 story multiligne | ☐ | ☐ | ☐ | ☐ | ☐ |
| 04 miniature YouTube | ☐ | ☐ | ☐ | ☐ | ☐ |
| 05 carte de visite | ☐ | ☐ | ☐ | ☐ | ☐ |
| 06 bannière large | ☐ | ☐ | ☐ | ☐ | ☐ |
| 07 menu | ☐ | ☐ | ☐ | ☐ | ☐ |
| 08 invitation | ☐ | ☐ | ☐ | ☐ | ☐ |
| 09 logo | ☐ | ☐ | ☐ | ☐ | ☐ |
| 10 couverture d'ebook | ☐ | ☐ | ☐ | ☐ | ☐ |

Déjà vérifié pendant le développement (17/12/2026, Photopea) : texte modifiable avec la bonne police (essai T0.2), couleur des formes modifiable en un clic sans toucher au fond (essai T0.4, méthode « combine »).

### Résultats sur de vrais designs faits par le skill (Photopea)

| Date | Design | Ce qui est validé | Résultat |
|---|---|---|---|
| 17/12/2026 | Affiche « Majesty Shop » 1080 × 1350 (claude.ai) | Ouverture sans erreur, calques nommés (Nom boutique, Promo, Remise, Date de fin, Fond), groupe « Couronne » ouvert, texte modifié (Montserrat Black Italic reconnu), couleur de la forme couronne changée par double-clic | ✅ |
| 18/12/2026 | Affiche « Fête nationale » d’une association 2160 × 2348, résolution ×2 | Ouverture sans erreur, une quinzaine de calques nommés, vraies photos à leur place, groupe « Photo dans la forme » avec photo complète masquée, calques masqués respectés, formes de couleur (verte, orange), fond en dégradé, texte Montserrat ExtraBold modifiable | ✅ |

Conclusion : la colonne **Photopea** est validée sur des designs réels. Elle est à cocher pour chaque exemple du corpus avant la 1.0, mais aucun défaut n'a été trouvé.

## 2. Sens inverse

| Essai | Résultat attendu | OK |
|---|---|---|
| Importer un PSD fait dans Photoshop avec du texte | Le texte revient modifiable, la police absente est signalée | ☐ |
| Importer un PSD avec photos et objets dynamiques | Les images sont à leur place | ☐ |
| Demander à Claude « change le prix » puis réexporter | Nouveau PSD avec le texte changé, le reste identique | ☐ |

## 3. Surfaces Claude (cahier des charges T7.3)

| Surface | Installation | Demande de test | Fichiers reçus | OK |
|---|---|---|---|---|
| claude.ai | zip de `skill/design-to-psd` dans Personnaliser > Skills | « Fais une affiche promo en PSD » | PSD + aperçu + rapport | ✅ 17/12/2026 : 2 PSD (post et story) + aperçus, questions posées avant de dessiner, polices et « Mettre à jour » expliqués |
| Claude Code | `/plugin marketplace add Majestymousto/skill-claude-psd` puis `/plugin install design-to-psd@design-to-psd` | « Fais une miniature YouTube pour Illustrator » | SVG + .jsx + aperçu + rapport | ☐ |
| API (Agent Skills) | envoi du dossier du skill | « Retouche ce PSD : change le titre » | PSD + aperçu + rapport | ☐ |

Déjà vérifié : le script tourne dans le bac à sable de claude.ai (Node 22, sans réseau ni installation, 17/12/2026).

## 4. Déclenchement du skill (cahier des charges T6.2)

Le skill doit se déclencher sur ces demandes :

1. « Fais-moi une affiche pour ma boutique en PSD »
2. « Je veux le fichier Photoshop avec les calques »
3. « Crée une story Instagram, je veux pouvoir modifier le texte dans Photopea »
4. « Une miniature YouTube en fichier Illustrator »
5. « Fais un logo vectoriel avec calques pour Illustrator »
6. « Carte de visite imprimable, PSD 300 dpi »
7. « Modifie le prix dans ce PSD » (avec un fichier joint)
8. « Transforme ce PSD en version story »
9. « Donne-moi le menu en fichier modifiable pour Photoshop »
10. « Exporte ce design en PSD et en SVG Illustrator »

Et **ne pas** se déclencher sur : « Fais-moi une image de coucher de soleil », « Dessine un chat en PNG ».

| Demande | Se déclenche | Validateur OK du premier coup |
|---|---|---|
| 1 à 10 | ☐ … | ☐ … (objectif : au moins 8 sur 10) |
| images simples | ☐ ne se déclenche pas | — |
