# Setlists, seconde moitié : conception

**Accord de l'utilisateur (2026-12-22) :** la proposition des setlists, approche 1, en deux livraisons ; « Go » pour cette seconde moitié. Suite de `2026-12-22-setlist-design.md`.

## But
Entre deux morceaux, la salle vit (lumière, musiciens qui changent de place), et le concert entier devient une seule vidéo.

## Approches
1. **Un entracte calculé dans la 3D, à partir de l'heure (choisie)** : l'aperçu et la vidéo passent par le même calcul, donc montrent la même chose.
2. Un voile posé sur l'image (l'actuel) : invisible dans la vidéo, et ne sait faire que du noir.
3. Un programme de lumière fabriqué entre les morceaux : il faudrait une piste par projecteur, et les musiciens ne marcheraient toujours pas.

## Ce qu'on voit
**Quatre transitions au choix, de 1 à 60 s chacune :**
- **Noir** : comme aujourd'hui.
- **Lumière tamisée** : le kit passe en 0,8 s à une lueur chaude et basse.
- **Couleur du morceau suivant** : le kit prend sa couleur principale, à mi-puissance.
- **Lumière sur le public** : la salle s'éclaire, la scène reste tamisée.

Au premier temps du morceau suivant, son éclairage prend la place en 0,25 s.

**La scène entre deux morceaux :** personne ne joue. Les musiciens tiennent leur instrument, le public se balance doucement. Les effets spéciaux du dernier temps finissent leur course.

**Le changement de scène se fait dans le noir.** Si le décor, les projecteurs, les places ou l'allure des musiciens changent, une lumière allumée passe par un noir bref (0,4 s pour descendre, 0,4 s pour remonter). Si rien ne change, la lumière ne bouge pas.

**Les musiciens marchent** de leur place à la suivante dès que la lumière revient, à 1,3 m/s, plus vite si la transition est courte. Ils contournent les autres places et se tournent vers la salle en arrivant. Le matériel posé au sol est déjà à sa nouvelle place. Un musicien est reconnu par son identifiant (« Nouveau morceau avec la même scène… »), sinon par son nom et son instrument. Si le temps ne suffit pas (plus de 3 m/s), ils sont déjà en place quand la lumière revient. Un musicien qui finit à son second instrument repart de là. La liste dit qui change de place.

**Exporter le concert… :** les réglages de l'onglet « Rendu » (format, résolution, images par seconde, caméra), un fichier, l'avancement, Annuler.
- Tous les morceaux lisibles, de bout en bout, avec leur son ; un silence pendant les transitions. Les autres sont passés, et c'est dit à la fin.
- « Réalisateur » et « Mes plans » passent en plan large pendant une transition éclairée.
- Après le dernier morceau, l'image s'éteint en 0,8 s.

## Règles
- Le projet ouvert revient tel quel après l'export, une erreur, une annulation ou la fermeture de la fenêtre.
- Un seul morceau décodé à la fois : la durée du concert ne compte pas dans la mémoire.
- Le résultat ne dépend que de l'heure dans la vidéo, jamais de la vitesse de la machine.
- Une setlist de la première version s'ouvre telle quelle. La première version lit les nouvelles et y met du noir.

## Hors sujet
Entrées et sorties par les coulisses, musicien qui porte son matériel, applaudissements, sons d'ambiance, choix de morceaux à exporter, caméra « Réalisateur » dans l'aperçu.

## Choix techniques
- `core/setlist/interlude.ts` : `Interlude` (des instants : début du noir, changement de scène, départ) et `interludeLight(interlude, now)` → `{dark, wait, idle}`, fonction pure.
- `core/setlist/walk.ts` : qui marche, par où, et où il en est à une heure donnée.
- `setlist/stageInterlude.ts` : l'entracte en cours et son horloge, lus par la 3D. En lecture l'horloge est celle de l'appli, à l'export celle de la vidéo.
- Le noir devient un rectangle dessiné en dernier dans la scène ; le voile CSS disparaît.
- `renderVideo` et `renderConcert` partagent la même boucle (fichier, annulation, erreurs, avancement).
- L'export prête le store du projet morceau par morceau, sans toucher au son du projet ouvert : le lecteur audio n'a rien à recharger.
