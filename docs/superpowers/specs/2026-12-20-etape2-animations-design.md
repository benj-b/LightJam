# Étape 2, chantier 3 — animer les instruments et le chant

Conception courte, approuvée dans la conversation du 2026-12-20 (« Oui, go »).

## Pourquoi

Les musiciens sautillent, se balancent et hochent la tête au tempo, mais leurs bras sont des segments droits figés : personne ne joue vraiment. L'utilisateur veut voir un groupe qui joue, et pouvoir dire qui joue de quel instrument dans chaque partie (son cas : guitariste qui passe au piano sur un morceau).

## Objectifs

1. Batteur, guitaristes, bassiste, claviériste et chanteur·se jouent en rythme, sur le **tempo ressenti** (un breakdown en demi-tempo ralentit les gestes).
2. Le chant (instrument « Chant ») bouge un peu, micro en main dans les parties moyennes et fortes.
3. Pour un membre qui a un second instrument, on choisit dans chaque partie lequel il joue ; il s'y rend au début de la partie.
4. Aucun ralentissement visible : douze musiciens animés à 60 images par seconde.

## Hors sujet

- Headbang des musiciens, idées de foule (pogo, slams…) : plus tard.
- Doigtés réalistes, notes réelles, synchronisation au solo réel de la guitare.
- Membres « Autre » : ils gardent la pose actuelle.

## Approches envisagées

1. **Calcul pur des positions des mains (et du pied, du micro, du déplacement) à chaque image, puis bras articulés en deux segments (épaule–coude–main) résolus par une petite cinématique inverse** (retenue). Déterministe comme les danses actuelles (une pause garde la pose de son temps), testable sans 3D, sans fichier d'animation.
2. **Animations enregistrées (clips) par instrument, jouées au tempo.** Il faudrait créer et embarquer des clips, les recaler sur un tempo variable et le demi-tempo : plus lourd et moins précis sur les frappes.
3. **Garder les bras droits et seulement faire osciller les instruments.** Trop pauvre : c'est justement ce que l'utilisateur veut dépasser.

## Comportement

Notations : « temps » = temps ressenti (`feltBeat`), mesure ressentie de 4 temps ressentis (ou le chiffre de la mesure en cours). « Partie libre » = section « Sans tempo ».

### Batteur
- **Grosse caisse** : le pied droit appuie à chaque coup de grosse caisse détecté (`song.kicks`) et remonte en 0,15 temps.
- **Charleston** : la main droite frappe en croches (deux frappes par temps).
- **Caisse claire** : la main gauche frappe sur les temps 2 et 4 de la mesure (temps pairs de la mesure).
- **Crash** : au premier temps de chaque partie, la main droite frappe la crash au lieu du charleston.
- Partie libre : mains posées, pas de frappe, roulement lent sur la ride une fois par mesure.

### Guitare et basse
- **Main qui gratte** (guitare) : un aller par temps dans une partie d'énergie basse ; aller sur le temps et retour sur le contretemps (croches) en énergie moyenne ou haute ; amplitude 6 à 8 cm.
- **Basse** : la main droite pince en alternance, en croches, petit geste (3 cm).
- **Main du manche** : change de position le long du manche à chaque mesure (positions tirées d'après le membre et la mesure, stables).
- Partie libre : un geste lent par mesure (accord tenu).

### Clavier
- Les deux mains appuient à tour de rôle sur les temps (enfoncement 2 à 3 cm) et se déplacent le long du clavier à chaque mesure.
- Partie libre : accord tenu, les mains restent posées.

### Chant (instrument « Chant »)
- Parties d'énergie moyenne ou haute (non libres, hors silence) : la main gauche prend le micro (le micro quitte le pied, qui reste en place) ; le personnage se déplace jusqu'à 0,5 m de sa place (surtout de côté, un peu en avant ou en arrière), vers un nouveau point toutes les 4 mesures, en glissant sur 1 temps ; il reste sur la scène.
- Refrain d'énergie haute : le bras droit se lève sur les temps 1 et 3, puis redescend.
- Parties basses, libres ou silence : retour au pied de micro, main sur le micro.
- Les membres qui « chantent aussi » ne bougent pas pour chanter (leur micro est sur pied ou sur perche).

### Second instrument, partie par partie
- Chaque membre qui a un second instrument garde la liste des parties où il le joue (`second.sections`, identifiants de sections). Par défaut : aucune (il joue son instrument principal partout).
- Panneau d'une partie : une ligne par membre qui a un second instrument, « Joue : *Principal* / *Second* » (libellés des instruments, par exemple « Guitare » / « Clavier »). Une entrée d'annulation par changement.
- Au début d'une partie où il joue le second : le personnage glisse en 1 temps jusqu'à sa place derrière le second instrument, et s'y tourne vers le public ; il revient à sa place au début d'une partie où il joue le principal.
- Guitare principale et clavier en second : il garde la guitare sur lui en jouant du clavier. Clavier principal et guitare (ou basse) en second : il prend l'instrument sur son stand (le stand reste vide).
- Un membre qui joue son second instrument est trouvé par l'éclairage automatique comme avant (pas de changement des règles de l'étape 2, chantier 2).

### Commun
- Les gestes s'ajoutent aux danses existantes (sautillement, balancement, hochement), qui ne changent pas.
- Pendant un glissement à la souris (chantier 1), le personnage déplacé garde sa pose de jeu.
- Sans morceau : pose de repos actuelle, mains sur l'instrument.

## Laissé au développeur

- Les courbes exactes des frappes et des gestes (respecter : au moment de la frappe, la baguette ou la main est au plus bas ; entre deux frappes elle est remontée d'au moins 5 cm).
- Les longueurs des segments du bras et l'orientation du coude (vers l'extérieur et le bas).
- La façon de mettre à jour les bras à chaque image sans recréer d'objets.
