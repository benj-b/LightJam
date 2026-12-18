# Simulateur d'éclairage de scène pour groupe — Document de conception

*Date : 2026-12-18 — statut : validé par l'utilisateur*

## 1. Intention

Un outil pour un groupe de musique (et ses membres, chacun sur son ordinateur) qui permet de :

1. **s'amuser** à habiller en lumière les morceaux que le groupe joue, et en sortir une vidéo 3D avec le son ;
2. **préparer les lives** : la programmation faite dans l'outil est celle qui sera jouée en concert ;
3. **se projeter sur le matériel à acheter** : essayer virtuellement des kits de plus en plus fournis ;
4. à terme, **piloter les vrais projecteurs** (DMX) en live depuis l'outil.

Le cœur de l'expérience : on décrit sa scène, on dépose un enregistrement du groupe, l'outil analyse le morceau et propose une programmation lumière par défaut crédible, qu'on ajuste ensuite dans une timeline façon logiciel de musique (les membres connaissent Ableton/Reaper ; aucun n'a d'expérience de console lumière).

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- Déposer un WAV et voir en quelques minutes un show lumière qui « tombe juste » sur le morceau.
- Pouvoir tout retoucher simplement, avec précision quand on le veut.
- Que la même programmation serve au virtuel (3D, vidéo) et au réel (live, DMX).
- Partager un projet entre membres du groupe par simple fichier.

