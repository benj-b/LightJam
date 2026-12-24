# Idées pour plus tard

Idées proposées en cours de route, hors du plan de la phase 1. On en rediscutera avant de les planifier.

## Déjà fait

- **Genre musical** demandé à l'import, qui pilote couleurs et style de programmation (étape 1).
- **Noms des parties** : le nom suit le type quand on le change, sauf s'il a été écrit à la main ; « Renommer tout d'après les types » (clic droit sur une section) corrige un morceau déjà fait (2026-12-23).
- **Plusieurs instruments par membre** (étape 2).
- **Foule et musiciens selon le genre** : headbang, slams, mosh pit, circle pit, wall of death, lumières, avec un réglage « Foule » par partie (2026-12-21, `superpowers/specs/2026-12-21-foule-genre-design.md`).
- **Sélections multiples** : régler plusieurs blocs ou projecteurs d'un coup ; déplacer, aligner, espacer, dupliquer, supprimer des projecteurs (2026-12-23). Dans la timeline : rectangle de sélection et glisser à plusieurs (2026-12-23). Laissé de côté : dupliquer en miroir.
- **Copies en miroir** : « Dupliquer en miroir » pose les mêmes projecteurs de l'autre côté de la scène, tournés en symétrie, dans les mêmes groupes (2026-12-23). Dans une ligne de projecteur seul, les positions sont inversées, pas les balayages.
- **Les 12 nouveaux effets dans l'éclairage automatique** : une signature par genre, des refrains qui montent (2026-12-21, `superpowers/specs/2026-12-21-eclairage-auto-effets-design.md`).
- **Choisir par morceau les effets de l'éclairage automatique** (2026-12-22, `superpowers/specs/2026-12-22-effets-au-choix-design.md`).
- **Ligne d'un groupe** : un nouveau groupe reçoit sa ligne, éclairée ou vide, et une ligne se régénère seule, sans toucher aux autres (2026-12-23).
- **Copier-coller complet** : points de courbe, blocs d'une fenêtre LightJam à l'autre, éclairage d'une partie entière (2026-12-22, `superpowers/specs/2026-12-22-copier-coller-design.md`).
- **Sauvegarde automatique** : une copie du travail non enregistré est gardée dans le dossier de données de LightJam (`copies/`, un dossier par fenêtre), et proposée au démarrage suivant après un arrêt brutal (2026-12-23). Laissé de côté : la même chose pour les setlists.
- **Fichiers récents et double-clic** : les huit derniers .show ouverts ou enregistrés sont en bas du menu Fichier (`recents.json`, dans le dossier de données), et l'installateur associe les .show à LightJam (2026-12-23). Sous Windows, chaque double-clic ouvre une nouvelle fenêtre ; sur Mac, le fichier s'ouvre dans celle qui est là.
- **Caméra « Mes plans »** dans l'export vidéo, cadrée partie par partie (2026-12-22, `superpowers/specs/2026-12-22-camera-mes-plans-design.md`).
- **Volume et métronome** : curseur de volume en haut, clic sur chaque temps au-dessus de la timeline ; ni l'un ni l'autre ne va dans les vidéos (2026-12-23).
- **Setlists, livraison 1** : liste enregistrable, vérification des appareils, concert enchaîné avec un noir (2026-12-22, `superpowers/specs/2026-12-22-setlist-design.md`).
- **Setlists, livraison 2** : lumière tamisée, couleur du morceau suivant, lumière sur le public, musiciens qui marchent jusqu'à leur place, export du concert en une vidéo (2026-12-22, `superpowers/specs/2026-12-22-setlist-transitions-design.md`). Idées laissées de côté : applaudissements, choix des morceaux à exporter, caméra « Réalisateur » dans l'aperçu.
- **Version Mac** : installateur unique pour puces Apple et Intel, fabriqué par GitHub (2026-12-22, `superpowers/specs/2026-12-22-version-mac-design.md`). Idées laissées de côté : compte développeur Apple (plus d'avertissement à l'installation), mises à jour automatiques.
- **Réglages dans Programmation** : le même panneau de droite que dans Studio (2026-12-23).
- **Projecteur seul** : clic droit sur un projecteur (plan ou 3D), « Programmer », puis « Groupe » (suit le groupe là où sa ligne est vide) ou « Solo » (éteint là où elle est vide ; l'éclairage automatique n'y touche pas) (2026-12-23). Laissé de côté : choisir le projecteur d'un silence dans les réglages de la section.
- **Projecteurs programmés ensemble** : plusieurs projecteurs choisis sur le plan ont une seule ligne, « Groupe » ou « Solo » comme un projecteur seul (2026-12-24).
- **Couleur des sections** : au choix dans la timeline, sinon celle de la liste (2026-12-24).
- **Ambiances mélangées** : jusqu'à trois par morceau, réparties entre ses parties, ou choisies section par section (2026-12-24).
- **Sélection au rectangle partout** : bouton « Sélection » de la timeline, pour partir même d'un bloc ; aussi depuis une piste repliée ou la ligne « Audio » ; clic droit sur une piste repliée pour copier, dupliquer, supprimer (2026-12-24).
- **Lumière sur les musiciens** : les projecteurs de face visent le groupe (le chant d'abord) et le suivent ; des spots sur le chant quand ça chante, sur le soliste choisi (« Qui fait le solo ? ») pendant un solo ; effet « Spot sur un musicien » (2026-12-24). Couleur et effet des spots (fixe, pulsation, clignotement, strobe) au choix par section, variés d'eux-mêmes d'une partie à l'autre (2026-12-24). Laissé de côté : repérer les solos et les passages chantés à l'analyse.
- **Musiciens qui se déplacent** : par section, à leur place, devant, hors de la scène ou à un endroit précis (petit plan) ; le soliste avance tout seul quand une lyre de l'avant peut le suivre. Dans une setlist, entrée au début, sortie à la fin, et au choix entre deux morceaux (2026-12-24). Laissé de côté : plusieurs déplacements dans une même section, caméra qui suit un musicien.
- **Aide** : bouton « Aide » (ou F1), panneau à droite qui reste ouvert pendant qu'on suit les étapes, avec recherche (2026-12-23). Les fiches sont dans `src/renderer/src/ui/help/content.ts` : toute nouveauté de l'appli y ajoute la sienne, et un test vérifie que chaque bouton cité existe.
- **Mesures fausses** : un riff syncopé (rapport 2/3, 3/4, 4/3 ou 3/2) n'est plus pris pour un changement de tempo, et une étiquette de mesure se modifie (double-clic) ou se supprime (clic droit) (2026-12-23).
- **Tempo tapé et grille décalée** : taper le tempo en rythme dans « Corriger le tempo » et les changements de tempo ; décaler mesures, sections et lumières d'un temps, d'un demi-temps ou de 10 ms par rapport au son (2026-12-23).
- **Tempo à l'import** : la fenêtre « Le morceau » propose le tempo trouvé, sa moitié et son double ; au-dessus de 155 BPM, la moitié est cochée d'office (2026-12-23).
- **Couper les blancs** : à l'import, les blancs du début et de la fin sont repérés et coupés, avec deux poignées et une écoute pour ajuster (2026-12-23). Le fichier d'origine reste entier dans le `.show`, avec les deux points de coupe : une version de LightJam qui ne les connaît pas refuse le fichier au lieu de décaler les lumières. À faire : changer la coupe d'un show déjà créé (la fin est simple ; le début décale tout ce qui est programmé).
- **Finitions** : icône LightJam (`build/icon.svg`, dessinée par `npm run icon`), lecture qui reprend seule après une panne de la sortie audio, relance proposée après un plantage, message clair sans 3D (2026-12-22).
- **Sortie DMX** : proposée le 2026-12-22 puis mise de côté, le groupe n'ayant aucun matériel d'éclairage. Piste retenue : boîtier USB de type ENTTEC DMX USB Pro d'abord, réseau (Art-Net) ensuite, fiches de l'Open Fixture Library, projecteurs fixes puis lyres, effets spéciaux jamais envoyés.
