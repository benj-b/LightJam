# Journal des décisions — setlists, livraison 2

Branche `setlist-transitions`, posée sur `setlist-liste`. Conception : `docs/superpowers/specs/2026-12-22-setlist-transitions-design.md` ; plan : `docs/superpowers/plans/2026-12-22-setlist-transitions.md`.

## Décisions prises (Ruling)

- Ruling : les tâches 1 et 2 partagent un commit — le noir dépend de qui marche — coût si faux : un commit plus gros à relire
- Ruling : un clavier ou une batterie qui change de place fait passer par un noir bref, même en transition éclairée — un instrument ne marche pas tout seul — coût si faux : une règle dans `sceneChanges`
- Ruling : la vidéo dure une image de plus que l'extinction — certains lecteurs gardent la dernière image à l'écran — coût si faux : une image
- Ruling : « Exporter le concert… » reprend les réglages de l'onglet « Rendu », caméra comprise — un seul endroit à régler — coût si faux : des plans cadrés à la main ignorés si la caméra reste sur « Réalisateur »

## Corrigé après la relecture finale

Aucun point critique. Chaque point corrigé a son test RED→GREEN, sauf mention contraire. Pas de seconde relecture.

- Important : saut des musiciens (jusqu'à 0,9 m) au départ d'un morceau dont la grille commence avant le son
- Important : étincelles, CO₂ et confettis de la fin coupés net au changement de morceau, en transition éclairée
- Mineurs : éclair quand un noir bref était interrompu ; ouverture de faisceau qui sautait ; dernière image pas tout à fait noire ; contournement par-devant un musicien ; passage hors de la scène près du bord ; morceau filmé gardé en mémoire ; Espace qui lançait le concert depuis le panneau d'export
- La couleur des confettis qui restent (celle du morceau qui les a tirés) n'a pas de test à elle

## Reporté

- En lecture, une transition d'une seconde peut durer un peu plus : le son du morceau suivant ne se décode qu'à son entrée. La vidéo n'est pas concernée.

## Pas vérifié

- De vrais morceaux dans un concert exporté : durée de l'export, mémoire, plusieurs milliers d'images
- 4K et 60 images/s sur un concert
- Fermeture réelle de la fenêtre pendant l'export (testée avec une fenêtre simulée)
