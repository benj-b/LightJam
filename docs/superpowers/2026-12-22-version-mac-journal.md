# LightJam sur Mac : journal

Conception : [specs/2026-12-22-version-mac-design.md](specs/2026-12-22-version-mac-design.md). Plan : [plans/2026-12-22-version-mac.md](plans/2026-12-22-version-mac.md).

## Décisions prises en route
- **Zoom au trackpad :** un geste envoie des dizaines de petits mouvements, et chacun zoomait de 15 %. Le zoom suit maintenant l'ampleur du mouvement. Un cran de molette n'a pas changé ; le trackpad d'un PC en profite aussi.
- **Signature :** ad hoc, sans « hardened runtime » (utile seulement à une appli validée par Apple).
- **Installateur :** toujours dans Applications, par-dessus la version présente.
- **Fabrication :** sur une étiquette `mac-…` ou à la main ; ne publie rien.

## Relecture finale : 1 point important, 6 mineurs
- Important, corrigé : Annuler, Rétablir, Copier et Coller choisis à la souris dans le menu Édition n'agissaient que sur les textes, pas sur le show.
- Mineurs corrigés : morceau manquant qui perdait sa place prévue à l'enregistrement d'une setlist ; menu Fichier resté ouvert après un Ctrl+clic ; textes d'autorisation de macOS ; geste « Maj+glisser » absent de l'aide au cadrage ; essai sur Intel annulé par un échec sur puce Apple.
- Laissé : les tests automatiques ne prouvent pas que ⌘C, ⌘V et ⌘Q passent par le menu (l'outil de test envoie la commande lui-même). À essayer à la main.

## État
- Windows : tests unitaires, tests de l'appli et installateur verts.
- GitHub a débloqué le compte le 22/12 au soir (il était verrouillé pour une histoire de facturation).
- **Mac à puce Apple :** l'installateur se fabrique, s'installe, et tous les tests de l'appli passent sur l'appli installée. Trois échecs au premier essai : deux venaient du test du menu Édition, un d'une durée de son attendue trop juste. L'encodeur AAC du Mac ajoute quelques paquets vides ; un test vérifie maintenant que le son de la vidéo tombe sur ses temps.
- **Version d'essai publiée :** [v1.0.0-mac](https://github.com/benj-b/LightJam/releases/tag/v1.0.0-mac), fabriquée depuis `main` (9c07311).
- **Mac Intel :** l'appli s'installe et démarre. Sa 3D n'a pas pu être essayée : les Mac Intel de GitHub sont des machines virtuelles sans WebGL. Sans 3D, LightJam montre « Une erreur inattendue est survenue », ce qui n'explique rien : un message plus clair serait bienvenu.

## À essayer sur un vrai Mac
Les étapes d'installation du README ; ⌘C, ⌘V et ⌘Q ; la fluidité de la 3D ; le son ; l'export vidéo ; une setlist venue de Windows.
