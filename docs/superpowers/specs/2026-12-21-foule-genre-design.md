# Foule et musiciens selon le genre — conception

*Validée par l'utilisateur le 2026-12-21 (« Oui, approche 2 »).*

## Intention
La foule et les musiciens doivent réagir au genre et à la partie du morceau (idée de l'utilisateur du 2026-12-19) : headbang, slams, pits et wall of death en rock / métal, vagues de lumières sur les morceaux lents. Cela se voit dans l'éditeur et dans l'export vidéo.

## Approches
1. Tout automatique : rien à corriger quand un pit tombe au mauvais endroit.
2. **Automatique avec un choix par partie (retenue)** : réglage « Foule » dans l'inspecteur d'une partie, comme le BPM.
3. Une piste « Foule » dans la timeline : précis, mais une ligne de plus à gérer pour un détail.

## Comportement

| Moment | Foule (automatique) | Musiciens |
|---|---|---|
| Métal, énergie haute hors breakdown | Headbang + slams | headbang |
| Métal, breakdown | 1er : Wall of death ; ensuite Circle pit, Mosh pit en alternance | headbang ample |
| Rock, refrain d'énergie haute | Headbang (1er, 3e…) ou Danse (2e, 4e… : sauts) + slams | headbang léger |
| Rock, breakdown | Mosh pit | headbang |
| Ambiance planante / mélancolique / romantique, énergie basse ou moyenne, tout genre | Lumières | comme avant |
| Le reste | Danse (comme avant) | comme avant |

- **Wall of death :** la foule s'écarte pendant les 8 derniers temps ressentis de la partie précédente, attend face à face, court et se rencontre sur le premier temps, puis mosh pit. Sans au moins 4 temps avant : mosh pit directement.
- **Pits :** cercle au milieu de la foule ; ceux qui y sont courent en rond (Circle pit) ou se bousculent (Mosh pit). Moins de 6 personnes dans le cercle : headbang à la place.
- **Slams :** une personne portée au-dessus des têtes vers la scène ; club 1, salle 2, plein air 4 à la fois au plus. Les gens dessous lèvent les bras.
- **Headbang :** suit le temps ressenti ; un coup de tête tous les deux temps au-dessus de 150 BPM ressentis. Le batteur et le chanteur ne bougent que la tête ; un musicien qui « chante aussi » aussi (la bouche reste au micro).
- **Lumières :** environ deux personnes sur trois lèvent un téléphone ; la vague traverse la salle. Petits points brillants, sans éclairer la scène.
- **Réglage « Foule »** par partie : Automatique (avec le résultat entre parenthèses), Danse, Headbang, Mosh pit, Circle pit, Wall of death, Lumières, Calme. Il ne change que la foule ; les musiciens suivent le genre.
- Enregistré dans le fichier ; annulable ; les anciens fichiers s'ouvrent en Automatique. Aucune lumière du programme ne change.

## À ne pas casser
Les parties en « Danse » bougent exactement comme avant. Mouvements calculés seulement à partir de la position du morceau (pause, déplacement, export identiques). Pas d'allocation par image.

## Hors sujet
Les 12 effets dans l'éclairage automatique (chantier suivant), musicien qui saute dans la foule, sons de foule.
