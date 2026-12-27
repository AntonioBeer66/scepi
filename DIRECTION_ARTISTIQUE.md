# SCEP Invaders : direction artistique

Ce document décrit le site tel qu'il est et les règles pour le faire évoluer
sans le dénaturer. Les valeurs viennent de `site/assets/css/styles.css` ; en
cas d'écart, c'est le CSS qui a raison et ce document qu'il faut corriger.

## L'idée en une phrase

**Les bandes.** L'emblème est un envahisseur violet posé sur des bandes
franches, de l'or à la brique. Le site est construit pareil : des aplats
empilés, sans fondu ni halo, et **un seul grand aplat vif par écran**.

- **Pages vitrines et légales** (`<html class="vitrine">`) : fond violet nuit
  (`#180A2E`). La couleur vit dans des panneaux arrondis, un cran plus clairs,
  sur 1 240 px au plus. Le fond crème a été essayé et écarté : trop clair.
- **Jeux et page 404** : fond violet, bandes bord à bord.

C'est aussi l'histoire de la borne de 1978 : un écran en noir et blanc,
coloré par des bandes de cellophane collées dessus. Un envahisseur prend la
couleur de la bande qu'il traverse.

## Couleurs

| Jeton | Valeur | Rôle |
| --- | --- | --- |
| `--gold` | `#F6C62C` | Première bande, action principale sur fond violet, rubrique active |
| `--amber` | `#EEB02C` | Deuxième bande |
| `--ochre` | `#E59A2E` | Troisième bande |
| `--orange` | `#DA7A2C` | Quatrième bande |
| `--rust` | `#CB5730` | Cinquième bande |
| `--brick` | `#B43C2E` | Dernière bande |
| `--bg` / `--ink` | `#24123f` | Fond des pages de jeu, panneaux des pages vitrines ; encre sur l'or, l'ocre et l'orange |
| `--deep` | `#180a2e` | En-tête, pied, écran de borne ; fond des pages vitrines, où `--deep` vaut `#24123f` |
| `--surface` | `#351C63` | Champs, boutons secondaires, panneaux |
| `--text` | `#FFF8E8` | Texte sur violet et sur brique |
| `--muted` | `#CABDE3` | Texte secondaire sur violet |
| `--green` | `#74E39B` | Coinche seulement ; tapis `#0F5A3E` |
| lilas | `#B9A2F3` | Échecs seulement, encre violette dessus |

- Les couleurs des bandes viennent de l'emblème, un peu adoucies, dans son ordre.
- `.is-amber`, `.is-ochre` et `.is-orange` posent un fond `--surface`.
- Une bande se pose avec `.band` et `.is-gold`, `.is-amber`, `.is-ochre`,
  `.is-orange`, `.is-brick` ou `.is-deep`. Elle redéfinit `--text`, `--muted`,
  `--line` et `--focus` : ce qu'on met dedans reste lisible.
- Encre violette de l'or à l'orange, crème sur la rouille et la brique.
  Contraste d'au moins 4,5:1 (3:1 pour les grands titres).
- Rouge des cartes et des actions risquées : inchangé dans les jeux.

## Typographie

| Rôle | Police |
| --- | --- |
| Titres, boutons, chiffres | **Anybody**, variable en graisse (400-900) et en largeur (50-150 %) |
| Texte | **Atkinson Hyperlegible Next** 400-800, 16 à 17 px, interligne 1,5 à 1,6 |

Les deux sont hébergées dans `assets/fonts/` (SIL OFL).

- **La largeur est l'outil expressif.** `font-stretch` met deux lignes à la
  même longueur (SCEP large, INVADERS serré), étire un titre au survol,
  marque la rubrique active du menu. On joue la largeur avant la taille.
- **Tailles sages** : grand titre d'accueil 52 px au plus (38 px sur téléphone).
  Accueil, Jeux et Coinche : titres de section 20 à 34 px, texte 15 px. Les champs
  gardent 16 px, sinon l'iPhone zoome.
- **Tables du lobby** : un tapis vert arrondi, une colonne par équipe, une pilule
  par place. Le bouton ne passe en or que lorsqu'on écrit son pseudo.
- Pas de monospace, pas de petites capitales espacées, pas de surtitre
  au-dessus d'un titre.
- Tailles en `rem` sur les pages ; le HUD de la coinche et l'échiquier
  restent en `px`.

## Formes

