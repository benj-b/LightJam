# Écran Live — conception

Date : 2026-12-22. Validé en conversation après le relevé MIDI du Quad Cortex. Suite de `2026-12-21-live-design.md`.

## Ce que le relevé a montré

Horloge propre (0,3 ms d'irrégularité, rien de perdu en deux minutes). Un tap raté a donné 240 puis 231 BPM pendant une douzaine de secondes. Aucun message de footswitch reçu : il faut pouvoir tout faire sans.

## Approches étudiées

1. **Avancer au tempo reçu, une fois stable** (choisie) : la position avance au rythme du dernier tempo tenu. Un tap raté, un signal perdu ou une micro-coupure ne la font pas sauter ; sur un tempo tenu, un temps reçu vaut exactement un temps de timeline.
2. Compter chaque signal reçu : même résultat quand tout va bien, mais un tap raté fait filer les lumières avant qu'on sache qu'il est raté.

## Comportement

- **Départ** (barre d'espace, bouton, footswitch) : le morceau part au début de la première partie qui n'est pas un silence, sur l'appui. Le son importé ne joue pas.
- **Tempo suivi** : celui du premier appareil MIDI qui envoie une horloge. Double ou moitié du tempo prévu à cet endroit : ramené au bon. À plus de 20 % du tempo prévu : ignoré.
- **Sans tempo utilisable** (ignoré, instable, coupé) : on garde l'écart habituel des 16 derniers temps joués avec la timeline (ex. 3 % plus vite), sans compter un tempo seulement traversé pendant un tap. Avant tout tempo reçu : le tempo de la timeline.
- **Recaler** (Entrée, bouton, footswitch) : va au début de partie le plus proche, affiché d'avance. En partie « Sans tempo » : passe à la suivante.
- **Partie « Sans tempo »** : elle se déroule puis attend sur sa dernière image ; Départ ou Recaler passe à la suite, à tout moment.
- **Fin** : les lumières restent sur la dernière image. Départ relance du début. **Arrêter** (Échap, bouton) revient au début.
- **Footswitchs** : « Apprendre », puis un appui. Retenus dans l'appli, pas dans le `.show`. Preset, commande ou note. Une pédale qui envoie 127 puis 0 compte pour un appui, qu'elle alterne à chaque appui ou qu'elle se relâche, même gardée enfoncée : l'appui fait pour l'apprendre dit de quelle sorte elle est. Un second appui en moins d'une seconde ne compte pas. Une seule pédale peut servir aux deux actions.
- **Pendant un morceau** : onglets, fichiers, lecture et raccourcis sont bloqués ; l'écran ne se met pas en veille tant que l'onglet Live est ouvert. La qualité se règle dans les autres onglets (sa liste garderait la barre d'espace).
- **Écran** : la 3D en grand ; dessous, lisibles de loin, la partie en cours, la suivante et dans combien de mesures, le tempo suivi et l'état du signal. À droite, les commandes et les footswitchs. L'onglet garde le test MIDI à côté.

## Hors sujet ici

Setlists, sortie DMX, recalage par changement de preset, passer une partie à la main.
