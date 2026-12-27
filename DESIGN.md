---
name: SCEP Invaders
description: Le club de jeux de l'ESCP, construit avec les bandes de son emblème.
colors:
  violet: "#24123f"
  deep: "#180a2e"
  surface: "#351c63"
  gold: "#f6c62c"
  amber: "#eeb02c"
  ochre: "#e59a2e"
  orange: "#da7a2c"
  rust: "#cb5730"
  brick: "#b43c2e"
  text: "#fff8e8"
  muted: "#cabde3"
  coinche-green: "#74e39b"
  felt: "#0f5a3e"
  chess-lilac: "#b9a2f3"
typography:
  display:
    fontFamily: "Anybody, Arial Black, system-ui, sans-serif"
    fontSize: "clamp(2.375rem, 2.05rem + 1.33vw, 3.25rem)"
    fontWeight: 750
    lineHeight: 1.05
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Anybody, Arial Black, system-ui, sans-serif"
    fontSize: "clamp(1.52rem, 1.286rem + 0.96vw, 2.149rem)"
    fontWeight: 750
    lineHeight: 1.12
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  none: "0px"
  field: "12px"
  photo: "24px"
  panel: "28px"
  pill: "999px"
spacing:
  gutter-mobile: "20px"
  gutter-desktop: "40px"
  band-mobile: "60px"
  band: "88px"
  container: "1160px"
components:
  button-primary:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.violet}"
    rounded: "{rounded.pill}"
    padding: "11px 18px"
    height: "46px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
  band-gold:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.violet}"
  band-brick:
    backgroundColor: "{colors.brick}"
    textColor: "{colors.text}"
---

# Design System: SCEP Invaders

La référence détaillée, avec les raisons, est `DIRECTION_ARTISTIQUE.md`.

## Overview

**Creative North Star: « Les bandes »**. L'emblème est un envahisseur violet sur
des bandes franches, de l'or à la brique. Les pages vitrines et légales
(`<html class="vitrine">`) ont un fond violet nuit (`#180a2e`) ; la couleur vit
dans des panneaux arrondis, un cran plus clairs, sur 1 240 px au plus. Les jeux et la
page 404 gardent le violet `#24123f` et des bandes bord à bord.

**The One Color Rule.** Un seul grand aplat vif par écran.

## Colors

**The Emblem Order Rule.** Or, ambre, ocre, orange, rouille, brique : dans cet
ordre, en aplats, jamais fondus.

**The Ink Rule.** Encre violette de l'or à l'orange, crème sur rouille et brique.

**The Green Table Rule.** Le vert n'appartient qu'à la coinche, le lilas aux échecs.

## Typography

**The Width Rule.** La largeur d'Anybody (`font-stretch`, 50 à 150 %) porte
l'expression : on la change avant de changer la taille.

**The Quiet Type Rule.** Grand titre d’accueil 52 px au plus, titres de section
24 à 34 px, texte 16 à 17 px.

## Elevation

Aucune ombre sur les pages. Seuls les panneaux posés sur la table de coinche flottent.

## Components

- **Bandes** : `.band` + `.is-*`, couleurs de texte redéfinies par la bande.
- **Panneaux** : `.panneau` ou `.band.is-*` sur une page vitrine, coins de 28 px.
- **Boutons** : aplat, en pilule, 46px de haut. Une action principale par zone.
- **Navigation** : rubrique active soulignée d'un filet or ; sur téléphone, une pile de bandes.
- **Envahisseurs** : deux poses, marche glissée (sans `steps()`).

## Do's and Don'ts

- **Do** donner à chaque page son ouverture et son ordre de bandes.
- **Do** montrer les photos en grand, coins de 24 px.
- **Don't** utiliser halo, flou, ombre, filet autour d'un panneau, monospace ou surtitre.
- **Don't** recadrer, recolorer ou déformer l'emblème ni Invadachan.
- **Do** lier le mouvement au défilement : titres qui sortent de leur ligne, photos qui coulissent dans leur cadre, ouverture qui recule, éventail qui s'ouvre.
- **Don't** faire apparaître paragraphes, listes ou boutons un par un.
- **Don't** animer au défilement un jeu, un formulaire ou une page légale.
