# Choisir les effets de l'éclairage automatique, morceau par morceau — conception

Date : 2026-12-22. Principe validé en conversation : « tu décoches, tu régénères, l'appli compose avec le reste ».

## Pourquoi

L'éclairage automatique choisit seul. Pour enlever le strobe ou les flammes d'un morceau, il faut supprimer les blocs un par un, et ils reviennent à chaque régénération.

## Approches étudiées

1. Retirer les effets décochés, sans rien mettre à la place : simple, mais laisse des trous (lyres immobiles, barres LED fixes au refrain).
2. **Remplacer chaque effet décoché par le plus proche encore permis** (choisie) : même vitesse, même ampleur, à peu près autant de lumière. À défaut, une lumière fixe.
3. Des réglages par genre ou des profils à enregistrer : trop pour le besoin.

## Comportement

- **Où** : panneau du morceau, liste repliée « Effets automatiques », tout coché au départ. Rangée par Flashs, Intensité, Couleur, Mouvement, Effets spéciaux (seulement ceux posés sur scène).
- **Ce qui ne se décoche pas** : niveau, montée, descente, couleur fixe, fondu de couleur, position fixe. C'est la base de tout éclairage.
- **Quand** : à la régénération, du morceau entier, d'une partie ou d'une variante. Cocher ou décocher ne change rien aux lumières déjà posées. À la main, tous les effets restent disponibles.
- **Strobe décoché** : les projecteurs strobe restent éteints dans l'éclairage automatique.
- **Pulsation décochée** : entre deux strobes, le Scintillement éteint les projecteurs strobe à sa place ; sans lui non plus, ils restent éteints.
- **Flash décoché** : plus de blinders ; avant un refrain ou un breakdown, une montée remplace les flashs.
- **Effet spécial décoché** : pas de tir, rien à la place.
- **Refrains** : une signature de genre qui n'a plus aucun effet permis laisse place à l'éclairage habituel de la partie.
- **Enregistré** dans le `.show`, annulable, propre au morceau : un nouvel import repart de tout coché. On garde la liste des effets écartés : un effet ajouté plus tard à l'appli sera permis. Tout coché : même résultat qu'avant ce chantier, au bloc près.

## Hors sujet

Choix par partie, par genre ou par appareil ; la même liste à l'import.
