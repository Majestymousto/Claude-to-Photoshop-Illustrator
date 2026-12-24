# Embedded fonts

Only these families can be used in `font-family`. Write the family name exactly as shown, without fallbacks. If a weight is missing, the nearest embedded weight is used and the report says so.

| Family | Style | Weights | Good for | PostScript names |
|---|---|---|---|---|
| Inter | sans-serif | 700, 600, 500, 400 | body text, UI, small sizes | `Inter-Bold`, `Inter-SemiBold`, `Inter-Medium`, `Inter-Regular` |
| Lato | sans-serif | 700, 400 | body text, menus, long text | `Lato-Bold`, `Lato-Regular` |
| Montserrat | sans-serif | 700, 800, 400 | titles and body, modern, very legible | `Montserrat-Bold`, `Montserrat-ExtraBold`, `Montserrat-Regular` |
| Poppins | sans-serif | 700, 400, 600 | friendly titles, social media | `Poppins-Bold`, `Poppins-Regular`, `Poppins-SemiBold` |
| DM Serif Display | serif | 400 | elegant big titles | `DMSerifDisplay-Regular` |
| Lora | serif | 700, 400 | serif body text, editorial | `Lora-Bold`, `Lora-Regular` |
| Playfair Display | serif | 700, 400 | elegant titles, invitations, menus | `PlayfairDisplay-Bold`, `PlayfairDisplay-Regular` |
| Abril Fatface | display | 400 | fashion and magazine titles | `AbrilFatface-Regular` |
| Anton | display | 400 | impact titles, thumbnails | `Anton-Regular` |
| Bebas Neue | display | 400 | big uppercase titles, posters (single weight, caps only) | `BebasNeue-Regular` |
| Oswald | display | 700, 500 | condensed titles, banners | `Oswald-Bold`, `Oswald-Medium` |
| Dancing Script | script | 700 | handwritten accents | `DancingScript-Bold` |
| Great Vibes | script | 400 | wedding and formal invitations | `GreatVibes-Regular` |
| Pacifico | script | 400 | casual script, food, summer | `Pacifico-Regular` |

Weights: 400 regular, 500 medium, 600 semibold, 700 bold, 800 extrabold.

## For the user

Photoshop replaces a font that is not installed. The export report lists the fonts used with their Google Fonts download link. In Photopea, these fonts are already available.

All fonts are under the SIL Open Font License 1.1 (see `fonts/licences/`).

## Polices fournies par l'utilisateur

Une police de marque absente de cette liste peut être utilisée si l'utilisateur fournit son fichier `.ttf` ou `.otf` : option `--fonts fichier.ttf` ou `--fonts dossier/` (répétable) sur `check`, l'export et `import`. Le nom de famille à écrire dans `font-family` est celui que déclare le fichier (le message d'erreur de `check --fonts …` liste les familles utilisables). Les polices web `.woff`/`.woff2` et les collections `.ttc` ne sont pas acceptées.