- Pages vitrines : panneaux à coins de 28 px, photos 24 px, champs 12 px.
  Pages de jeu : coins droits. Boutons en pilule partout.
- Pas de filet autour d'un panneau, pas de flou, pas de halo.
- Détails de pixel : les envahisseurs, les abris, les marches de l'aplat d'or.
- `--stripes` : les cinq bandes en filet, sous l'en-tête et au-dessus du pied des
  pages de jeu. À utiliser rarement ailleurs.
- La partie de coinche a des panneaux arrondis (20 à 24 px), des boutons en
  pilule et des tuiles à 12 px. Sa barre garde la même hauteur toute la partie :
  sinon la table saute.

## Mise en page

- `main` n'est pas un conteneur : chaque section porte
  son `.container` (1 160 px au plus, marges de 40 px, 20 px sur téléphone).
- Deux sections qui se suivent n'ont jamais la même composition.
- Chaque page a son ouverture et son ordre de bandes.
- Le pied de page finit sur une phrase courte, 32 px au plus.
- Téléphone : le menu ouvert est une pile de bandes.

## Images

- Emblème et **Invadachan** : jamais recadrés, recolorés ni déformés.
  L'emblème se pose sur le violet, dont il porte le contour.
- Peu de photos : aucune dans l'ouverture de l'accueil, jamais deux fois la même sur une page.
- Photos de l'asso seulement, en grand, avec un `alt` qui dit
  ce qu'on voit.
- `node tools/gen-icons.mjs` régénère les icônes et les aperçus de liens.

## Mouvement

- Tout déplacement est continu, à la fréquence de l'écran (120 Hz s'il le
  permet) : pas de `steps()` sur un mouvement, et `transform` ou `opacity`
  plutôt que `left`/`top`. Les envahisseurs glissent ; seules leurs deux poses
  alternent net. C'est le mouvement de la maison : un seul par page.
- Un titre peut s'étirer au survol (`font-stretch`, 0,35 à 0,5 s, `--ease-out`).
- Retour d'appui 80 ms ; panneaux 200 ms.
- **Au défilement**, six gestes et pas un de plus : les titres sortent de leur
  ligne une fois (`.rv`, `main.js`) ; les photos coulissent dans leur cadre
  (`coulisse`) ; l'ouverture recule derrière la suite (`recule`) ; l'éventail de
  cartes de l'accueil s'ouvre (`eventail`) ; la mascotte file le long des bandes
  (`file`) ; une table de jeu recouverte recule et s'assombrit (`recouverte`).
  Entre deux tables, 45 % d'écran de pause. Tous sauf les titres suivent la position
  de la page (`view()`). Paragraphes, listes et boutons ne bougent pas.
- À la souris, la page glisse avec Lenis (`assets/js/lenis.min.js`, MIT). Au
  doigt, défilement natif. Rien de tout cela sur les pages de jeu.
- D'une page à l'autre, un fondu court sous un en-tête fixe.
- Survols sous `@media (hover: hover)`. `prefers-reduced-motion` arrête la
  marche mais garde les temps de lecture du jeu.
- Rien de flouté par-dessus le canevas de la coinche.

## Feuilles de style

`styles.css` porte le commun et la partie de coinche. Chaque page a la sienne :
`home`, `asso`, `evenements`, `jeux`, `contact`, `actus`, `echecs`,
`coinche-salon`, `coinche-plus`, `ecole`, `marque`, `invaders`,
`qui-commence`. Une feuille utile hors ligne s'ajoute à `site/sw.js`.

## Téléphone

Le site sert surtout sur téléphone, parfois ancien, et dans l'appli Android.

- Champs à 16 px au moins, cibles de 44 px, `touch-action: manipulation`.
- `vh` avant `svh` ou `dvh` ; pas d'imbrication CSS ni de `color-mix`.
- `theme-color` `#180a2e` sur chaque page.
- Vérifier sur un vrai téléphone, de préférence un ancien.

## Le ton

- **On tutoie**, sauf sur Contact, qui parle aussi aux entreprises.
- Phrases courtes, verbes d'action sur les boutons.
- Les erreurs disent ce qui se passe et quoi faire, sans s'excuser.
- De l'humour dans les bulles des bots, la page 404 et le pied de page,
  jamais dans les règles ni les erreurs.
- Pas de lien vers GitHub ni vers des fichiers `.md` : le site se suffit.
