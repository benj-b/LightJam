# Live au tempo du Quad Cortex — conception

Date : 2026-12-21. Validé en conversation : la timeline de LightJam reste la référence, le tempo du Quad Cortex la fait avancer, et on commence par un écran de test MIDI.

## Pourquoi

En concert, le groupe joue à un tempo assez libre, posé au pied sur le Quad Cortex et qui bouge légèrement. Les lumières doivent suivre la structure du morceau (timeline) à ce tempo-là, sans personne à la console. Les presets du Quad Cortex changent selon les moments, pas à chaque partie : ils ne disent pas où on en est.

## Approches étudiées

1. **Le tempo du Quad Cortex fait avancer la timeline** (choisie par l'utilisateur) : la structure reste exacte, rien de plus à faire au pied que lancer et, si besoin, recaler.
2. Les changements de preset recalent la timeline : plus de préparation, un preset revient plusieurs fois. Mis de côté, possible plus tard.
3. Une pédale « partie suivante » : sûr, mais un appui à chaque partie.
4. Déroulé fixe : se décale dès que le tempo bouge.

## Le live visé (chantier suivant, pas celui-ci)

- Une pédale lance la timeline sur le premier temps ; une autre la recale sur le début de partie le plus proche.
- Chaque temps reçu avance la timeline d'un temps. Le son importé ne joue pas.
- Signal coupé : on continue au dernier tempo reçu.
- Partie « Sans tempo » : on attend l'appui pour passer à la suite.
- Le clavier double les pédales.
- Ensuite : setlists, puis sortie DMX.

## Ce chantier : l'écran de test MIDI

On ne sait pas encore ce que le Quad Cortex envoie vraiment : son horloge suit-elle le tempo tapé au pied ? est-elle stable ? envoie-t-il Départ / Arrêt ? Windows le voit-il sans pilote ? L'écran répond à ces questions sur la machine de l'utilisateur.

L'onglet et l'étape « Live » s'ouvrent, avec ou sans morceau. À gauche, la marche à suivre et les appareils ; à droite, les messages.

- **Appareils** : chaque entrée MIDI, branchée ou débranchée, écoutée d'office. Windows ne montre pas un appareil verrouillé par un autre logiciel : l'écran dit quoi faire s'il manque.
- **Tempo reçu**, par appareil : BPM (mesuré sur les deux derniers temps), tempos tenus le plus bas et le plus haut, irrégularité en millisecondes, signaux perdus, coupures. Un signal irrégulier s'affiche comme irrégulier : les temps reçus ne sont jamais corrigés. Sans signal depuis une demi-seconde : « Signal coupé », le dernier tempo reste affiché.
- **Messages** : heure, appareil, phrase lisible (« Changement de preset 12, canal 1 », « Commande 43 = 127, canal 1 »), octets bruts. Les signaux d'horloge ne sont pas listés, mais un changement de tempo installé l'est. Une pédale d'expression balayée tient sur une ligne. 500 lignes au plus.
- **Copier le relevé** : tout en texte, à coller dans la conversation. **Effacer** : repart de zéro.
- Le relevé survit à un changement d'onglet ; l'écoute s'arrête quand on quitte l'onglet.

## Limites

- Écoute seulement : LightJam n'envoie rien et ne demande pas l'accès aux messages système exclusifs.
- Rien n'est enregistré dans le fichier `.show`. L'appli reste hors ligne.
- Les lumières ne réagissent pas encore au MIDI.
