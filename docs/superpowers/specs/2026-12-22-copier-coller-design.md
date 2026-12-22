# Copier-coller complet — conception courte

Demandé le 2026-12-22 (« go » à la suite proposée après le choix des effets). Complète le copier-coller des blocs (`2026-12-21-retours-utilisation-design.md`, § 1).

## But
Refaire ailleurs ce qu'on a déjà réglé : une courbe dessinée à la main, ou un refrain entier pris dans un autre morceau ouvert dans une deuxième fenêtre LightJam.

## Points de courbe
- Ctrl+C, Ctrl+V et Ctrl+D marchent sur les points comme sur les blocs, et sur un mélange des deux (décalages gardés).
- Clic droit sur un point : « Copier », « Dupliquer », « Sélectionner toute la courbe », puis les choix actuels. « Supprimer » agit sur toute la sélection quand le point en fait partie.
- Maj + clic : sélectionne tous les points de la ligne entre le dernier choisi et celui-ci. Ctrl + clic : un par un.
- Clic droit dans le vide d'une ligne : « Coller ici », et « Sélectionner toute la courbe » s'il y a des points.
- **Coller une courbe la recopie telle quelle** : les points déjà présents entre le premier et le dernier point collés sont remplacés. Une seule annulation remet tout.
- **Dupliquer des points** : la copie commence au temps suivant (courbe de moins d'une mesure) ou à la mesure suivante, jamais sur le dernier point. Avec des blocs qui finissent au même endroit que la courbe, la copie commence juste après, et les deux courbes gardent leur forme.
- « Coller ici » demande le même paramètre, et des points venant d'une seule ligne.

## D'une fenêtre à l'autre
- Ouvrir LightJam deux fois marche déjà. Copier écrit aussi dans le presse-papiers de Windows, dans un format propre à LightJam ; la fenêtre où l'on revient le lit.
- Copier du texte ailleurs n'efface pas les blocs copiés dans LightJam.
- **Où vont les blocs** : même piste ; sinon mêmes appareils (morceaux faits avec « même scène ») ; sinon, dans un autre projet, les appareils qui ressemblent le plus : même nom et même type, puis même type et même rôle, puis même rôle, puis même type. Deux pistes d'origine ne vont jamais sur la même. Un projecteur piloté seul (solo, silence) va sur un seul projecteur, jamais sur un groupe entier ; un groupe va sur un groupe, sinon sur tous les projecteurs semblables qui ne sont pas groupés. Un effet spécial ne va que sur un effet spécial du même type.
- Un réglage que l'appareil d'arrivée n'a pas (mouvement sur un PAR) n'est pas collé.
- Ce qui n'a pas trouvé sa place est annoncé : « 3 éléments n'ont pas été collés : ce projet n'a pas d'appareil qui corresponde. »
- Dans le même projet, un bloc dont l'appareil a été supprimé n'est pas collé ailleurs.
- Un contenu illisible ou d'une autre version est ignoré, sans planter.

## Une partie entière (ajouté le 2026-12-22, « Oui, ajoute-la »)
- Clic droit sur une section : « Copier l'éclairage », puis « Remplacer par l'éclairage copié » sur une autre section, du même morceau ou d'un autre. Aussi avec Ctrl+C et Ctrl+V sur la section choisie.
- **Tout ce qui éclaire la partie est copié**, sur toutes les pistes ; blocs et courbes à cheval sont coupés à ses bords.
- **Coller remplace** l'éclairage de la section d'arrivée, une seule annulation remet tout. Partie plus courte : répétée jusqu'au bout. Plus longue : coupée.
- Ctrl+V sans autre section choisie : à la tête de lecture, pour la durée copiée.
- Le noir d'un temps avant la section suivante appartient à celle-ci : il n'est ni copié, ni effacé.
- Dans un autre projet, les projecteurs sans équivalent dans le projet d'origine gardent leur éclairage. Un groupe dont tous les projecteurs reçoivent la copie perd le sien à cet endroit ; un groupe qui en a d'autres le garde.
- **Une courbe peut s'arrêter** : nouveau type de point « Fin de la courbe » (clic droit sur un point). Après lui la piste ne répond plus, jusqu'au point suivant. La copie s'en sert pour que la courbe collée ne déborde pas de la partie.
- Collée à la tête de lecture, la copie s'arrête à la fin du morceau.

## Approches
1. **Presse-papiers de Windows, relu au retour dans la fenêtre (choisi)** : simple, les menus savent tout de suite s'il y a de quoi coller.
2. Texte lisible dans le presse-papiers : collerait du charabia dans les autres logiciels.
3. Plusieurs fenêtres dans une seule appli : gros changement de l'enregistrement et de la fermeture, sans gain ici.

## Hors sujet
Copier la section elle-même (nom, tempo), copier une couleur entre fenêtres, déplacer plusieurs points à la fois, Alt + glisser sur un point.
