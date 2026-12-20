# Étape 2, chantier 1 — placer les musiciens et les appareils à la souris dans la 3D

Conception courte, approuvée dans la conversation du 2026-12-20 (« Oui, on y va »).

## Pourquoi

Aujourd'hui on ne déplace un musicien ou un appareil qu'avec les champs X / Y / Z du panneau de droite, ou sur le plan vu de dessus de l'onglet Programmation. Dans la vue 3D, on ne peut que sélectionner. L'utilisateur veut attraper un élément dans la 3D et le poser où il veut, en voyant directement le résultat avec les lumières.

## Objectifs

- Onglet **Scène** : glisser un musicien ou un appareil dans la vue 3D.
- Tourner un musicien (vers où il regarde) à la souris.
- Un déplacement = une seule entrée d'annulation (Ctrl+Z).
- Un clic sans bouger sélectionne, exactement comme aujourd'hui.

## Hors sujet

- Les onglets Studio et Programmation ne changent pas (le plan 2D de Programmation garde son glissement).
- Pas de déplacement de plusieurs éléments à la fois : on déplace l'élément attrapé.
- Pas de réglage de l'orientation des appareils (pan / tilt) à la souris.
- Pas de collisions entre musiciens.

## Ce qu'il ne faut pas casser

- Tourner la caméra en glissant dans le vide, zoomer à la molette, les boutons Face / Côté / Plongée / Libre.
- Clic dans le vide = désélection ; Maj+clic = ajout à la sélection.
- Le plan 2D de Programmation et les champs X / Y / Z.

## Approches envisagées

1. **Rayon souris projeté sur un plan, aperçu local, validation au relâcher** (retenue). On calcule le point sous la souris sur le plancher (ou, pour un appareil accroché, sur le plan vertical de sa barre), on borne et on arrondit comme le plan 2D, on affiche la position en aperçu sans toucher au projet, et on écrit une seule fois au relâcher. Contrôle total des bornes, une seule entrée d'annulation, aucun gadget visuel encombrant.
2. **Gizmo `TransformControls` (flèches et anneaux de drei)**. Connu des logiciels 3D, mais encombrant sur une scène chargée, libre sur les trois axes (il faudrait le brider), en conflit avec les contrôles de caméra, et ce n'est pas « attraper et glisser ».
3. **`DragControls` de three.js**. Déplace dans le plan de la caméra, pas sur le sol : un musicien s'envolerait.

## Comportement

### Glisser

- Appui gauche sur un musicien ou un appareil, puis déplacement de plus de **4 px** : le glissement commence. Moins de 4 px au relâcher : c'est un clic, la sélection se comporte comme aujourd'hui.
- Au début du glissement, l'élément attrapé devient la sélection (s'il ne l'était pas déjà ; avec Maj, il est ajouté).
- Pendant le glissement, la caméra ne bouge pas (rotation et zoom désactivés), le curseur est une main fermée (`grabbing`). Au survol d'un élément déplaçable : main ouverte (`grab`).
- L'élément suit la souris en direct, avec ses lumières (aperçu, le projet n'est pas modifié).
- Relâcher : la position est écrite dans le projet, **une entrée d'annulation**. Si la position finale est identique à la position de départ, rien n'est écrit.
- **Échap** pendant le glissement : annulation, l'élément revient à sa place, rien n'est écrit.

### Où un élément peut aller

Mêmes règles que le plan 2D de Programmation (partagées dans un seul module) :

| Élément | Plan de glissement | Ce qui bouge | Bornes |
|---|---|---|---|
| Musicien | plancher, à sa hauteur | x, z | x ∈ [−largeur/2, largeur/2], z ∈ [−profondeur, 0] |
| Appareil au sol (`sol`) | plancher, à sa hauteur | x, z | x ∈ [−largeur/2, largeur/2], z ∈ [−profondeur, 0,5] |
| Appareil accroché (`pont`, `perche`) | plan vertical de sa barre (z constant) | x seulement | x ∈ [−largeur/2, largeur/2] |

- Pas de **5 cm**. La hauteur (y) ne change jamais ; pour un appareil accroché, z non plus : il reste sur sa barre, que la 3D rallonge déjà toute seule.
- Si le rayon de la souris ne coupe pas le plan (vue rasante), l'élément reste à sa dernière position valide.
- L'orientation d'un appareil (pan / tilt) ne change pas quand on le déplace.

### Tourner un musicien

- **Molette pendant le glissement** : ±15° par cran.
- **Poignée** : quand un seul musicien est sélectionné dans l'onglet Scène, un anneau fin apparaît au sol autour de lui, avec une petite boule devant (côté où il regarde). Glisser la boule tourne le musicien pour qu'il regarde vers la souris, par pas de **15°** ; avec **Maj**, sans pas. Relâcher = une entrée d'annulation ; Échap = annulation.
- `rotationY` est rangée dans [−π, π].
- Le panneau de droite d'un musicien gagne un champ « Orientation (°) » (0 = face au public), pour lire et corriger la valeur au degré près (décision de développement : sans lui, l'orientation n'est visible nulle part en chiffres).

### Limite connue

Les lumières déjà générées qui visent un musicien (douche sur le chant, lyres sur le soliste) ne le suivent pas quand on le déplace. « Régénérer cette section » les re-vise. À signaler à l'utilisateur.

## Ce qui est laissé au développeur

- Le découpage exact du code (contrôleur de glissement pur et testable, intégration React Three Fiber).
- Le dessin de l'anneau et de la boule (discrets, couleur de sélection existante).
- Pour les tests de bout en bout : une petite aide en lecture seule qui donne la position à l'écran d'un musicien ou d'un appareil (sans effet sur l'appli).
