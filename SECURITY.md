# Sécurité

## Ce que fait le skill

- Il tourne **hors ligne** : aucun appel réseau, aucune télémétrie (vérifié par les tests automatiques).
- Il lit seulement le fichier qu'on lui donne et écrit seulement dans le dossier de sortie.
- Le validateur refuse les SVG qui contiennent du script, des attributs `on…`, des `<foreignObject>`, ou des liens vers des ressources externes.

## Signaler une faille

Ne publie pas la faille dans une issue publique. Utilise l'onglet **Security > Report a vulnerability** du dépôt GitHub (signalement privé). Décris le fichier qui déclenche le problème et ce qui se passe. Réponse visée sous 7 jours.

## Versions suivies

Seule la dernière version publiée reçoit des correctifs.
