# LightJam — Étape 1 : analyse et programmation plus fines

> Document de conception, rédigé le 2026-12-19 après les premiers tests de l'utilisateur sur de vrais morceaux.
> Il complète la spec de la phase 1 (`2026-12-18-simulateur-lumiere-design.md`), qui reste la référence pour tout ce que ce document ne change pas.

## 1. Intention

L'utilisateur a importé deux vrais morceaux.

**Le BPM était juste, mais la structure était fausse.**
- *Choke* (I Prevail) est sorti en « intro, refrain 1, refrain 2, refrain 3, outro », alors qu'il contient des couplets, des pré-refrains, un pont et deux breakdowns.
- Comme les couplets n'étaient pas reconnus, les effets étaient trop répétitifs.

**Des demandes qui touchent chaque morceau importé :**
- importer d'autres formats que le WAV ;
- régler le tempo d'une section ;
- indiquer le genre musical ;
- choisir une couleur principale.

**Feuille de route décidée avec l'utilisateur :** étape 1 = analyse et programmation (ce document), étape 2 = scène vivante, étape 3 = export vidéo.

**Réussite :** sur les deux morceaux de référence, l'outil retrouve l'essentiel des coupures de l'utilisateur et donne aux parties des noms plausibles. La programmation par défaut varie d'une partie à l'autre et à l'intérieur d'une même partie. Les choix de l'utilisateur (genre, couleur principale) se voient clairement dans la lumière.

**Hors du périmètre :**
- chercher la structure ou le genre d'un morceau en ligne (l'outil reste 100 % hors ligne) ;
- garantir une détection parfaite : l'édition manuelle des sections reste le filet de sécurité ;
- tout ce qui relève des étapes 2 et 3 (animations, personnalisation, artifices, export vidéo).

**Anti-objectif :** une détection qui découpe en tranches minuscules ou change d'avis au moindre fill de batterie. Mieux vaut une coupure manquée qu'une structure illisible.

## 2. Formats audio (décision de l'utilisateur : « n'importe quel type de fichier audio »)

**Formats acceptés :** tout ce que le moteur de lecture de l'application (Chromium) sait décoder : WAV, MP3, FLAC, M4A/AAC, OGG/Vorbis, Opus. Cela couvre l'import par le menu, le glisser-déposer et l'étape « Morceau » du fil d'étapes. Le filtre de la boîte de dialogue liste ces extensions.

**Décodage :**
- Un seul chemin, `decodeAudioData` dans le renderer, sur le fil principal : il n'existe pas dans les workers.
- Le résultat est mixé en mono puis transmis au worker d'analyse sous forme de `Float32Array` transférable.
- La forme d'onde (`peaks`) et « Corriger le tempo » réutilisent ce même décodage, gardé en cache par fichier.
- Le décodeur WAV maison reste pour les tests en Node.

