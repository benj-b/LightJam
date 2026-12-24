/**
 * What the « Aide » panel says. A feature added to the app gets its topic here.
 *
 * In every text, `**…**` quotes something written in the app (a button, a tab, a field: a test
 * checks that each one exists) and `[[…]]` is a key or a mouse gesture, written for a PC.
 */
export interface HelpTopic {
  id: string
  /** What the user wants to do, in their words. */
  title: string
  /** Other words to find it with. */
  words?: string
  intro?: string
  /** To do in this order. */
  steps?: string[]
  /** Things to know, in any order. */
  points?: string[]
  /** Other topics, by id. */
  see?: string[]
}

export interface HelpSection {
  title: string
  topics: HelpTopic[]
}

export const HELP: HelpSection[] = [
  {
    title: 'Pour commencer',
    topics: [
      {
        id: 'premier-show',
        title: 'Faire mon premier show, du début à la fin',
        words: 'débuter tutoriel marche à suivre',
        steps: [
          'Onglet **Scène**, icône **Lieu** à gauche : choisis le type de lieu et la taille de la scène.',
          'Icône **Groupe** : ajoute chaque musicien avec son instrument.',
          'Icône **Appareils** : clique sur **Installer ce kit** sous le kit qui te va.',
          'Menu **Fichier** > **Importer un morceau…** : choisis ton fichier audio et réponds aux questions.',
          "Clique sur **Générer l'éclairage**. LightJam trouve le tempo et les parties, puis programme toutes les lumières.",
          'Appuie sur [[Espace]] pour regarder le résultat.',
          'Retouche ce que tu veux dans les onglets **Studio** et **Programmation**.',
          "Enregistre avec [[Ctrl+S]], puis fais ta vidéo dans l'onglet **Rendu**."
        ],
        see: ['importer', 'kit', 'membre', 'exporter-video']
      },
      {
        id: 'onglets',
        title: 'À quoi sert chaque onglet ?',
        words: 'écran espace de travail',
        points: [
          "**Scène** : la 3D en grand. C'est là qu'on place les musiciens et les projecteurs à la souris.",
          '**Studio** : tout sur un écran. À gauche la bibliothèque, à droite les réglages de ce que tu as sélectionné, en bas la timeline.',
          '**Programmation** : le plan vu de dessus, les réglages à droite et une grande timeline, pour travailler les lumières en détail.',
          '**Rendu** : exporter la vidéo du morceau.',
          '**Setlist** : enchaîner plusieurs morceaux, comme en concert.',
          '**Live** : faire suivre les lumières au tempo du Quad Cortex.'
        ]
      },
      {
        id: 'reglages',
        title: "Où sont les réglages d'un élément ?",
        words: 'inspecteur panneau de droite propriétés modifier',
        steps: [
          "Va dans l'onglet **Studio** ou **Programmation**.",
          "Clique sur l'élément : un musicien ou un projecteur dans la 3D, un bloc ou une section dans la timeline.",
          "Ses réglages s'affichent dans le panneau de droite."
        ],
        points: [
          "Quand rien n'est sélectionné, ce panneau montre les réglages du morceau. Pour tout désélectionner, clique dans le vide de la 3D ou du plan.",
          "L'onglet **Scène** affiche aussi ces réglages, dès que quelque chose est sélectionné.",
          "Dans **Programmation**, tire vers le bas le bord du haut de la timeline pour voir plus de réglages d'un coup."
        ],
        see: ['reglages-morceau']
      },
      {
        id: 'annuler',
        title: 'Revenir en arrière après une erreur',
        words: 'annuler undo rétablir perdu',
        points: [
          '[[Ctrl+Z]] annule la dernière action, [[Ctrl+Y]] la rétablit. Les flèches ↶ et ↷ en haut à droite font pareil.',
          "Ça marche aussi après avoir régénéré l'éclairage : tu retrouves ta programmation.",
          'On ne peut plus revenir en arrière après avoir ouvert un autre fichier.'
        ]
      },
      {
        id: 'volume',
        title: 'Baisser ou couper le son',
        words: 'volume muet silencieux haut-parleur fort audio',
        points: [
          'En haut, à droite des boutons de lecture : glisse le curseur du volume, ou clique sur le haut-parleur pour couper le son, puis pour le remettre.',
          'Il revient à fond quand tu relances LightJam, et il ne change pas le son des vidéos exportées.'
        ],
        see: ['metronome', 'pb-son']
      }
    ]
  },
  {
    title: 'Fichiers et morceaux',
    topics: [
      {
        id: 'importer',
        title: 'Importer un morceau',
        words: 'audio mp3 wav flac musique ajouter chanson',
        steps: [
          'Menu **Fichier** > **Importer un morceau…**, ou glisse le fichier audio sur la fenêtre.',
          "Attends la fin de l'analyse.",
          'Réponds aux questions : **Reprise** ou **Compo**, **Titre**, une à trois ambiances, **Genre**, **Couleur principale**.',
          'Si plusieurs tempos sont proposés (par exemple 93 et 186 BPM), choisis celui que tu tapes du pied. LightJam coche déjà le plus probable.',
          'Vérifie le **Début** et la **Fin** : LightJam a déjà coupé les blancs.',
          "Clique sur **Générer l'éclairage**.",
          "S'il n'y a encore aucun projecteur, LightJam te propose un kit : **Utiliser ce kit** ou **Choisir un autre kit**."
        ],
        points: [
          'Formats acceptés : MP3, WAV, FLAC, M4A, AAC, OGG, Opus, WebM.',
          "Le genre et l'ambiance décident des couleurs, du style des lumières et de ce que fait la foule. Tout se change après."
        ],
        see: ['couper-blancs', 'melanger-ambiances', 'reglages-morceau', 'corriger-tempo']
      },
      {
        id: 'couper-blancs',
        title: 'Couper les blancs au début et à la fin',
        words: 'raccourcir crop rogner silence vide audio trop long début fin',
        steps: [
          "Importe le morceau. Dans la fenêtre des questions, tu vois sa forme d'onde : ce qui est grisé est coupé.",
          'Fais glisser les bords, ou règle-les au dixième de seconde avec **−** et **+**.',
          'Vérifie avec **Écouter le début** et **Écouter la fin**.',
          "Clique sur **Générer l'éclairage**. Si tu as changé la coupe, LightJam analyse d'abord le morceau raccourci."
        ],
        points: [
          'LightJam repère les blancs tout seul. **Garder tout le morceau** annule la coupe.',
          "Ton fichier audio n'est jamais modifié.",
          "La coupe se choisit à l'import seulement : pour la changer ensuite, il faut réimporter le morceau."
        ],
        see: ['importer']
      },
      {
        id: 'autre-morceau',
        title: 'Faire un autre morceau avec la même scène',
        words: 'nouveau réutiliser copier scène groupe projecteurs',
        steps: [
          'Ouvre un morceau dont la scène te convient.',
          'Menu **Fichier** > **Nouveau morceau avec la même scène…**',
          'Choisis le nouveau fichier audio.',
          "Enregistre avec [[Ctrl+S]] : c'est un nouveau fichier, l'ancien ne change pas."
        ],
        points: [
          'La scène, les musiciens et les projecteurs sont repris. La programmation des lumières repart de zéro.',
          "C'est la bonne méthode pour préparer une setlist : tous les morceaux ont alors les mêmes projecteurs."
        ],
        see: ['setlist-creer']
      },
      {
        id: 'enregistrer',
        title: 'Enregistrer, ouvrir, envoyer un projet',
        words: 'sauvegarder sauvegarde automatique récents double-clic récupérer plantage perdu copie fichier show partager',
        points: [
          '**Enregistrer** : [[Ctrl+S]]. **Enregistrer sous…** : [[Ctrl+Maj+S]], pour garder une autre version.',
          '**Ouvrir…** : [[Ctrl+O]], ou glisse le fichier .show sur la fenêtre.',
          "Tes derniers fichiers sont en bas du menu **Fichier**, sous **Fichiers récents**.",
          'Un double-clic sur un fichier .show, dans ses dossiers, ouvre LightJam avec ce morceau.',
          "LightJam garde aussi une copie de ton travail en cours. S'il s'arrête d'un coup, il te propose de la **Reprendre** au démarrage suivant. Ça ne remplace pas **Enregistrer** : la copie disparaît dès que tu enregistres, ou que tu choisis de ne pas enregistrer.",
          "**Nouveau** : [[Ctrl+N]], pour repartir d'un projet vide.",
          'Un point • à côté du nom du fichier veut dire que tu as des changements non enregistrés.',
          "Un morceau = un fichier .show. L'audio est dedans : tu peux l'envoyer tel quel à quelqu'un qui a LightJam."
        ]
      }
    ]
  },
  {
    title: 'La scène et la vue 3D',
    topics: [
      {
        id: 'lieu',
        title: 'Changer le lieu, la taille de la scène, le décor',
        words: 'club salle plein air largeur profondeur pont briques rideau',
        steps: [
          'Onglet **Scène**, icône **Lieu** à gauche (ou **Studio**, onglet **Lieu**).',
          "Choisis le **Type de lieu** : **Club**, **Salle** ou **Plein air**. Les dimensions s'adaptent.",
          'Ajuste si besoin **Largeur de scène (m)**, **Profondeur de scène (m)** et **Hauteur du pont (m)**.',
          'Choisis le **Décor** : **Fond noir**, **Mur de briques** ou **Rideau**.'
        ],
        see: ['brume', 'foule-afficher']
      },
      {
        id: 'brume',
        title: 'Voir plus ou moins les faisceaux',
        words: 'brume fumée rayons',
        steps: [
          'Onglet **Scène**, icône **Lieu** à gauche.',
          'Règle le curseur **Brume** : plus il est haut, plus les faisceaux se voient.'
        ]
      },
      {
        id: 'camera-3d',
        title: 'Bouger la caméra dans la 3D',
        words: 'vue angle zoom tourner orbite',
        points: [
          'Glisser dans le vide : tourner autour de la scène.',
          'Molette : zoomer.',
          'Clic droit et glisser : décaler la vue.',
          'Boutons **Face**, **Côté**, **Plongée** : revenir à une vue toute faite. **Libre** : la vue que tu as réglée à la souris.',
          "Cette caméra sert à regarder. Celle de la vidéo se règle dans l'onglet **Rendu**."
        ],
        see: ['camera-video']
      },
      {
        id: 'placer',
        title: 'Déplacer un musicien ou un projecteur',
        words: 'bouger position souris tourner orientation hauteur',
        steps: [
          "Va dans l'onglet **Scène** : c'est le seul où la 3D se modifie à la souris.",
          'Glisse le musicien ou le projecteur où tu veux. [[Échap]] pendant le geste annule.',
          "Pour tourner un musicien : clique dessus, puis glisse la poignée de l'anneau à ses pieds. Tu peux aussi tourner la molette pendant que tu le déplaces."
        ],
        points: [
          "L'anneau tourne par pas de 15°. Avec [[Maj]], il tourne librement.",
          "Un projecteur accroché en hauteur ne se déplace que de gauche à droite dans la 3D. Pour l'avancer ou le reculer, glisse-le sur le plan de l'onglet **Programmation**.",
          "Pour une position exacte ou une hauteur : sélectionne l'élément et change **Côté x (m)**, **Hauteur y (m)** et **Profondeur z (m)** dans le panneau de droite."
        ]
      }
    ]
  },
  {
    title: 'Le groupe et la foule',
    topics: [
      {
        id: 'membre',
        title: 'Ajouter ou retirer un musicien',
        words: 'membre chanteur guitariste batteur supprimer',
        steps: [
          'Onglet **Scène**, icône **Groupe** à gauche.',
          'Écris le **Nom du membre**, choisis son **Instrument**, puis clique sur **Ajouter**.',
          'Pour en retirer un : clique sur la croix à côté de son nom, dans la même liste.'
        ],
        see: ['placer', 'apparence']
      },
      {
        id: 'apparence',
        title: "Changer l'allure d'un musicien ou son instrument",
        words: 'apparence cheveux barbe habits vêtements guitare couleur modèle look',
        steps: [
          'Onglet **Studio** : clique sur le musicien dans la 3D.',
          'Dans le panneau de droite, partie **Apparence** : **Silhouette**, **Cheveux**, **Barbe**, **Peau**, **Haut**, **Bas**.',
          "Pour un guitariste ou un bassiste : choisis aussi le **Modèle** et la **Finition** de l'instrument.",
          "Ou clique sur **Tirer au hasard** jusqu'à ce que ça te plaise."
        ]
      },
      {
        id: 'second-instrument',
        title: "Un musicien qui chante, ou qui change d'instrument",
        words: 'piano clavier guitare deux instruments choriste choeurs',
        steps: [
          'Onglet **Studio** : clique sur le musicien dans la 3D.',
          "S'il chante en jouant : coche **Chante aussi**.",
          "S'il a deux instruments : choisis le **Second instrument**, et de quel **Côté** il est posé.",
          "Dans la timeline, clique sur la section où il change d'instrument.",
          "Dans le panneau de droite, partie **Musiciens**, choisis ce qu'il **Joue** dans cette section."
        ]
      },
      {
        id: 'foule-afficher',
        title: 'Afficher ou cacher la foule',
        words: 'public spectateurs',
        steps: [
          'Onglet **Scène**, icône **Lieu** à gauche.',
          'Coche ou décoche **Afficher la foule**.'
        ]
      },
      {
        id: 'foule',
        title: 'Choisir ce que fait la foule (pogo, headbang, wall of death…)',
        words: 'mosh pit circle pit slam danse public pogo',
        steps: [
          'Onglet **Studio** : clique sur la section dans la timeline.',
          'Dans le panneau de droite, change **Foule** : **Danse**, **Headbang**, **Mosh pit**, **Circle pit**, **Wall of death**, **Lumières** ou **Calme**.'
        ],
        points: [
          "Au départ, c'est automatique : LightJam choisit selon le genre, l'ambiance et le type de partie.",
          "Pour un wall of death, la foule s'ouvre avant la section : il faut quelques temps de musique avant."
        ],
        see: ['type-section']
      }
    ]
  },
  {
    title: 'Les projecteurs',
    topics: [
      {
        id: 'kit',
        title: 'Installer un ensemble de projecteurs tout prêt',
        words: 'kit débutant intermédiaire pro matériel',
        steps: [
          'Onglet **Scène**, icône **Appareils** à gauche.',
          'Choisis entre **Débutant**, **Intermédiaire** et **Pro**. Le contenu de chaque kit est écrit dessous.',
          'Clique sur **Installer ce kit**.',
          "S'il y a déjà un morceau : onglet **Studio**, clique dans le vide de la 3D, puis **Régénérer l'éclairage** pour programmer ce nouveau kit."
        ],
        points: ['Un kit remplace tous les projecteurs déjà posés.']
      },
      {
        id: 'ajouter-projecteur',
        title: 'Ajouter un projecteur',
        words: 'lumière light lyre par barre strobe blinder flammes confettis',
        steps: [
          'Onglet **Scène**, icône **Appareils** à gauche.',
          "Descends dans la liste et clique sur l'appareil : il se pose au milieu de la scène.",
          'Glisse-le à sa place dans la 3D.',
          "Il reste éteint tant qu'il n'est pas programmé. Deux possibilités : **Régénérer l'éclairage** (tout est refait), ou le programmer seul."
        ],
        points: [
          '**PAR LED**, **Wash LED** : lumière large et fixe. **Barre LED** : ligne de lumière posée au sol.',
          '**Lyre wash**, **Lyre spot**, **Lyre beam** : elles bougent. Faisceau large, moyen ou très fin.',
          '**Strobe** : flashs. **Blinder** : éblouit le public.',
          '**Flammes**, **Étincelles froides**, **CO₂**, **Canon à confettis** : les effets spéciaux.'
        ],
        see: ['programmer-seul', 'regenerer', 'pyro']
      },
      {
        id: 'regler-projecteur',
        title: 'Orienter, renommer ou supprimer un projecteur',
        words: 'incliner viser rotation accroche nom enlever',
        steps: [
          'Onglet **Studio** : clique sur le projecteur dans la 3D.',
          'Dans le panneau de droite, change son **Nom**, son **Accroche**, ou son orientation avec **Rotation (°)** et **Inclinaison (°)**.',
          "Pour l'enlever : **Supprimer l'appareil**, tout en bas."
        ],
        points: [
          "Le **Rôle** dit à l'éclairage automatique comment se servir de ce projecteur.",
          "L'**Adresse DMX** ne sert à rien pour l'instant : elle est là pour piloter un jour de vrais projecteurs."
        ]
      },
      {
        id: 'viser-musiciens',
        title: 'Tourner des projecteurs vers les musiciens',
        words: 'orienter éclairer chant chanteur fond noir face viser suivre',
        steps: [
          'Onglet **Scène** ou **Studio** : clique sur le projecteur, ou sélectionnes-en plusieurs.',
          "À droite, sous **Orientation**, coche **Vise les musiciens**."
        ],
        points: [
          "Le chant d'abord, puis les autres musiciens, de l'avant vers le fond de la scène.",
          'Les projecteurs fixes les suivent quand tu les déplaces. Les lyres se replacent quand tu cliques sur **Régénérer l\'éclairage**.',
          'Dans les kits, les projecteurs de face le font déjà.',
          "Si un ancien fichier éclaire surtout le fond : clique sur **Régénérer l'éclairage**. Les projecteurs que tu as tournés toi-même ne bougent pas."
        ],
        see: ['spots-musiciens', 'regler-projecteur']
      },
      {
        id: 'plusieurs-projecteurs',
        title: 'Régler, déplacer ou dupliquer plusieurs projecteurs à la fois',
        words: 'sélection multiple aligner espacer copier dupliquer miroir symétrie gauche droite côté supprimer ensemble lot',
        steps: [
          "Clique sur le premier, puis [[Maj+clic]] sur les autres : dans la 3D, ou sur le plan de l'onglet **Programmation**. [[Maj+clic]] une deuxième fois en retire un.",
          "Dans **Studio**, le panneau de droite les règle tous : ce que tu changes s'applique à toute la sélection. « Différents » veut dire qu'ils n'ont pas la même valeur.",
          "Pour les déplacer ensemble : glisse l'un d'eux, les autres suivent."
        ],
        points: [
          'Prendre tout un groupe : clique sur le nom de sa ligne à gauche de la timeline, puis **Sélectionner ses appareils**.',
          '**Aligner sur le premier choisi** les met tous à sa profondeur. **Espacer régulièrement** met le même écart entre voisins, sans bouger les deux du bout.',
          "« Dupliquer les appareils », en bas du panneau, pose des copies juste à côté, déjà sélectionnées. Pour un seul projecteur : **Dupliquer l'appareil**. Elles s'allument comme leurs originaux.",
          "**Dupliquer en miroir** fait pareil de l'autre côté de la scène : place et règle la moitié gauche, et la droite suit, tournée en symétrie. Un projecteur du milieu, ou qui a déjà son jumeau en face, n'est pas copié.",
          "« Supprimer les appareils » les enlève d'un coup. [[Ctrl+Z]] annule."
        ],
        see: ['grouper', 'placer']
      },
      {
        id: 'grouper',
        title: 'Faire un groupe de projecteurs',
        words: 'ensemble grouper plusieurs dégrouper',
        intro:
          "Un groupe se programme sur une seule ligne, et les effets comme le chenillard passent d'un projecteur à l'autre.",
        steps: [
          "Si ces projecteurs sont déjà dans un groupe, supprime-le d'abord : onglet **Programmation**, clique sur le nom de sa ligne à gauche de la timeline, puis **Supprimer le groupe**. Les projecteurs restent sur scène.",
          'Sur le plan, clique sur le premier projecteur, puis [[Maj+clic]] sur les autres.',
          'Clique sur **Grouper**.',
          'À droite, clique sur **Ajouter sa ligne éclairée** : le groupe reçoit sa ligne avec l\'éclairage automatique. Les autres lignes ne changent pas.'
        ],
        points: [
          "Pour tout programmer à la main, clique plutôt sur **Ajouter une ligne vide**.",
          "Les lignes que ces projecteurs avaient chacun de leur côté sont remplacées par celle du groupe, sauf s'ils sont en solo."
        ],
        see: ['regenerer-ligne']
      }
    ]
  },
  {
    title: "L'éclairage automatique",
    topics: [
      {
        id: 'reglages-morceau',
        title: "Changer les couleurs, le genre ou l'ambiance du morceau",
        words: 'couleur principale style titre artiste',
        steps: [
          'Onglet **Studio** : clique dans le vide de la 3D pour ne rien sélectionner.',
          'Dans le panneau de droite, change **Ambiance**, **Genre** ou **Couleur principale**.',
          "Clique sur **Régénérer l'éclairage** : c'est seulement là que les lumières changent."
        ],
        points: [
          'Pour reprendre la couleur choisie par LightJam : **Revenir à la couleur proposée**.',
          "Pour changer la couleur d'un seul passage, change plutôt celle du bloc."
        ],
        see: ['couleur-bloc', 'regenerer']
      },
      {
        id: 'melanger-ambiances',
        title: 'Mélanger plusieurs ambiances dans un morceau',
        words: 'ambiance mood émotion mixer sombre joyeux deux trois section',
        steps: [
          "À l'import, coche jusqu'à trois ambiances. La première donne la couleur principale.",
          'Pour changer plus tard : onglet **Studio**, clique dans le vide de la 3D, puis coche les ambiances à droite.',
          "Clique sur **Régénérer l'éclairage**."
        ],
        points: [
          "LightJam les répartit : la plus calme sur les couplets, la plus forte sur les refrains et les breakdowns, la troisième sur les pré-refrains, les ponts et les solos.",
          "Pour choisir toi-même : clique sur une section, change **Ambiance** à droite, puis **Régénérer cette section**.",
          "Les couleurs, les effets, la foule et les artifices suivent l'ambiance de chaque section."
        ],
        see: ['importer', 'reglages-morceau']
      },
      {
        id: 'spots-musiciens',
        title: 'Mettre les spots sur le chant, ou sur celui qui fait le solo',
        words: 'chanteur chanteuse soliste guitariste poursuite douche viser suivre éclairer musicien noir blanc couleur clignoter strobe pulsation',
        intro:
          "L'éclairage automatique met des spots sur le chant quand ça chante, et sur la guitare pendant un solo.",
        steps: [
          'Onglet **Studio** : clique sur la section dans la timeline.',
          'Si son type est **Solo**, réponds à droite à **Qui fait le solo ?**. Sinon, change **Spots sur**.',
          'Clique sur **Régénérer cette section**.'
        ],
        points: [
          "**Couleur des spots** : blanc, couleur du morceau, deux couleurs en alternance, ou **Une autre couleur** de ton choix.",
          "**Effet des spots** : fixe, pulsation sur les temps, clignotement, ou strobe sur les kicks.",
          "En automatique, ils changent d'une partie à l'autre : plus calmes sur les couplets, plus vifs sur les refrains, les solos et les breakdowns. Dans une ambiance douce, ils restent fixes.",
          "**Personne** : pas de spot sur un musicien dans cette section.",
          'Déplace un musicien sur la scène : ses spots le suivent, sans rien régénérer.',
          "Pour le faire à la main : pose l'effet **Spot sur un musicien** sur la rangée **Mouvement** d'une lyre, puis choisis le **Musicien** à droite."
        ],
        see: ['deplacer-musiciens', 'viser-musiciens', 'type-section', 'silence']
      },
      {
        id: 'deplacer-musiciens',
        title: 'Faire avancer, entrer ou sortir un musicien pendant le morceau',
        words: 'déplacement bouger marcher avancer bord devant scène coulisses entrée sortie seul intro solo revenir place',
        intro:
          'Pendant un solo, le soliste avance tout seul au bord de la scène, puis revient à sa place. Les lyres le suivent.',
        steps: [
          'Onglet **Studio** ou **Programmation** : clique sur la section dans la timeline.',
          "À droite, sous **Déplacements**, choisis pour chaque musicien : **Sa place**, **Devant de la scène** ou **Hors de la scène**.",
          'Pour un endroit précis, glisse-le sur le petit plan. À côté de la scène, il en sort.'
        ],
        points: [
          "Il part au début de la section et y va en marchant. À la section suivante, il revient à sa place, sauf si tu l'envoies ailleurs.",
          "Une intro à la guitare seule : mets les autres **Hors de la scène**, et choisis ton guitariste dans **Spots sur**. Il avance, et les autres entrent à la section suivante.",
          "Sa place dans le reste du morceau ne change pas : celle-là se règle sur la scène.",
          "Sans lyre accrochée à l'avant, le soliste reste à sa place : les projecteurs fixes ne peuvent pas le suivre. Tu peux quand même l'envoyer devant."
        ],
        see: ['spots-musiciens', 'placer', 'setlist-transitions']
      },
      {
        id: 'regenerer',
        title: "Refaire tout l'éclairage, ou en essayer un autre",
        words: 'régénérer variante recommencer automatique',
        steps: [
          'Onglet **Studio** : clique dans le vide de la 3D.',
          "**Régénérer l'éclairage** refait la même proposition avec tes réglages actuels. **Autre variante** en tire une différente.",
          'Confirme avec **Remplacer**.'
        ],
        points: [
          'Attention : ce que tu avais programmé à la main est remplacé, sauf les projecteurs en **Solo**. [[Ctrl+Z]] le ramène.',
          "Pour ne refaire qu'une partie du morceau, régénère seulement sa section."
        ],
        see: ['regenerer-section', 'programmer-seul']
      },
      {
        id: 'regenerer-ligne',
        title: "Refaire l'éclairage d'un seul groupe",
        words: 'ligne piste régénérer groupe projecteur automatique sans tout refaire',
        steps: [
          "Clic droit sur le nom de sa ligne, à gauche de la timeline.",
          'Choisis **Régénérer cette ligne**.'
        ],
        points: [
          'Ce que tu avais posé sur cette ligne est remplacé. Les autres lignes ne changent pas.',
          "Un nouveau groupe n'a pas encore de ligne : sélectionne-le, puis **Ajouter sa ligne éclairée** dans le panneau de droite."
        ],
        see: ['regenerer', 'regenerer-section', 'grouper']
      },
      {
        id: 'regenerer-section',
        title: "Refaire l'éclairage d'une seule partie",
        words: 'régénérer section couplet refrain',
        steps: [
          'Onglet **Studio** : clique sur la section dans la timeline.',
          'Dans le panneau de droite, clique sur **Régénérer cette section**.'
        ],
        see: ['type-section']
      },
      {
        id: 'effets-auto',
        title: "Interdire des effets à l'éclairage automatique",
        words: 'enlever strobe épilepsie exclure désactiver écarter',
        steps: [
          'Onglet **Studio** : clique dans le vide de la 3D.',
          'Dans le panneau de droite, ouvre la liste « Effets automatiques ».',
          'Décoche ce que tu ne veux pas : une famille entière ou un seul effet.',
          "Clique sur **Régénérer l'éclairage**."
        ],
        points: ['Ils restent utilisables à la main. **Tout cocher** les autorise à nouveau.']
      }
    ]
  },
  {
    title: 'Programmer les lumières à la main',
    topics: [
      {
        id: 'timeline',
        title: 'Comprendre la timeline',
        words: 'ligne piste lignes paramètre',
        points: [
          'En haut : les mesures, les sections, le tempo, puis le son. En dessous : une ligne par groupe de projecteurs, ou par projecteur seul.',
          "Clique sur ▸ à gauche d'un nom pour déplier la ligne : **Intensité**, **Couleur**, **Mouvement**, **Strobe**… Chaque réglage a sa propre rangée.",
          "Un bloc = un effet, qui agit de son début à sa fin. Là où il n'y a ni bloc ni courbe d'intensité, la lumière est éteinte.",
          'Clique sur les mesures pour déplacer la tête de lecture.',
          '[[Ctrl+molette]] : zoomer. [[Maj+molette]] : avancer dans le temps. Molette seule sur les lignes : monter et descendre.',
          "Pour l'agrandir, tire son bord du haut. Dans l'onglet **Scène**, tu peux aussi l'afficher et l'agrandir avec ses deux boutons."
        ]
      },
      {
        id: 'ajouter-effet',
        title: 'Ajouter un effet',
        words: 'bloc clip créer poser',
        steps: [
          'Onglet **Programmation** ou **Studio** : déplie la ligne du groupe avec ▸.',
          'Double-clique à un endroit vide de la bonne rangée (**Intensité**, **Couleur**, **Mouvement**…).',
          "Choisis l'effet dans la liste : un bloc d'une mesure apparaît.",
          "Tire ses bords pour l'allonger ou le raccourcir."
        ],
        points: [
          'Autre façon : dans **Studio**, onglet **Effets** à gauche, glisse un effet sur une rangée du même type.'
        ],
        see: ['liste-effets', 'regler-effet']
      },
      {
        id: 'regler-effet',
        title: 'Déplacer, régler ou supprimer un effet',
        words: 'bloc modifier vitesse niveau amplitude effacer',
        points: [
          "Déplacer : glisse le bloc. Changer sa durée : tire un de ses bords (zoome s'il est trop petit).",
          'Régler : onglet **Programmation** ou **Studio**, déplie la ligne avec ▸, clique sur le bloc. Ses curseurs sont à droite.',
          'Supprimer : clique dessus, puis [[Suppr]].',
          'En sélectionner plusieurs : [[Maj+clic]] ou [[Ctrl+clic]].'
        ],
        see: ['aimantation', 'couleur-bloc']
      },
      {
        id: 'choisir-blocs',
        title: 'Sélectionner et déplacer plusieurs blocs',
        words: 'rectangle lasso zone cadre glisser ensemble décaler tout sélection multiple',
        steps: [
          'Au-dessus de la timeline, clique sur **Sélection**.',
          "Trace un rectangle autour des blocs. Tu peux partir de n'importe où, même d'un bloc. Il passe sur plusieurs lignes, et la timeline défile si tu vas au bord.",
          "Glisse un des blocs choisis : tous se déplacent, avec les mêmes écarts.",
          '[[Ctrl+C]] les copie, [[Suppr]] les supprime. Ou clic droit sur l\'un d\'eux.'
        ],
        points: [
          "Sans **Sélection** : pars d'un endroit vide, d'une piste repliée ou de la ligne **Audio**. Partir d'un bloc le déplace.",
          '[[Maj+glisser]] ajoute à ce qui est déjà choisi, et part aussi de n\'importe où. [[Maj+clic]] ajoute ou retire un seul bloc.',
          '[[Alt+glisser]] un des blocs choisis : ce sont des copies de tous qui se déplacent.',
          "Le rectangle prend aussi les points de courbe, qui suivent les blocs.",
          'Tirer le bord d\'un bloc ne change que sa durée à lui.'
        ],
        see: ['plusieurs-blocs', 'copier-effets']
      },
      {
        id: 'plusieurs-blocs',
        title: "Régler plusieurs effets d'un coup",
        words: 'sélection multiple blocs ensemble même réglage couleur lot',
        steps: [
          "Trace un rectangle autour des blocs, ou clique dessus un par un avec [[Maj+clic]]. Ou encore : clic droit sur un bloc > **Sélectionner les mêmes effets de la rangée**.",
          "Dans **Studio**, change un réglage à droite : il s'applique à tous les blocs choisis."
        ],
        points: [
          "« Différents » veut dire que les blocs n'ont pas la même valeur. Elle ne change que si tu y touches.",
          "Avec des effets différents, seuls leurs réglages communs s'affichent."
        ],
        see: ['choisir-blocs', 'regler-effet']
      },
      {
        id: 'couleur-bloc',
        title: "Changer la couleur d'une lumière à un moment précis",
        words: 'couleurs teinte copier coller la couleur',
        steps: [
          'Onglet **Programmation** ou **Studio** : déplie la ligne avec ▸ et clique sur le bloc de la rangée **Couleur**.',
          'À droite, clique sur la case de couleur, ou choisis une des **Couleurs du morceau**.'
        ],
        points: [
          'Pour reprendre la même couleur ailleurs : clic droit sur le bloc > **Copier la couleur**, puis clic droit sur un autre bloc > **Coller la couleur**.',
          "S'il n'y a pas de bloc de couleur : double-clique sur la rangée **Couleur** et choisis **Couleur fixe**."
        ]
      },
      {
        id: 'programmer-seul',
        title: 'Contrôler un seul projecteur, sans le reste du groupe',
        words: 'une seule light lyre individuel solo programmer isoler',
        steps: [
          'Onglet **Programmation** : clic droit sur le projecteur, sur le plan ou dans la 3D.',
          "Choisis **Programmer** : sa ligne s'ajoute dans la timeline, sous celle de son groupe.",
          'Sur sa ligne, clique sur le bouton **Groupe** ou **Solo** pour choisir son mode.',
          'Pose des effets sur sa ligne : double-clic sur une rangée.'
        ],
        points: [
          "Mode **Groupe** : là où sa ligne est vide, il suit le groupe. Là où tu mets quelque chose, c'est ta ligne qui compte.",
          "Mode **Solo** : là où sa ligne est vide, il est éteint. L'éclairage automatique n'y touche plus.",
          "Pour qu'il redevienne comme les autres : clic droit sur sa ligne > **Retirer la ligne**."
        ],
        see: ['programmer-ensemble', 'silence', 'ajouter-effet']
      },
      {
        id: 'programmer-ensemble',
        title: 'Programmer plusieurs projecteurs ensemble',
        words: 'plusieurs lights lumières groupe sélection multiple ensemble même ligne',
        steps: [
          'Onglet **Programmation** : sur le plan, trace un rectangle autour des projecteurs, ou clique dessus un par un avec [[Ctrl+clic]].',
          'Clique sur **Programmer ensemble**.',
          "Une seule ligne s'ajoute pour eux tous : pose tes effets dessus."
        ],
        points: [
          'Leur ligne a aussi les modes **Groupe** et **Solo**, comme celle d\'un projecteur seul.'
        ],
        see: ['programmer-seul', 'ajouter-effet']
      },
      {
        id: 'silence',
        title: 'Choisir quel projecteur éclaire pendant un silence',
        words: 'silence lyre seule autre lumière chanteur douche',
        intro:
          'Dans une section de type **Silence**, LightJam éteint tout et garde une seule lyre sur le chant. Pour la mettre sur quelqu\'un d\'autre, clique sur la section et change **Spots sur**. Pour prendre une autre lyre :',
        steps: [
          'Onglet **Programmation** : place-toi sur la section du silence.',
          "Éteins la lyre proposée : trouve sa ligne (elle porte le nom d'un seul projecteur), clique sur son bloc dans le silence, puis [[Suppr]].",
          'Clic droit sur le projecteur que tu veux, sur le plan > **Programmer**.',
          'Sur sa ligne, rangée **Intensité** : double-clique au début du silence et choisis **Niveau**.',
          "Tire le bord droit du bloc jusqu'à la fin du silence.",
          'Pour une couleur : fais pareil sur la rangée **Couleur** avec **Couleur fixe**.',
          "Pour l'orienter, si c'est une lyre : pose **Spot sur un musicien** sur la rangée **Mouvement**, puis choisis le **Musicien** à droite."
        ],
        see: ['programmer-seul', 'spots-musiciens', 'type-section']
      },
      {
        id: 'copier-effets',
        title: 'Copier des effets ailleurs',
        words: 'copier coller dupliquer répéter',
        steps: [
          "Clique sur le bloc, [[Maj+clic]] pour en ajouter d'autres, puis [[Ctrl+C]].",
          "Clique sur les mesures à l'endroit voulu, puis [[Ctrl+V]] : ils se collent sur les mêmes lignes."
        ],
        points: [
          '[[Ctrl+D]] : dupliquer juste après.',
          '[[Alt+glisser]] un bloc : en déplacer une copie.',
          'Sur une autre ligne : clic droit sur une rangée du même type > **Coller ici**.',
          "Ça marche aussi d'un morceau à l'autre : copie, ouvre l'autre fichier, colle."
        ],
        see: ['copier-section']
      },
      {
        id: 'copier-section',
        title: "Reprendre l'éclairage d'un refrain sur un autre",
        words: 'copier coller section partie couplet entier',
        steps: [
          "Dans la timeline, clic droit sur la section à copier > **Copier l'éclairage**.",
          "Clic droit sur l'autre section > **Remplacer par l'éclairage copié**."
        ],
        points: ["Si les deux sections n'ont pas la même durée, l'éclairage est répété ou coupé."]
      },
      {
        id: 'aimantation',
        title: 'Placer un bloc entre deux temps',
        words: 'aimantation grille précision snap magnétisme quart huitième',
        steps: [
          'Au-dessus de la timeline, ligne **Aimantation** : choisis **Mesure**, **Temps**, **½ temps**, **¼ temps** ou **⅛ temps**.',
          "Avec **Off**, les blocs se posent n'importe où."
        ]
      },
      {
        id: 'courbe',
        title: 'Dessiner une courbe (monter ou baisser progressivement)',
        words: 'point automation keyframe fondu progressif',
        steps: [
          "Déplie la ligne avec ▸. La courbe agit seulement là où il n'y a pas de bloc.",
          '[[Alt+clic]] sur la rangée pour poser un point, puis un autre plus loin.',
          'Glisse les points : à gauche ou à droite pour le moment, en haut ou en bas pour la valeur.'
        ],
        points: [
          'Clic droit sur un point pour choisir la suite : **Linéaire**, **Palier**, **Adouci**, ou **Fin de la courbe**.',
          '**Sélectionner toute la courbe** (même menu) permet de la copier ou de la supprimer en entier.',
          "Plus simple pour une montée droite : l'effet **Montée**, ou **Descente**."
        ]
      },
      {
        id: 'liste-effets',
        title: 'Que fait chaque effet ?',
        words: 'liste effets description',
        points: [
          '**Niveau** : lumière fixe, à la puissance que tu veux.',
          '**Montée** et **Descente** : la lumière monte ou baisse sur la durée du bloc.',
          '**Pulsation sur les temps** : un coup de lumière à chaque temps.',
          '**Flash** : un éclat au début du bloc, qui retombe.',
          '**Chenillard** : un seul projecteur allumé à la fois, chacun son tour.',
          "**Vague** : la lumière passe en douceur d'un projecteur à l'autre.",
          '**Scintillement** : petits éclats au hasard.',
          '**Pair / impair** : un projecteur sur deux, en alternance.',
          '**Respiration** : tout le groupe baisse et remonte lentement.',
          '**Couleur fixe** : une seule couleur.',
          "**Fondu de couleur** : passe d'une couleur à une autre.",
          '**Arc-en-ciel** : fait défiler toutes les couleurs.',
          '**Chenillard de couleurs** : 2 ou 3 couleurs qui tournent entre les projecteurs.',
          '**Alternance de deux couleurs** : tout le groupe change de couleur ensemble.',
          "**Position fixe** : la lyre vise un endroit et n'en bouge pas.",
          '**Spot sur un musicien** : la lyre vise le musicien choisi, où qu\'il soit sur la scène.',
          '**Cercle**, **Huit** : les faisceaux dessinent cette forme.',
          "**Croisés** : les faisceaux se croisent, puis s'inversent.",
          '**Balayage** : tous vont de gauche à droite ensemble.',
          '**Ballyhoo** : grands mouvements dans tous les sens.',
          "**Éventail** : les faisceaux s'écartent et restent ouverts.",
          "**Vague de tilt** : les faisceaux montent et descendent l'un après l'autre.",
          '**Strobe sur les kicks** : un coup de strobe à chaque coup de grosse caisse.',
          '**Strobe continu** : strobe pendant tout le bloc, à la vitesse choisie.',
          '**Tir** : déclenche les effets spéciaux.'
        ],
        see: ['ajouter-effet', 'pyro']
      },
      {
        id: 'pyro',
        title: 'Lancer des flammes, étincelles, CO₂ ou confettis',
        words: 'artifices feu pyrotechnie effets spéciaux jets',
        steps: [
          "Ajoute l'effet spécial : onglet **Scène**, icône **Appareils**, en bas de la liste.",
          'Onglet **Programmation** : clic droit dessus sur le plan > **Programmer**.',
          'Sur sa ligne, rangée **Tir** : double-clique au moment voulu et choisis **Tir**.',
          'Règle la durée du tir en tirant le bord du bloc.',
          'Clique sur le bloc pour choisir à droite la **Hauteur** (flammes et étincelles) ou les **Couleurs** (confettis).'
        ],
        points: [
          "S'ils sont dans un groupe, le réglage **Tir** fait partir tout le monde **Ensemble** ou **En alternance**."
        ]
      }
    ]
  },
  {
    title: 'Les parties du morceau et le tempo',
    topics: [
      {
        id: 'type-section',
        title: "Dire que c'est un couplet, un refrain, un breakdown…",
        words: 'type partie structure intro solo pont outro',
        steps: [
          'Onglet **Studio** : clique sur la section dans la timeline.',
          'Dans le panneau de droite, change **Type de partie** : **Intro**, **Couplet**, **Pré-refrain**, **Refrain**, **Pont**, **Breakdown**, **Solo**, **Silence**, **Outro** ou **Autre**.',
          'Clique sur **Régénérer cette section** pour avoir les lumières qui vont avec.'
        ],
        points: [
          'Le nom de la section suit son type, et les autres sont renumérotées. Un nom que tu as écrit toi-même ne change pas.',
          "Si des noms ne correspondent plus aux types : clic droit sur une section > **Renommer tout d'après les types**."
        ]
      },
      {
        id: 'sections',
        title: 'Couper, déplacer, renommer ou supprimer une section',
        words: 'structure partie limite frontière fusionner',
        points: [
          'Changer où elle commence : glisse la limite entre deux sections.',
          'Renommer : double-clique sur son nom.',
          "Couper en deux : clic droit à l'endroit voulu > **Couper ici**.",
          "Supprimer : clic droit > **Supprimer**. La section d'à côté prend sa place."
        ],
        see: ['ajouter-section', 'couleur-section']
      },
      {
        id: 'couleur-section',
        title: "Choisir la couleur d'une section dans la timeline",
        words: 'couleurs repérer couplet refrain teinte étiquette',
        steps: [
          'Clic droit sur la section, puis clique sur une des couleurs.',
          'Pour les autres du même type : clic droit > « Même couleur pour les autres… ».'
        ],
        points: [
          'Pour toute autre couleur : onglet **Studio**, clique sur la section et change sa couleur à droite.',
          'Clic droit > **Couleur automatique** : elle reprend sa couleur de départ.',
          'Cette couleur sert à te repérer : elle ne change pas les lumières.'
        ],
        see: ['sections']
      },
      {
        id: 'ajouter-section',
        title: 'Ajouter une section',
        words: 'nouvelle partie insérer silence breakdown',
        steps: [
          'À gauche de la ligne des sections, clique sur **+ Section**.',
          'Choisis le **Type de partie**, le tempo et la **Longueur (mesures)**, puis **Placer**.',
          'Clique sur la ligne des sections, là où elle doit commencer. [[Échap]] annule.'
        ],
        points: ["Elle remplace ce qu'il y avait à cet endroit, et reçoit un éclairage tout prêt."]
      },
      {
        id: 'corriger-tempo',
        title: 'Le tempo trouvé est faux',
        words: 'bpm corriger double moitié battement taper tap tempo',
        steps: [
          'À gauche de la timeline, clique sur le nombre de BPM.',
          "Écris le bon **Tempo (BPM)**, ou clique sur **×2** ou **÷2** s'il est deux fois trop lent ou trop rapide.",
          "Si tu ne le connais pas : clique sur **Écouter**, puis sur **Taper le tempo** en rythme, une fois par temps. Le nombre s'écrit tout seul.",
          'Clique sur **Valider**, puis **Confirmer**.'
        ],
        points: [
          "Attention : les sections sont recalculées et tout l'éclairage est refait. Fais-le avant de programmer à la main.",
          "Pour ne corriger qu'un passage, change plutôt le tempo de cette section."
        ],
        see: ['tempo-section', 'grille-decalee', 'metronome']
      },
      {
        id: 'grille-decalee',
        title: 'Le tempo est bon, mais tout tombe à côté du temps',
        words: 'grille décaler décalage retard avance premier temps mesure contretemps synchroniser',
        steps: [
          'Clic droit sur la ligne du tempo > **Décaler la grille…**.',
          'Clique sur **Métronome** et lance la lecture : tu entends où tombent les temps.',
          'Les temps sont bons mais pas le début des mesures ? Décale de **1 temps**, vers **Plus tôt** ou **Plus tard**.',
          'Les clics tombent entre deux temps ? Décale de **½ temps**.',
          'Les clics sont juste un peu en avance ou en retard ? Décale de **10 ms**, autant de fois que nécessaire.'
        ],
        points: [
          "Les mesures, les sections et les lumières bougent ensemble : rien n'est refait, ta programmation est gardée.",
          'Chaque clic s\'annule avec [[Ctrl+Z]].'
        ],
        see: ['metronome', 'corriger-tempo', 'mesure-fausse']
      },
      {
        id: 'metronome',
        title: 'Vérifier le tempo avec un métronome',
        words: 'clic click battement temps oreille caler mesure entendre',
        steps: [
          'Au-dessus de la timeline, clique sur **Métronome**.',
          'Lance la lecture : tu entends un clic sur chaque temps, plus aigu au début de chaque mesure.',
          'Si les clics tombent à côté de la musique, corrige le tempo ou décale la grille.'
        ],
        points: [
          'Pour mieux entendre les clics, baisse le volume du morceau en haut : eux ne changent pas.',
          'Il se tait dans les sections sans tempo et pendant une setlist, et il ne va pas dans les vidéos.'
        ],
        see: ['corriger-tempo', 'grille-decalee', 'volume']
      },
      {
        id: 'tempo-section',
        title: 'Le morceau change de tempo',
        words: 'accélère ralentit bpm half time marqueur',
        steps: [
          'Onglet **Studio** : clique sur la section qui a un autre tempo.',
          'Dans le panneau de droite, écris son **Tempo (BPM)**, ou clique sur **×2** ou **÷2**.',
          'Pour revenir en arrière : **Même tempo que le morceau**.'
        ],
        points: [
          "Si le changement tombe au milieu d'une section : place la tête de lecture dessus, clique sur **+ Tempo** à gauche de la timeline et écris le nouveau tempo.",
          "Il apparaît sur la ligne du tempo : glisse-le pour le déplacer, double-clique pour le modifier, [[Suppr]] pour l'effacer."
        ]
      },
      {
        id: 'metrique',
        title: "Le morceau n'est pas en 4/4",
        words: 'mesure signature 3/4 6/8 7/8 temps par mesure',
        steps: [
          'Onglet **Studio** : clique sur la section où la mesure change.',
          'Dans le panneau de droite, partie **Métrique**, change **Temps par mesure** et **Unité de temps**.'
        ],
        points: [
          "Ça s'applique à partir du début de cette section, et pour la suite.",
          "Pour changer ailleurs qu'au début d'une section : clic droit sur la ligne du tempo > **Changer la mesure ici…**"
        ],
        see: ['mesure-fausse']
      },
      {
        id: 'mesure-fausse',
        title: 'Une mesure est fausse (1/4, 3/4 au milieu du morceau)',
        words: 'mesure signature metrique 1/4 2/4 supprimer corriger analyse rythmique decale',
        steps: [
          "Dans la timeline, trouve l'étiquette de la mesure fausse, par exemple 1/4, sur la ligne du tempo. Si elle est cachée par une autre, zoome.",
          "Clic droit dessus > **Supprimer ce changement de mesure** : le morceau continue dans la mesure d'avant."
        ],
        points: [
          "Pour lui donner une autre valeur : double-clic sur l'étiquette, change **Temps par mesure**, puis **Valider**.",
          "Si un changement de tempo faux se trouve juste avant, efface-le d'abord : clique dessus, puis [[Suppr]]. Les temps du passage sont recalculés."
        ],
        see: ['metrique']
      },
      {
        id: 'sans-tempo',
        title: 'Un passage sans tempo (intro libre, parlé…)',
        words: 'rubato libre ambiance silence',
        steps: [
          'Clic droit sur la section dans la timeline > **Section sans tempo**.',
          'Régénère cette section si tu veux des lumières plus calmes.'
        ],
        points: [
          "Les effets n'y suivent plus les temps.",
          "Dans l'onglet **Live**, le show attend ton appui pour passer à la suite."
        ],
        see: ['regenerer-section']
      },
      {
        id: 'boucle',
        title: 'Écouter un passage en boucle',
        words: 'répéter loop lecture',
        points: [
          "Place la tête de lecture dans la section, puis clique sur **Boucle** en haut. Un nouveau clic l'arrête.",
          'Pour choisir toi-même le passage : [[Maj+glisser]] sur les mesures.',
          "Cette boucle sert aussi à n'exporter qu'un extrait en vidéo."
        ],
        see: ['exporter-extrait']
      }
    ]
  },
  {
    title: 'La vidéo',
    topics: [
      {
        id: 'exporter-video',
        title: "Exporter la vidéo d'un morceau",
        words: 'rendu mp4 enregistrer film youtube instagram tiktok vertical 4k',
        steps: [
          "Va dans l'onglet **Rendu**.",
          'Choisis le **Format** : **Horizontal 16:9** (YouTube) ou **Vertical 9:16** (Reels, TikTok).',
          'Choisis la **Résolution**, les **Images par seconde** et la **Caméra**.',
          "Clique sur **Exporter la vidéo…** et choisis où l'enregistrer.",
          "À la fin, **Afficher dans le dossier** ouvre l'endroit où elle est."
        ],
        points: [
          "Pendant l'export, le reste de l'appli est bloqué. **Annuler** l'arrête.",
          "Plus la résolution est haute, plus c'est long. Fais un essai en **720p**."
        ],
        see: ['camera-video', 'exporter-extrait', 'exporter-concert']
      },
      {
        id: 'exporter-extrait',
        title: "N'exporter qu'un extrait",
        words: 'passage morceau partie teaser court',
        steps: [
          'Dans la timeline (onglet **Studio**), [[Maj+glisser]] sur les mesures pour délimiter le passage.',
          'Onglet **Rendu**, **Durée** : choisis **Boucle sélectionnée**.',
          'Clique sur **Exporter la vidéo…**'
        ]
      },
      {
        id: 'camera-video',
        title: 'Choisir la caméra de la vidéo',
        words: 'réalisateur plan angle filmer',
        points: [
          '**Réalisateur** : LightJam change de plan tout seul, au rythme du morceau.',
          '**Face**, **Côté**, **Plongée** : un seul plan fixe du début à la fin.',
          '**Mes plans** : tu cadres toi-même, partie par partie.'
        ],
        see: ['mes-plans']
      },
      {
        id: 'mes-plans',
        title: 'Cadrer moi-même chaque partie',
        words: 'caméra plan mouvement travelling zoom réalisateur',
        steps: [
          'Onglet **Rendu**, **Caméra** : choisis **Mes plans**.',
          'Clique sur une partie dans la liste.',
          "Dans l'aperçu : glisse pour tourner, molette pour zoomer, [[Maj+glisser]] pour décaler.",
          "Pour que la caméra bouge : clique sur **Cadrer la fin** et fais un deuxième cadrage. Elle ira de l'un à l'autre."
        ],
        points: [
          '**Enlever le mouvement** : garder un plan fixe. **Remettre en auto** : rendre la partie au réalisateur.',
          '**Même plan partout** : copier ce cadrage sur toutes les parties.',
          'Les parties que tu ne touches pas sont filmées par le réalisateur automatique.'
        ]
      }
    ]
  },
  {
    title: 'Setlist et concert',
    topics: [
      {
        id: 'setlist-creer',
        title: 'Faire une setlist',
        words: 'concert plusieurs morceaux enchaîner liste ordre',
        steps: [
          "Enregistre d'abord chaque morceau dans son fichier .show.",
          'Onglet **Setlist** : clique sur **Ajouter des morceaux…** et choisis tes fichiers, ou glisse-les sur la fenêtre.',
          "Mets-les dans l'ordre : glisse-les, ou utilise ↑ et ↓.",
          'Enregistre la liste avec **Enregistrer**, en haut de la liste.'
        ],
        points: [
          'Si tu modifies un morceau, enregistre-le : la setlist joue la version enregistrée.',
          "Un avertissement s'affiche si un morceau n'a pas les mêmes projecteurs que le premier.",
          'Si un fichier a été déplacé, clique sur **Retrouver…**'
        ],
        see: ['setlist-transitions', 'setlist-jouer', 'autre-morceau']
      },
      {
        id: 'setlist-transitions',
        title: 'Régler ce qui se passe entre deux morceaux',
        words: 'transition noir pause entre morceaux entrée sortie musiciens coulisses début fin',
        steps: [
          'Onglet **Setlist** : sous chaque morceau, choisis **Noir**, **Lumière tamisée**, **Couleur du morceau suivant** ou **Lumière sur le public**.',
          'Règle la **Durée (secondes)**.'
        ],
        points: [
          "Les musiciens qui changent de place marchent jusqu'à leur nouvelle position, si c'est éclairé et assez long.",
          '**Les musiciens entrent en scène au début** et **Les musiciens sortent de scène à la fin** : décoche si tu préfères commencer ou finir dans le noir.',
          "**Les musiciens sortent de scène, puis reviennent** : à cocher entre deux morceaux. Choisis une lumière autre que **Noir** pour les voir marcher."
        ]
      },
      {
        id: 'setlist-jouer',
        title: 'Regarder tout le concert',
        words: 'lancer lire setlist enchaîner',
        steps: [
          'Onglet **Setlist** : clique sur **Lancer**, ou appuie sur [[Espace]].',
          'Pour commencer à un autre morceau : clique sur ▶ à côté de son nom.'
        ],
        points: [
          '[[Espace]] : pause. [[Échap]] : arrêter. **Morceau suivant** : passer au prochain.'
        ]
      },
      {
        id: 'exporter-concert',
        title: 'Exporter toute la setlist en une seule vidéo',
        words: 'rendu concert entier mp4 film',
        steps: [
          'Onglet **Setlist** : clique sur **Exporter le concert…**',
          'Choisis le format, la résolution et la caméra.',
          'Clique sur **Exporter la vidéo…**'
        ],
        points: ["Un concert entier peut être long à exporter : laisse l'ordinateur branché."]
      }
    ]
  },
  {
    title: 'Live avec le Quad Cortex',
    topics: [
      {
        id: 'live-brancher',
        title: 'Brancher le Quad Cortex',
        words: 'midi usb tempo clock pédalier qc',
        steps: [
          'Branche le Quad Cortex en USB et allume-le.',
          'Dans ses réglages MIDI : MIDI OVER USB activé, MIDI CLOCK OUT sur USB, MIDI THRU coupé.',
          'Mets son tempo en mode GLOBAL.',
          "Dans LightJam : onglet **Live**, puis **Test MIDI**. Tape un tempo au pied : il doit s'afficher."
        ],
        points: [
          "S'il n'apparaît pas : ferme les autres logiciels de musique et relance LightJam.",
          '**Copier le relevé** garde une trace de ce qui a été reçu, utile en cas de problème.'
        ],
        see: ['live-jouer']
      },
      {
        id: 'live-jouer',
        title: 'Jouer un morceau en live',
        words: 'concert départ recaler tempo',
        steps: [
          "Ouvre le morceau, puis va dans l'onglet **Live**, **Concert**.",
          "Lance avec **Départ** ou [[Espace]], au moment où vous commencez. Le son du morceau n'est pas joué : c'est vous qui jouez.",
          'Les lumières avancent au tempo du Quad Cortex.',
          "Si elles sont en avance ou en retard : [[Entrée]] au début d'une partie les recale dessus."
        ],
        points: [
          'Dans une section sans tempo, le show attend : [[Espace]] passe à la partie suivante.',
          '[[Échap]] arrête.'
        ],
        see: ['live-footswitch', 'sans-tempo']
      },
      {
        id: 'live-footswitch',
        title: 'Lancer les lumières au pied',
        words: 'footswitch pédale midi apprendre départ',
        steps: [
          'Sur le Quad Cortex, donne un message MIDI à un footswitch (« Preset MIDI Out »).',
          'Dans LightJam : onglet **Live**, **Concert**. Sous **Footswitchs**, clique sur **Apprendre** à côté de **Départ** ou de **Recaler**.',
          "Appuie sur le footswitch : c'est enregistré."
        ],
        points: ['Le même footswitch peut servir aux deux. **Oublier** efface le réglage.']
      }
    ]
  },
  {
    title: 'Quelque chose ne va pas',
    topics: [
      {
        id: 'pb-eteint',
        title: 'Un projecteur reste éteint',
        words: "noir ne s'allume pas marche pas lumière problème",
        points: [
          "Tu viens de l'ajouter ? Il n'est pas encore programmé : **Régénérer l'éclairage**, ou clic droit > **Programmer**.",
          "Il est en **Solo** ? Il ne s'allume que là où sa propre ligne a un bloc d'**Intensité**.",
          'La section est un **Silence** ? Tout y est éteint, sauf une lyre.',
          "Sinon, regarde si sa ligne ou celle de son groupe a un bloc d'**Intensité** à ce moment."
        ],
        see: ['ajouter-projecteur', 'programmer-seul', 'silence']
      },
      {
        id: 'pb-lent',
        title: 'La 3D rame',
        words: 'lent saccadé performance qualité fluide ordinateur',
        steps: [
          'En haut à droite, mets **Qualité** sur **Basse** ou **Moyenne**.',
          'Si ça ne suffit pas, cache la foule.'
        ],
        points: ["La vidéo exportée ne saccade jamais, même si l'aperçu rame."],
        see: ['foule-afficher']
      },
      {
        id: 'pb-grise',
        title: 'Un bouton ou un onglet est grisé',
        words: 'bloqué désactivé cliquer impossible',
        points: [
          "L'onglet **Rendu** a besoin d'un morceau : importe-le d'abord.",
          "Pendant un export, un live ou une setlist en cours, le reste de l'appli attend. Arrête-les pour continuer.",
          "Laisse la souris sur le bouton : la raison s'affiche souvent."
        ]
      },
      {
        id: 'pb-son',
        title: "Je n'entends rien",
        words: 'audio son muet casque sortie',
        points: [
          'Regarde en haut, à droite des boutons de lecture : si le haut-parleur est barré, clique dessus.',
          "Vérifie le volume et la sortie audio de l'ordinateur.",
          "Dans l'onglet **Live**, c'est normal : le son vient du groupe.",
          "Si le bouton de lecture est grisé, attends la fin du chargement de l'audio."
        ]
      }
    ]
  },
  {
    title: 'Raccourcis',
    topics: [
      {
        id: 'raccourcis',
        title: 'Tous les raccourcis clavier et souris',
        words: 'touches clavier souris mac',
        points: [
          '[[F1]] : ouvrir ou fermer cette aide.',
          '[[Espace]] : lecture ou pause.',
          '[[Ctrl+Z]] : annuler. [[Ctrl+Y]] : rétablir.',
          '[[Ctrl+S]] : enregistrer. [[Ctrl+Maj+S]] : enregistrer sous.',
          '[[Ctrl+O]] : ouvrir. [[Ctrl+N]] : nouveau.',
          '[[Ctrl+C]] : copier. [[Ctrl+V]] : coller à la tête de lecture. [[Ctrl+D]] : dupliquer.',
          '[[Suppr]] : supprimer ce qui est sélectionné dans la timeline.',
          '[[Ctrl+molette]] : zoomer dans la timeline. [[Maj+molette]] : avancer dans le temps.',
          '[[Maj+glisser]] sur les mesures : définir la boucle.',
          '[[Maj+clic]] : ajouter à la sélection, ou en retirer. [[Maj+glisser]] sur les pistes : sélectionner au rectangle.',
          '[[Alt+glisser]] un bloc : le copier. [[Alt+clic]] sur une rangée : poser un point de courbe.',
          "Dans l'onglet **Setlist**, enregistrer, ouvrir et nouveau concernent la setlist.",
          "Sur Mac : la touche Alt s'appelle Option, et le clic droit se fait avec deux doigts ou en tenant la touche Contrôle."
        ]
      }
    ]
  }
]
