# Caméra « Mes plans » : conception

**Accord de l'utilisateur (2026-12-22) :** « Oui, partie par partie ».

## But
Décider soi-même ce que la vidéo montre à certains moments (le guitariste pendant le solo), sans avoir à filmer tout le morceau.

## Ce qu'on voit
- Onglet Rendu, réglage « Caméra » : un choix de plus, « Mes plans ». En dessous, la liste des parties du morceau : « Auto », « Mon plan, fixe » ou « Mon plan, début → fin ».
- **Choisir une partie** place la tête de lecture à son début et permet de cadrer dans l'aperçu : glisser pour tourner, molette pour zoomer, clic droit glissé pour décaler. Ce que l'aperçu montre est ce qui sera filmé.
- « Cadrer le début » et « Cadrer la fin ». Avec un début seul, le plan est fixe. Avec une fin, la caméra glisse lentement de l'un à l'autre, sur toute la partie. Cadrer la fin d'une partie « Auto » garde comme début le cadrage automatique.
- « Enlever le mouvement » revient au plan fixe. « Remettre en auto » efface le plan. « Même plan partout » le copie sur toutes les parties.
- Les parties « Auto » gardent exactement le plan que le « Réalisateur » leur donne.
- Lancer la lecture montre le résultat, depuis le début de la partie si on cadrait sa fin ; la recliquer dans la liste permet de reprendre le cadrage.
- Chaque geste est une annulation (Ctrl+Z) ; pendant un geste, Ctrl+Z l'abandonne. Les plans sont dans le fichier `.show`. Un projet qui en contient s'ouvre avec la caméra « Mes plans ».
- Couper une partie dans la timeline : la première moitié garde le plan, la seconde tient son dernier cadrage.

## Approches
1. Une seule vue libre pour toute la vidéo : simple, mais image fixe tout le morceau.
2. **Des plans partie par partie (choisie)** : le Réalisateur filme, on remplace là où on veut. « Même plan partout » couvre aussi la 1.
3. Filmer à la main pendant la lecture : libre, mais les gestes se voient et une erreur oblige à tout refaire.

## Hors sujet
Plusieurs plans dans une même partie, trajets à plus de deux points, réglage de l'objectif, caméra qui suit un musicien.

## Choix techniques
- `Section.shot?: { from, to? }`, chaque cadrage étant `{ position, target }` en mètres. Absent = automatique ; un plan abîmé dans le fichier redevient automatique. Le numéro de version du fichier ne change pas : une version plus ancienne de LightJam ignore les plans.
- Entre le début et la fin, la caméra tourne autour du point visé (angle, hauteur et distance glissent), pour ne jamais traverser la scène en ligne droite.
- La caméra ne passe pas sous le sol ; distance de 1,5 à 90 m comme dans Studio.
