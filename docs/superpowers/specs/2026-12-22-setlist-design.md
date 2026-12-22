# Setlists : conception

**Accord de l'utilisateur (2026-12-22) :** approche 1, « le concert à regarder et à exporter ». Décisions prises dès le départ (2026-12-18) : un fichier par morceau, une setlist qui les empile, une vérification des appareils, plusieurs choix de transition, les musiciens qui marchent d'une place à l'autre entre deux morceaux.

## But
Regarder tout le concert d'un trait, morceau après morceau, puis en faire une seule vidéo.

## Deux livraisons
1. **Celle-ci :** la liste, la vérification et l'enchaînement avec un noir.
2. Ensuite : lumière tamisée, couleur du morceau suivant, lumière sur le public ; musiciens qui marchent ; export du concert.

## Approches
1. **Le concert à regarder et à exporter (choisie)** : les morceaux s'enchaînent avec leur son.
2. Le Live d'abord : mode le moins utilisé, pas encore essayé avec le Quad Cortex.
3. Une vidéo par morceau, à la suite : ni transition ni marche.

## Ce qu'on voit (livraison 1)
- Un onglet « Setlist », toujours accessible : la liste à gauche, la 3D à droite.
- **La liste :** numéro, titre, durée, état de chaque morceau. « Ajouter des morceaux… » en prend plusieurs d'un coup ; des `.show` déposés sur la fenêtre dans cet onglet s'ajoutent aussi. On change l'ordre en glissant une ligne ou avec ↑ ↓. Un morceau peut y être deux fois. Durée totale, noirs compris.
- **Entre deux morceaux :** « Noir », de 1 à 60 s (4 s au départ).
- **Lancer** part du premier morceau, « Lancer d'ici » d'un autre. Ensuite : Pause, Morceau suivant, Arrêter. Au clavier : Espace lance ou met en pause, Échap arrête.
- **Le noir :** l'image s'éteint en 0,8 s à la fin du son, le morceau suivant se charge dans le noir et part à la fin du délai. Si le chargement est plus long, le noir dure un peu plus.
- **Vérification :** chaque morceau est comparé au premier morceau lisible de la liste : projecteurs manquants, en plus, d'un autre type, à une autre adresse DMX. Elle signale et ne bloque rien. Une position différente n'est pas signalée.
- **Problèmes de fichier :** introuvable (bouton « Retrouver… »), illisible, sans morceau. Ils sont passés pendant la lecture, et c'est dit. Retrouver un fichier cherche aussi les autres introuvables dans le même dossier.
- **Fichier `.setlist` :** Nouvelle, Ouvrir…, Enregistrer, Enregistrer sous…. Dans cet onglet, Ctrl+S, Ctrl+O et Ctrl+N concernent la setlist, et l'annulation du projet est désactivée. Fermer l'appli ou changer de setlist propose d'enregistrer.

## Règles
- Chaque morceau est relu sur le disque au moment de le jouer : c'est toujours la dernière version enregistrée.
- **Le projet ouvert n'est jamais perdu.** Il est mis de côté pendant la setlist et revient tel quel : modifications non enregistrées, annulations et tête de lecture comprises. Fermer la fenêtre pendant la setlist l'arrête d'abord, puis pose les questions habituelles.
- La setlist ne modifie jamais un `.show`.
- La qualité d'affichage reste celle du projet ouvert pendant tout le concert.
- Pendant la setlist, le reste de l'appli est bloqué, comme en live. Elle ne démarre pas pendant un import ou un recalcul de tempo.
- Le fichier retient le chemin de chaque morceau et son chemin par rapport à la setlist : déplacer le dossier entier ne casse rien.
- Un chemin réseau (`\\serveur\…`) écrit dans une setlist n'est pas ouvert tout seul, sauf si l'utilisateur a choisi un fichier de ce partage pendant la session : ouvrir la setlist de quelqu'un d'autre ne doit pas contacter un serveur inconnu.

## Hors sujet
Setlist en live, annulation dans la liste, caméra « Réalisateur » pendant la lecture (elle viendra avec l'export).

## Choix techniques
- `core/setlist` : modèle, lecture tolérante du fichier et comparaison des appareils, sans dépendance à l'interface.
- `main/setlistFiles.ts` : dialogues, chemins relatifs, garde réseau. L'interface ne lit que des `.show`.
- `setlist/setlistRunner.ts` échange le projet du store sans passer par `loadFrom`, pour ne changer ni l'onglet, ni le nom du fichier ouvert, ni l'état « modifié ».
- `uiStore.setlist` (en cours) entre dans `blockedBy` ; l'onglet « Setlist » n'est pas retenu dans le `.show`.
