# Environnement d'exécution (T0.1)

Date des essais : 17 décembre 2026. Ce document dit ce qui a été **vérifié par un essai réel**, ce qui vient de la **documentation officielle**, et ce qui **reste à tester sur claude.ai**.

## Résumé

| Point (T0.1) | État | Source |
|---|---|---|
| Node.js 18+ fait tourner la chaîne | ✅ Vérifié sur Node 18.20.8 et 22.23.5 | essai réel |
| Aucun module natif | ✅ ag-psd, resvg-wasm, xmldom, jpeg-js : 100 % JS/WebAssembly | essai réel |
| Fonctionne sans réseau | ✅ Export complet lancé avec le réseau coupé (`unshare -n`) | essai réel |
| Fonctionne sans `node_modules` | ✅ Script assemblé par esbuild + `resvg.wasm` à côté, **aussi dans claude.ai** (PSD écrit en 181 ms) | essai réel (sonde) |
| Node présent dans le bac à sable claude.ai | ✅ **Node 22.23.5**, npm 10.9.9, Python 3.13, 7,8 Go, 2 processeurs (linux x64) | sonde sur claude.ai, 17/12 |
| Réseau dans le bac à sable claude.ai | ⚠️ Filtré : registry.npmjs.org ouvert, example.com fermé. On ne s'en sert pas : l'export reste 100 % embarqué | sonde sur claude.ai, 17/12 |
| Taille max d'un skill sur claude.ai | ✅ Un skill de 3,3 Mo (zip 1,3 Mo) est accepté ; limite exacte non publiée | sonde sur claude.ai, 17/12 |
| Taille max d'un skill via l'API | 📄 **30 Mo**, tous fichiers confondus, non compressés | doc API |
| Réseau via l'API | 📄 Aucun accès réseau, aucune installation de paquets | doc API |
| Nom et description du skill | 📄 `name` ≤ 64 caractères (minuscules, chiffres, tirets, sans « claude » ni « anthropic »), `description` ≤ 1 024 caractères | doc |
| Format du zip | 📄 Le zip doit contenir le dossier du skill en racine : `design-to-psd/SKILL.md` | doc claude.ai |

## Mesures de taille

| Élément | Brut | Compressé (gzip -9) |
|---|---|---|
| `resvg.wasm` 2.6.2 | 2,48 Mo | 0,95 Mo |
| Script assemblé (ag-psd + resvg JS + code) | 0,40 Mo | — |
| Une police statique Montserrat | ~0,45 Mo | ~0,19 Mo |
| Sonde complète (script + wasm + 1 police) | 3,3 Mo | zip 1,26 Mo |

Estimation du skill final avec 15 fichiers de police : **environ 8 à 10 Mo non compressés**, donc sous la limite de 30 Mo de l'API. Pas besoin de sous-ensembles de polices à ce stade. Si les 30 Mo de l'API s'appliquent aussi à claude.ai, la marge reste confortable.

## Test sur claude.ai : fait le 17/12, réussi

Chemin du skill dans le bac à sable : `/root/.claude/skills/synced/<id>/design-to-psd-sonde/`. Le SKILL.md final devra donc lancer le script par un chemin relatif au skill.

### Procédure (pour refaire le test)

La sonde `build/design-to-psd-sonde.zip` est un mini-skill qui vérifie l'environnement puis fabrique un vrai PSD avec la même pile que le skill final.

1. Sur claude.ai : **Réglages > Capacités**, vérifier que l'exécution de code est activée.
2. **Personnaliser > Skills** : téléverser `design-to-psd-sonde.zip`, puis l'activer.
3. Dans une nouvelle conversation, écrire : « Lance la sonde design-to-psd ».
4. Récupérer `rapport-sonde.md`, `sonde.psd` et `sonde.png`, puis les déposer dans le projet.

Le rapport tranche les quatre points : version de Node, npm, réseau (ouvert ou fermé) et bon fonctionnement de la pile hors `node_modules`. Si le téléversement est refusé, noter le message exact : il donnera la limite de taille. Une fois les tests faits, supprimer la sonde des skills.

## Constats techniques utiles pour la suite

- **resvg-wasm renvoie des pixels prémultipliés** par l'alpha (`#FF8000` à 50 % donne `[128,64,0,128]`). ag-psd attend du RGBA droit : il faut « déprémultiplier » chaque calque. Fonction `unpremultiply()` dans `spikes/rendu-calque.mjs`, vérifiée contre `asPng()`.
- **pngjs n'est pas nécessaire** dans l'export : `render().pixels` donne les pixels bruts. Décision T0.3 : **pngjs non**, sauf pour les tests.
- **Vignette** : ag-psd n'écrit la vignette qu'en JPEG, et sans canvas il faut lui donner les octets JPEG (`thumbnailRaw`). `jpeg-js` (pur JS, licence BSD-3) fait l'affaire. À ajouter au tableau des licences.
- **Compression** : ag-psd 34.2.8 a désormais une option `compress: true` (zip). Le PSD de test passe de 211 Ko à 106 Ko, mais l'écriture est 4 fois plus lente et la doc prévient d'une compatibilité moindre. À tester dans Photoshop et Photopea en T3.4.
- **Relecture sans canvas** : `readPsd` demande un canvas sauf avec `skipCompositeImageData`, `skipThumbnail` et `skipLayerImageData`. Pour les tests de structure, ça suffit ; pour lire les pixels, utiliser psd-tools (Python).
- Rendu d'un calque isolé 1080 × 1080 : 10 à 60 ms. L'objectif « 20 calques en moins de 30 s » est très largement tenu.

## Sources

- [Créer des skills (claude.com)](https://claude.com/docs/skills/how-to) : format du zip, champs `name` et `description`.
- [Guide des skills de l'API (platform.claude.com)](https://platform.claude.com/docs/en/build-with-claude/skills-guide) : 30 Mo maximum, pas de réseau, pas d'installation.
- [How to create custom skills (support.claude.com)](https://support.claude.com/en/articles/12512198-how-to-create-custom-skills) : claude.ai peut installer des paquets npm et PyPI, l'API non.