**Stockage :**
- Le `.show` stocke les octets d'origine sous `audio/<nom d'origine>`, sans réencodage. Un `.show` avec un MP3 est donc environ 10 fois plus léger.
- Rien ne change dans le format, à part l'extension du fichier audio.

**Fichier illisible :** message « Format audio non pris en charge ou fichier abîmé ». Le projet reste intact.

## 3. Tempo

### 3.1 Tempo d'une section (décision de l'utilisateur)

**Le champ dans l'inspecteur :**
- Quand une section est sélectionnée, l'inspecteur affiche une ligne « Tempo : [ nnn ] BPM ».
- Par défaut, elle montre le tempo local au début de la section, mesuré sur la grille.

**Ce que fait une modification :**
- Elle recale la grille des temps sur la durée de la section : les temps sont re-suivis dans l'enregistrement à ce tempo, comme « Corriger le tempo » mais limité à la section.
- Les mesures, les clips et les effets se recalent en conséquence.
- Elle pose un marqueur de tempo au début de la section, avec un rapport = nouveau tempo / tempo de base du morceau. C'est le modèle relatif prévu pour le live (spec, §9).
- Un bouton « Même tempo que le morceau » enlève le marqueur et recale la section.

**Raccourcis :** ×2 et ÷2 à côté du champ, pour les passages en demi-tempo.

**Annulation :** une modification = une seule entrée d'annulation.

**Visibilité :** la ligne de tempo de la timeline montre une étiquette par marqueur, par exemple « 65 BPM ». Un bouton visible « + Changement de tempo » remplace le clic droit actuel, trop caché.

### 3.2 Détection automatique des changements de tempo

**Mesure du tempo local :**
- L'analyse mesure le tempo sur des fenêtres glissantes d'environ 8 mesures.
- Un écart durable, d'au moins 4 mesures et de plus de 8 %, avec le tempo global crée un segment de tempo.
- Chaque segment de tempo est suivi à son propre tempo, et un marqueur est posé à son début.

**Demi-tempo :**
- Les breakdowns de métal passent souvent en demi-tempo ressenti : la grosse caisse et la caisse claire deux fois moins denses. C'est le cas de *Choke* à 2:20, et de *To the Hellfire* à 1:30 et à 5:13.
- Un segment dont la densité de frappes tombe à environ la moitié, sur au moins 4 mesures, reçoit un marqueur ×½.
- Seuil de confiance : appel du constructeur. Il est réglé sur les morceaux de référence, avec l'idée qu'un faux demi-tempo est pire qu'un oubli.

**Correction :** l'utilisateur corrige au besoin avec le champ « Tempo » de la section (§3.1).

### 3.3 Les sections couvrent tout le morceau

La première section commence toujours à 0:00 et la dernière finit à la fin de l'audio. Sur *To the Hellfire*, la version actuelle laisse un trou de 0:00 à 0:07 ; c'est un défaut à corriger.

## 4. Détection de la structure

### 4.1 Approches envisagées

**A. Régler la méthode actuelle** (coupures aux changements de son, noms d'après le volume)
- Peu coûteux.
- Ne peut pas distinguer un couplet d'un refrain de même volume, ni reconnaître les répétitions.
- Écarté.

**B. Matrice d'auto-similarité et regroupement des répétitions** — choisie.
- Chaque mesure est comparée à toutes les autres. On coupe là où la musique change, puis on regroupe les parties qui reviennent.
- Un prototype rapide a déjà été testé sur les deux morceaux de référence (§4.4).

**C. Modèle d'apprentissage automatique pré-entraîné**
- Meilleur potentiel.
- Mais il faut embarquer des poids lourds, vérifier leur licence, et le contrôle est faible.
- Écarté pour l'instant. On pourra y revenir si B plafonne.

### 4.2 Méthode retenue (B)

**1. Caractéristiques par mesure**, calées sur la grille :
- **timbre :** environ 20 bandes de fréquence logarithmiques ;
- **notes :** chroma normalisé ;
- **énergie :** sonie ;
- **rythme :** densité de frappes, densité des basses (kick) et motif de grosse caisse dans la mesure. Ce critère sert à séparer couplet, breakdown et blast, car en métal le timbre est saturé partout.

Chaque groupe de caractéristiques est normalisé, puis pondéré. Les poids sont un appel du constructeur, réglés sur les références.

**2. Matrice d'auto-similarité :** similarité cosinus entre mesures, avec un contexte de 2 mesures.

**3. Courbe de nouveauté :**
- **Calcul :** un noyau en damier à deux échelles, 4 et 8 mesures, pour attraper les parties courtes comme les pré-refrains de 4 mesures.
- **Coupures :** les pics au-dessus d'un seuil adaptatif (médiane locale + marge), avec un minimum de 4 mesures entre deux coupures.
- **Exception :** un passage très calme ou silencieux d'au moins 2 mesures est toujours isolé, comme un « pont silencieux » ou un « noir complet ».

**4. Regroupement :**
- On compare les segments deux à deux, avec une similarité alignée sur la diagonale qui tolère des longueurs différentes.
- On regroupe ensuite les segments par agglomération avec un seuil.

**5. Nommage selon le rôle dans la forme :**
- Bords calmes : **Intro** et **Outro**.
- Groupe le plus fort qui revient au moins 2 fois : **Refrain**.
- Partie courte qui précède systématiquement un refrain : **Pré-refrain**.
- Autres groupes qui reviennent : **Couplet**.
- Partie très calme : **Pont** si elle dure, **Silence** si c'est un noir.
- Partie lourde à densité de frappes réduite, souvent en demi-tempo : **Breakdown**.
- Partie unique et énergique : **Pont**.

Les parties sont numérotées quand elles reviennent. Le solo n'est pas détecté de façon fiable ; il sort comme un Pont que l'utilisateur renomme.

### 4.3 Type de section dans le modèle

Une section reçoit un **type**, en plus de son nom libre : `intro | couplet | pre-refrain | refrain | pont | breakdown | solo | silence | outro | autre`.
- La programmation automatique s'appuie sur ce type, pas sur le nom.
- L'inspecteur d'une section affiche une liste « Type de partie ». Changer le type ne renomme pas la section si l'utilisateur a modifié son nom.

### 4.4 Références et mesure de la réussite

**Les références :**
- Les structures annotées à l'oreille par l'utilisateur sur ses deux morceaux de test sont gardées en local : `.superpowers/morceaux-test/reference.json`.
- Ni ce fichier ni les morceaux ne sont versionnés (droits d'auteur). Ils ne servent qu'à la calibration.

**L'outil de calibration :**
- Un script local compare la détection aux références.
- Une coupure est réussie si elle tombe à ±1 mesure d'une coupure de référence.
- Le script compte aussi les fausses coupures et les types corrects.

**Point de départ mesuré** (coupures de référence retrouvées) :

| Morceau | Méthode actuelle | Prototype B |
|---|---|---|
| *Choke* (13 coupures) | 3 / 13 | 5 / 13 |
| *To the Hellfire* (18 coupures) | 3 / 18 | 10 / 18 |

**Objectifs à atteindre :**
- *Choke* : au moins 10/13 coupures, au plus 2 fausses, et les refrains et couplets nommés correctement.
- *To the Hellfire* : au moins 12/18. L'utilisateur juge lui-même cette structure difficile.

**Tests versionnés :** ils utilisent des morceaux synthétiques construits pour l'occasion, avec une forme connue (intro, couplet, pré-refrain, refrain répétés, breakdown en demi-tempo, silence) et des timbres et motifs distincts. Ils vérifient les coupures et les types.

## 5. Genre musical (décision de l'utilisateur)

### 5.1 Où le genre se règle

- **Liste :** Métal / Metalcore, Rock / Punk, Pop, Électro, Hip-hop / R&B, Jazz / Blues / Soul, Folk / Acoustique, Autre.
- **À l'import :** les questions demandent le genre à côté de l'ambiance.
- **Ensuite :** il reste modifiable dans l'inspecteur du morceau.
- **Valeur par défaut :** le dernier genre choisi par l'utilisateur, mémorisé dans l'application. Sinon « Autre ». L'analyse ne propose pas de genre.

### 5.2 Ce que change chaque genre

L'ambiance donne l'émotion, le genre donne le style.

| Genre | Couleurs | Style des effets |
|---|---|---|
| Métal / Metalcore | rouges, blancs froids, ambres | strobes sur les kicks et blinders aux moments forts, mouvements secs, noirs complets avant les breakdowns |
| Rock / Punk | contrastes francs, chauds | chenillards rapides, contre-jours marqués |
| Pop | saturées et variées, roses, cyans | mouvements fluides, fondus, peu de strobes |
| Électro | cyan, magenta, UV | balayages rapides de lyres beam, tout calé sur le tempo |
| Hip-hop / R&B | violets, ambres, rouges profonds | sobre en couplet, gros accents sur les drops |
| Jazz / Blues / Soul | ambres, chauds tamisés | fondus lents, presque pas de mouvement |
| Folk / Acoustique | blancs chauds, ambres | très sobre, douche de lumière sur les musiciens |
| Autre | — | aucun style imposé, seule l'ambiance compte |

Le détail des tables (vitesses, densités, choix d'effets par rôle d'appareil) est un appel du constructeur, dans l'esprit de ce tableau.

## 6. Couleur principale (décision de l'utilisateur)

**Le réglage :**
- Chaque morceau a une **couleur principale**, choisie avec un sélecteur de couleur dans l'inspecteur du morceau et dans les questions d'import.
- Par défaut, elle est proposée d'après le couple genre × ambiance, avec une table du constructeur.

**Proposée ou personnalisée :**
- Tant que l'utilisateur ne l'a pas changée, elle suit le genre et l'ambiance.
- Dès qu'il la change, elle reste la sienne, avec un indicateur « personnalisée ».
- Un bouton « Revenir à la couleur proposée » la remet en suivi automatique.

**La palette qui en découle :**
- les washes jouent la couleur principale et ses variantes proches (teinte à ±15°, saturation et luminosité) ;
- les accents sont en blanc ou dans la couleur complémentaire, selon le genre ;
- les strobes et blinders restent blancs.

Exemple de l'utilisateur : du Metalcore en violet, comme Spiritbox en tournée.

**Application :** comme l'ambiance aujourd'hui, la couleur principale s'applique quand on (re)génère l'éclairage, avec le bouton existant « Régénérer l'éclairage » et sa confirmation. Les retouches manuelles ne sont jamais écrasées sans demander.

## 7. Programmation plus variée

**Par type de partie (§4.3), dans l'esprit suivant :**
- **Intro :** sobre, montée progressive.
- **Couplet :** sobre, centré sur les musiciens, mouvements lents.
- **Pré-refrain :** montée d'intensité continue, qui accélère vers le refrain.
- **Refrain :** plein, couleur principale franche, mouvements et chenillards.
- **Pont :** changement de couleur ou de point de vue.
- **Breakdown :** contrastes violents : noir sur le temps qui précède, strobes ou blinders sur les kicks, mouvements secs au demi-tempo.
- **Silence :** noir complet, ou une seule douche sur le chanteur.
- **Solo :** projecteur sur le guitariste.
- **Outro :** descente.

**Variations à l'intérieur d'une partie :**
- Le motif change toutes les 4 ou 8 mesures (phrases). Par exemple, chaque rôle alterne 2 à 3 motifs : balayage → cercle pour les lyres, chenillard → pulsation pour les PAR.
- La dernière mesure avant une nouvelle partie reçoit un accent : montée, flash ou coupure.

**Reproductibilité :** les variations sont tirées avec une graine propre au projet. Régénérer donne le même résultat, et un bouton « Autre variante » change la graine.

**Genre et couleur principale :** ils modulent l'ensemble (§5, §6).

## 8. Modèle de données et compatibilité

Le schéma passe en **version 2**, avec une migration depuis la version 1 :

| Champ | Valeur après migration |
|---|---|
| `Song.genre` | `'autre'` |
| `Song.mainColor` | couleur proposée pour (genre, ambiance) |
| `Song.mainColorCustom` | `false` |
| `Song.programSeed` | valeur dérivée de l'identifiant du projet |
| `Section.kind` | déduit du nom existant (Intro, Couplet, Refrain, Outro…), sinon `'autre'` |

**Règles de compatibilité :**
- Les fichiers v1 s'ouvrent sans perte.
- Un fichier v2 ouvert par une ancienne version reçoit le message existant « fichier créé par une version plus récente ».
- Les sections sans tempo (`free`) restent inchangées.

## 9. Précisions (appels de Claude, après relecture par un constructeur)

**Grille et changements de tempo.**
- La grille suit toujours les vrais temps de l'enregistrement.
- Quand on modifie le tempo d'une section (§3.1), ses temps sont re-suivis dans l'audio, et leur nombre peut changer.
- Tout ce qui est placé en temps reste attaché à son instant en secondes, puis est reconverti sur la nouvelle grille : sections, clips, images-clés, kicks, marqueurs et métriques. Une retouche manuelle ne « glisse » donc jamais par rapport à la musique.
- L'ensemble forme une seule entrée d'annulation.

**Demi-tempo (×½).**
- Il ne divise pas la grille : la pulsation de l'enregistrement ne change pas.
- C'est un tempo **ressenti** : dans la section, les effets rythmiques (chenillards, pulsations, strobes calés, phrases de 4 ou 8 mesures du §7) comptent un temps ressenti pour deux temps de grille.
- De même, ×2 double le tempo ressenti.
- Une valeur de tempo qui n'est ni ×½ ni ×2 re-suit les temps, comme décrit ci-dessus.

**Tempo de base.**
- Le morceau mémorise un **tempo de base** (`Song.baseBpm`) : celui de l'analyse, ou celui choisi avec « Corriger le tempo… ».
- Les rapports des marqueurs se calculent par rapport à lui.
- « Même tempo que le morceau » re-suit la section au tempo de base et enlève le marqueur.
- « Corriger le tempo… » reste le moyen de changer le tempo de base. Il relance l'analyse complète après confirmation, comme aujourd'hui, et ses marqueurs sont re-détectés.

**Quand l'analyse tourne.**
- La nouvelle analyse tourne à l'import et lors de « Corriger le tempo… », qui prévient déjà qu'il remplace la programmation.
- Il n'y a pas de « ré-analyse » séparée qui écraserait des sections retouchées à la main.

**Durée.**
- Objectif : moins de 10 s pour un morceau de 6 min sur un portable courant.
- L'indicateur « Analyse en cours… » existant suffit. L'analyse continue de tourner pendant que l'utilisateur répond aux questions.

**Calibration.**
- Les références existent : `.superpowers/morceaux-test/reference.json` (local, non versionné). Le contrôleur lance la mesure sur la machine de l'utilisateur.
- Les minutages de l'utilisateur sont approximatifs. Une coupure compte donc comme retrouvée à ±1 mesure ou ±2 s, la plus grande des deux.
- Si les objectifs du §4.4 ne sont pas atteints après un effort de réglage raisonnable, on livre la meilleure version mesurée et on présente les scores à l'utilisateur. On ne bascule pas vers l'approche C sans lui.

**Prototype.** Il est conservé en local dans `.superpowers/demo/proto.demo.ts`. C'est un point de départ à porter proprement dans `core/analysis`, pas du code à garder tel quel.

**Type `autre`.** Une section de type `autre` garde la programmation actuelle, fondée sur l'énergie. La liste « Type de partie » propose les dix types.

**Effets.**
- Pas de nouveaux types d'effets obligatoires : les styles de genre jouent sur les paramètres des effets existants.
- « Douche » et « projecteur sur le guitariste » sont des positions fixes calculées pour viser un membre du groupe, d'après sa position sur scène.

**Dernier genre choisi.** Il est mémorisé dans le stockage local de l'application (préférence de l'utilisateur, pas du projet).

**Audio indécodable.** Tous les membres du groupe utilisent la même application, donc le même décodeur. Si un fichier ne se décode pas quand même, le message existant « Lecture impossible : audio illisible » s'affiche et le projet reste intact. Pas de réencodage.

## 10. Ce qui est laissé au constructeur

- Les poids et seuils de la détection : caractéristiques, échelles de noyau, seuil de regroupement, confiance du demi-tempo. Ils sont réglés sur les références sans les sur-apprendre, et vérifiés sur les tests synthétiques.
- Les tables genre × ambiance → couleur proposée, palettes, vitesses et densités.
- Les motifs alternés par rôle d'appareil et par type de partie.
- La présentation exacte des nouveaux champs dans l'inspecteur et dans les questions d'import, dans le style existant.

## 11. Ajouts demandés par l'utilisateur après ses essais (2026-12-20)

Décision de l'utilisateur : « Oui, on ajoute » (points 1, 3 et 4 ci-dessous dans l'étape 1 ; point 2 noté pour l'étape 2).

### 11.1 Timeline réductible dans Programmation
- L'onglet Programmation reçoit la même poignée « Redimensionner la timeline » que Scène et Studio (glisser, ou ↑ / ↓ au clavier). La part de hauteur est mémorisée dans l'état d'interface comme pour Studio.

### 11.2 Marqueurs de tempo modifiables
Aujourd'hui, un marqueur posé ne se supprime que par un clic droit peu visible, et ne se déplace ni ne se modifie.
- **Sélection :** un clic sélectionne le marqueur (surbrillance).
- **Déplacer :** glisser le marqueur ; la position suit le magnétisme de la timeline et reste ≥ 0. Une seule entrée d'annulation par glissé.
- **Modifier :** double-clic ouvre le dialogue du marqueur pré-rempli.
  - Marqueur `'feel'` : choix ×½ / ×1 / ×2.
  - Marqueur `'tempo'` : un BPM (30 à 300) ; la plage du marqueur au marqueur `'tempo'` suivant (ou à la fin) est re-suivie comme pour le tempo d'une section (§3.1).
- **Supprimer :** touche Suppr sur le marqueur sélectionné, ou « Supprimer le marqueur » au clic droit.
  - Supprimer un marqueur `'feel'` l'enlève.
  - Supprimer un marqueur `'tempo'` re-suit sa plage au tempo qui le précède, pour que la musique et la grille restent calées.
- Une infobulle explicite remplace « Marqueur de tempo » : « Glisser pour déplacer · double-clic pour modifier · Suppr pour effacer ».

### 11.3 Ajouter une section par type, avec un éclairage proposé
- Un bouton « + Section » sur la ligne des sections ouvre un dialogue : **type de partie** (les dix types), **BPM** (pré-rempli avec le tempo de base du morceau, 30 à 300), **longueur en mesures** (par défaut 8 ; 4 pour pré-refrain et silence).
- Après validation, on **place** la section : un fantôme suit le pointeur sur la ligne des sections, aligné sur les mesures ; un clic pose son début ; Échap annule.
- La section posée recouvre ce qu'elle chevauche : les sections voisines sont raccourcies, celles entièrement couvertes disparaissent. La couverture reste complète, de 0 à la fin, sans trou.
- Si le BPM saisi diffère du tempo mesuré à cet endroit, il est appliqué comme le tempo d'une section (§3.1 : ressenti pour ×½ / ×2, sinon re-suivi).
- L'éclairage de **cette section seulement** est généré avec les règles du §7 (type, genre, mood, couleur principale, appareils du rig) : les clips et images-clés situés dans sa plage sont remplacés ; tout ce qui est hors de sa plage reste intact (un clip qui déborde est coupé à la frontière).
- L'ensemble (sections, tempo, éclairage) est **une seule** entrée d'annulation.
- Dans l'inspecteur de section, un bouton « Régénérer cette section » fait la même génération locale. Après un changement de « Type de partie », une indication propose ce bouton (sans régénérer d'office, pour ne pas écraser un travail manuel).
- **Reproductibilité :** l'éclairage d'une section dépend de `programSeed` et de la section, pas des sections précédentes. Régénérer une section donne le même résultat que la génération complète pour cette section.

### 11.4 Chanteuse qui passe au piano (noté pour l'étape 2)
Chaque morceau garde sa scène : on peut déjà changer l'instrument d'un membre pour un morceau. Un membre n'a cependant qu'un instrument ; « chant + piano » sera traité à l'étape 2 (plusieurs instruments par membre, le chant restant repérable pour la douche et les animations). Voir `docs/idees-plus-tard.md`.