**Non-objectifs (pour l'instant)**
- Comptes utilisateurs, équipes, stockage en ligne, édition simultanée à plusieurs.
- Rendu photoréaliste « cinéma ».
- Catalogue de vrais modèles du commerce avec prix (types génériques d'abord).
- Toute fonction nécessitant internet ou un service payant (IA en ligne, etc.).
- Synchronisation avec un logiciel de musique (timecode, DAW).

**Anti-objectifs (ce qui serait un échec même si ça marche)**
- Un outil aussi intimidant qu'une console lumière pro : la cible, ce sont des musiciens.
- Une programmation automatique qui produit une bouillie de milliers de keyframes impossible à retoucher.
- Un live où la lumière se décale du groupe sans moyen simple de la recaler.

## 3. Contraintes

- **100 % hors ligne**, gratuit à l'usage.
- **Windows d'abord.** Un membre du groupe a un Mac : la version Mac viendra plus tard (Electron le permet ; une application Mac non signée demande un clic droit → Ouvrir à la première ouverture). Rien dans la conception ne doit empêcher la version Mac.
- Le groupe joue en live **sans clic**, en « libre », mais **la structure des morceaux est toujours la même** : seul le tempo varie d'un soir à l'autre.
- **Certains morceaux changent de tempo en cours de route, et des morceaux entiers ne sont pas en 4/4.** L'outil gère donc une carte de tempo et de métrique par morceau (voir §7).
- Les ordinateurs des membres peuvent être modestes : un réglage de qualité graphique (basse / moyenne / haute) existe dès la phase 1 ; l'export vidéo est toujours en qualité maximale.
- Le groupe utilise **deux Neural DSP Quad Cortex** (QC), qui doivent pouvoir servir de télécommande en live (tempo + déclenchements). L'envoi de MIDI Clock par le QC n'est pas confirmé officiellement : à tester sur leurs machines, avec une solution de repli prévue (voir §9).

## 4. Approches envisagées

| Approche | Pour | Contre |
|---|---|---|
| **A. Application de bureau en technologies web (Electron + Three.js)** — *retenue* | Interface riche (timeline, pistes, clips) rapide à construire et à faire évoluer ; MIDI, analyse audio, export vidéo, DMX USB et réseau (Art-Net) tous possibles ; comptes en ligne ajoutables plus tard | 3D très belle mais pas photoréaliste ; application lourde (~150 Mo) |
| B. Moteur de jeu (Godot / Unity) | Meilleur rendu 3D possible | Construire un éditeur de timeline riche y est lent et laborieux ; le temps partirait dans l'interface |
| C. Site web sans installation | Partage par simple lien | Pas de DMX réseau (Art-Net) depuis un navigateur, DMX USB partiel ; hébergement à prévoir ; contraire à l'objectif de piloter le réel |

**Choix : A**, validé par l'utilisateur. C'est la seule option sans point bloquant, et elle est la plus forte là où l'utilisateur passera son temps (la timeline). Un export vers un moteur de rendu haut de gamme reste possible plus tard sans changer l'outil.

## 5. Découpage en phases (ordre validé)

1. **Phase 1 — Le simulateur** : scène, groupe, appareils, dépôt audio, analyse, programmation par défaut, édition dans la timeline, 3D en direct, sauvegarde/partage de fichier.
2. **Phase 2 — L'export vidéo** 3D avec le son.
3. **Phase 3 — Le live** : mode live piloté par le QC (tempo, départ, sections, boutons d'effets), puis sortie DMX vers les vrais appareils.

Règle structurante : **dès la phase 1, les appareils sont modélisés comme de vrais projecteurs** (paramètres, canaux, modes) et **la timeline compte en mesures/temps**, pour que la phase 3 se branche sans refonte.

## 6. Parcours utilisateur (phase 1)

1. **Créer la scène** : choisir un type de lieu (ex. bar/petit club, salle de concert, plein air/festival) et un environnement (dimensions, décor, présence de fumée/brume).
2. **Placer le groupe** : ajouter des membres, leur instrument (chant, guitare, basse, batterie, clavier, autre) et les positionner sur scène (silhouettes stylisées, pas de personnages réalistes).
3. **Placer les appareils** : soit un par un depuis une bibliothèque de types génériques, soit en choisissant un **kit** *Débutant / Intermédiaire / Pro* qui pose automatiquement un ensemble cohérent. Chaque appareil a un **rôle** (wash de face, contre-jour, lyre spot, lyre beam, strobe, blinder, barre LED, PAR…) qui guide la programmation automatique.
4. **Déposer l'audio** (WAV, au minimum) : l'outil analyse le morceau.
5. **Répondre à deux questions** :
   - *Reprise ou compo ?* Pour une reprise : titre et artiste original (sert uniquement à nommer le projet — pas de recherche en ligne). Pour une compo : son nom.
   - *Ambiance* : l'outil en propose une d'après l'analyse audio ; l'utilisateur la confirme ou la change dans une liste.
6. **Programmation par défaut** générée pour les appareils présents. **Si aucun appareil n'est placé**, l'outil propose d'abord un kit adapté à la taille de la scène, puis le programme.
7. **Ajuster** dans la timeline, en voyant le résultat en 3D en direct.
8. **Sauvegarder / partager** le fichier projet.

## 7. Modèle de données

- **Projet = un morceau** (décision de l'utilisateur) : scène + groupe + appareils + groupes d'appareils + morceau + programmation. Pour éviter de tout refaire à chaque morceau, on peut **créer un morceau en reprenant la scène, le groupe et les appareils d'un autre** (appel de Claude). Format versionné (numéro de version de schéma) et identifiants uniques stables pour chaque objet, afin de permettre migrations et future synchronisation en ligne.
- **Scène** : type de lieu, dimensions, décor, réglage de brume.
- **Membre** : nom, instrument, position/orientation.
- **Appareil** : type générique, rôle, position/orientation (et accroche : sol, pont, perche), **profil** décrivant ses paramètres réels (intensité, couleur RVB(+blanc), température de couleur, pan/tilt, zoom, strobe/obturateur, éventuellement gobo) et son mode de canaux DMX — l'adresse DMX est stockée mais n'est utilisée qu'en phase 3.
- **Groupe d'appareils** : ensemble nommé d'appareils (« les 4 lyres du fond »).
- **Morceau** : fichier audio, grille des temps, sections (nom, début, fin, en mesures), courbe d'énergie, mode majeur/mineur, type (reprise/compo), titre, artiste, ambiance, positions des coups de grosse caisse (et autres temps forts) relevées dans l'enregistrement.
- **Carte de tempo et de métrique** :
  - *métrique* par mesure ou par section (4/4, 3/4, 6/8, 7/8, mesure isolée en 2/4…) — la détection automatique de la métrique est peu fiable : l'outil propose 4/4 par défaut et l'utilisateur la corrige par section ;
  - *tempo* : la grille suit les petites variations de l'enregistrement (joué sans clic) pour que la lumière colle à l'enregistrement (appel de Claude) ; les **vrais changements de tempo** sont des marqueurs explicites, exprimés **relativement au tempo principal** (ex. « ×0,5 » pour un demi-tempo, « ×1,25 ») ou en valeur fixe ;
  - *sections sans tempo* (intro libre, passage rubato) : marquées comme telles ; leurs effets ne sont pas calés sur les temps.
- **Programmation** : une **piste par appareil ou groupe**, chaque piste ayant des **lignes par paramètre**. Sur chaque ligne : des **clips d'effets** et/ou des **keyframes**. Tous les temps sont exprimés **en mesures/temps/subdivisions**, jamais en secondes.

**Fichier projet** : un seul fichier (ex. `mon-morceau.show`), archive contenant le projet (JSON) et l'audio. Pas de fusion automatique si deux personnes modifient le même projet en parallèle : le dernier fichier partagé fait foi (accepté).

## 8. Édition — la timeline

Modèle inspiré des logiciels de musique, validé par l'utilisateur :

- En haut : forme d'onde du morceau, **sections** (intro, couplet, refrain…), grille des temps ; aimantation sur les temps/mesures.
- Une ligne dédiée aux **marqueurs de tempo et de métrique**, éditables (changement de tempo relatif, changement de mesure, section sans tempo).
- **Pistes** par appareil ou par groupe, **dépliables** pour afficher les lignes de paramètres (comme des pistes d'automation dans Ableton/Reaper). On ne déplie que ce dont on a besoin.
- **Groupes** : on programme un groupe d'un coup ; un appareil du groupe peut être surchargé individuellement (la programmation au niveau de l'appareil l'emporte sur celle du groupe, paramètre par paramètre).
- **Clips d'effets** posés sur une ligne comme un sample : durée libre, calés sur le tempo, avec leurs réglages. Exemples : « cercle, 1 tour par mesure », « strobe sur les kicks », « chenillard gauche→droite », « pulsation sur les temps », « montée progressive », « fondu de couleur ».
- **Keyframes** pour la précision, avec courbes de transition.
- Lecture / pause / boucle sur une zone, annuler/rétablir.
- La programmation automatique produit **ces mêmes clips** (pas des keyframes en masse), donc entièrement lisible et retouchable.

Esquisse :

```
         | Intro      | Couplet 1        | Refrain          |
 ▂▃▅▇▅▃▂▃▅▇█▇▅▃▂▃▅▇█▇▅▃▂▃▅▇██▇▅▃▂ (forme d'onde + grille)
─────────┼────────────┼──────────────────┼──────────────────┼──
▼ Lyres fond (×4)
   Intensité  ╱‾‾‾‾‾‾‾‾‾‾╲___╱‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾
   Couleur    [ bleu profond         ][ ambre → rouge     ]
   Mouvement               [ ◯ cercle 1/mesure ][ ✕ croisés ]
▶ Wash face (×2)
▶ Strobes (×2)                         [ ⚡ sur kicks        ]
```

### Organisation de l'écran — des onglets (validé sur maquettes)

Le même projet est vu sous plusieurs angles, via des onglets en haut de l'écran (principe DaVinci Resolve / vues d'Ableton). Les maquettes de référence sont dans `.superpowers/brainstorm/402-1797619616/content/interface-principale-v2.html`.

```
 LightJam   [🎭 Scène] [🎛 Studio] [🎚 Programmation] [🔴 Live] [🎬 Rendu]      ▶ 015.2.1  124 BPM
```

- **🎭 Scène** : 3D plein écran, outils flottants par-dessus, **fil d'étapes** pour la mise en place (lieu → groupe → appareils → morceau → programmation → rendu → live), timeline en tiroir repliable/agrandissable. Sert aussi à regarder le show.
- **🎛 Studio** : vue équilibrée façon logiciel de musique — bibliothèque (lieux, groupe, appareils + kits, effets) à gauche, 3D au centre avec points de vue caméra, inspecteur de la sélection à droite, timeline en bas sur toute la largeur.
- **🎚 Programmation** : timeline dominante, **plan vu de dessus** cliquable pour sélectionner les appareils, petit aperçu 3D (plein écran à un clic).
- **🔴 Live** (phase 3) : écran de concert (§9).
- **🎬 Rendu** (phase 2) : réglages de l'export vidéo (§10).

Règles (propositions de Claude, validées) :
- La **sélection**, la **position de lecture** et l'**état de lecture** sont partagés entre les onglets.
- Un **nouveau projet** s'ouvre sur l'onglet Scène ; un **projet existant** rouvre le dernier onglet utilisé.
- En phase 1, les onglets Live et Rendu peuvent être absents ou désactivés.

## 9. Mode live (phase 3) — décidé dès maintenant car il structure le modèle

- **Le tempo vient du Quad Cortex** :
  - *option principale* : le QC envoie son tempo (MIDI Clock, via USB ou câble MIDI) ; le tempo est tapé au pied sur le QC ;
  - *repli* : l'outil est le métronome maître, envoie son tempo aux deux QC (qui savent le suivre, delays synchronisés), et le tap se fait via une pédale reliée à l'ordinateur.
- **Déclenchements depuis les footswitchs du QC** (messages MIDI personnalisés), associables à des actions : départ du morceau, section suivante, boutons d'effets.
- **Déroulement** : une fois le morceau lancé au premier temps, l'outil compte les mesures au tempo reçu, en respectant la métrique du morceau, et enchaîne les sections automatiquement (la structure est fixe). « Section suivante » sert de filet de sécurité pour se recaler.
- **Changements de tempo en live** (appel de Claude) : les marqueurs relatifs sont appliqués automatiquement au tempo du QC à la bonne mesure (ex. passage en demi-tempo) ; un nouveau tap ou « section suivante » permet de se recaler. Une **section sans tempo** attend un déclenchement manuel (« section suivante ») pour passer à la suite.
- **Effets liés à l'audio** (ex. « strobe sur les kicks ») : en live, l'outil n'écoute pas le groupe ; il rejoue le motif de grosse caisse relevé dans l'enregistrement, placé dans la mesure, au tempo du QC (appel de Claude). Une écoute en direct (entrée audio depuis la table) pourra venir plus tard.
- **Setlist** (décision de l'utilisateur) : on empile des fichiers morceaux dans une setlist (elle-même enregistrable). L'outil fait une **vérification de compatibilité des appareils** entre les morceaux (mêmes appareils, mêmes types, mêmes adresses DMX) et signale les différences avant le concert ; l'utilisateur décide quoi corriger (appel de Claude sur le détail des règles).
- **Transitions entre morceaux** (décision de l'utilisateur) : plusieurs choix par enchaînement, ex. noir complet, fondu vers une lumière d'attente tamisée, fondu vers la couleur d'ouverture du morceau suivant, lumière public. Le morceau suivant se lance depuis le QC.
- **Déplacements des musiciens entre morceaux** (demande utilisateur) : si un musicien n'est pas au même endroit d'un morceau à l'autre (ex. la chanteuse passe au piano), la transition le montre marchant de sa position A à sa position B. Les musiciens sont reconnus d'un morceau à l'autre par leur identifiant, conservé quand on crée un morceau à partir de la scène d'un autre. Une position différente n'est pas une incompatibilité dans la vérification de la setlist.
- **Boutons d'effets** toujours disponibles : blackout, plein feu, strobe, + boutons personnalisés créés par l'utilisateur.
- **Sortie DMX** vers les vrais appareils (USB type Enttec et réseau Art-Net), selon l'adresse et le profil de chaque appareil.

Esquisse de l'écran live :

```
  LIVE — "Nom du morceau"          ♩ 121 BPM (QC)  [TAP]
  ┌──────────┬──────────┬═══════════┬──────────┬──────────┐
  │ Intro ✓  │ Couplet ✓│ ▶ REFRAIN │ Couplet 2│ Refrain 2│
  └──────────┴──────────┴═══════════┴──────────┴──────────┘
        mesure 5/8 de la section  ▓▓▓▓▓░░░
   [   SECTION SUIVANTE ⏭  ]        [BLACKOUT] [PLEIN FEU] [STROBE]
```

## 10. Export vidéo (phase 2)

Rendu 3D de la programmation, avec le son du morceau, dans un fichier vidéo standard. Le rendu se fait image par image (qualité maximale, sans saccade, plus lent que le temps réel). Choix de la caméra parmi des points de vue prédéfinis (face public, côté, plongée…) ou caméra libre. Résolutions et cadences : appel du constructeur (viser au minimum 1080p).

## 10 bis. Personnages animés : musiciens et foule (demande utilisateur, phase 1)

S'applique partout où la 3D est affichée (éditeur et export vidéo).

- **Musiciens qui sautillent en rythme** sur le tempo du morceau (calés sur les temps de la grille). Appels de Claude : l'amplitude suit la classe d'énergie de la section (basse : léger balancement ; moyenne : hochements et petits sauts ; haute : sauts francs) ; le batteur reste assis et bouge le buste et la tête ; dans une section sans tempo, simple balancement lent non calé.
- **Une foule** devant la scène qui danse en rythme :
  - nombre selon le lieu (appel de Claude) : club ≈ 40, salle ≈ 150, plein air ≈ 400 personnes, réduit selon la qualité graphique (basse 25 %, moyenne 60 %, haute 100 %) ;
  - **énergie de danse selon l'ambiance** du morceau (décision utilisateur), modulée par l'énergie de la section en cours (appel de Claude) : ex. *Agressif* → sauts et bras en l'air au refrain, *Planant* → léger balancement ;
  - chaque personne a un léger décalage et une amplitude propres pour éviter l'effet « clone » ;
  - silhouettes simples, éclairées en contre-jour par la scène ;
  - la foule peut être désactivée (réglage du lieu).

## 11. Ce qui est laissé au constructeur

Marqué comme décisions du constructeur (ou propositions de Claude non encore discutées en détail) :

- Pile technique précise au sein de l'approche A (framework d'interface, bibliothèque d'analyse audio — attention aux licences, ex. Essentia.js est sous AGPL —, outil d'encodage vidéo).
- Liste exacte des types de lieux, d'appareils, d'effets, et contenu exact des kits Débutant / Intermédiaire / Pro (proposition : Débutant ≈ 4 PAR LED + 2 wash ; Intermédiaire ≈ + 4 lyres wash, 2 strobes, barres LED ; Pro ≈ + lyres spot/beam, blinders, machine à brume).
- Les règles de la programmation automatique (correspondance ambiance → palette de couleurs, énergie de section → intensité et densité d'effets, rôle d'appareil → type de clips). Principe directeur : wash = ambiance colorée qui suit l'énergie ; lyres = statiques en couplet, en mouvement en refrain ; strobes et blinders = réservés aux moments forts ; PAR/barres = chenillards calés sur le tempo.
- Liste des ambiances proposées (ex. énergique, sombre, mélancolique, joyeux, planant, agressif, romantique).
- La qualité de la détection automatique des sections sera imparfaite : l'utilisateur doit pouvoir renommer, déplacer, ajouter et supprimer des sections.
- Rendu 3D : faisceaux volumétriques simulés, brume, reflets au sol ; points de vue de caméra prédéfinis + caméra libre.
