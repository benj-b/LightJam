# Retours d'utilisation (après le chantier 4) — conception courte

Approuvée dans la conversation du 2026-12-21 : l'utilisateur a listé six retours ; propositions présentées, « Tous » pour les effets supplémentaires. À faire après la pyrotechnie, sur une branche qui part de `etape2-pyro`.

## 1. Dupliquer, copier-coller dans la timeline
- Sélection d'un ou plusieurs blocs ; Ctrl+C / Ctrl+V : collés à la tête de lecture, sur la même ligne (même paramètre ; plusieurs lignes : décalages relatifs gardés).
- Ctrl+D : duplique juste après le bloc (ou la sélection).
- Alt + glisser : duplique en déplaçant.
- « Copier », « Coller », « Dupliquer » au clic droit. Une entrée d'annulation par action.

## 2. Plus fin qu'¼ de temps
- Ce n'est pas une limite des appareils (une LED suit des flashs de 1/16 de temps, le DMX se rafraîchit ~40 fois par seconde) : `MIN_CLIP_LENGTH` = 0,25 temps et l'aimantation (libre, mesure, temps, ½ temps).
- Ajouter l'aimantation « ¼ temps » et « ⅛ temps » ; durée minimale d'un bloc 1/16 de temps.
- « Flash » s'éteint sur la durée de son bloc (au lieu d'un temps entier).

## 3. Effets supplémentaires (tous)
- Intensité : Descente, Vague (ondulation à travers le groupe), Scintillement (flashs au hasard, déterministes), Pair / impair, Respiration.
- Couleur : Arc-en-ciel, Chenillard de couleurs (2–3 couleurs qui tournent dans le groupe), Alternance de deux couleurs au rythme.
- Mouvement : Huit, Ballyhoo, Éventail, Vague de tilt.
- Tous rythmiques sur le tempo ressenti quand c'est pertinent ; réglages raisonnables ; présents dans la liste d'effets de la bibliothèque. L'éclairage automatique peut en utiliser certains (à décider dans le plan, sans changer les règles actuelles pour les projets existants tant qu'on ne régénère pas).

## 4. Copier une couleur
- Clic droit sur un bloc de couleur ou une clé de couleur : « Copier la couleur », « Coller la couleur ».
- Dans le choix de couleur : une rangée « Couleurs du morceau » avec les couleurs déjà utilisées dans le programme.

## 5. Curseur au-dessus du texte
- Dans le panneau de droite étroit, le curseur d'un réglage d'effet (ex. « Pulsation sur les temps », Profondeur) passe au-dessus du libellé : corriger la mise en page (`.pn-slider` dans `ui/panels/panels.css`) et vérifier sur tous les effets.

## 6. Nom du fichier
- Barre de titre de la fenêtre et haut de l'appli : « LightJam — <nom>.show », avec « • » quand il y a des modifications non enregistrées ; « Sans titre » avant le premier enregistrement.
