# LightJam sur Mac : conception

**But :** un membre du groupe sous Mac installe LightJam depuis un lien et l'essaie. Il a les mêmes fonctions que sous Windows.

## Approches
1. **GitHub fabrique l'installateur, sans compte Apple** (choisie le 2026-12-22). macOS demande une autorisation à la première ouverture.
2. Pareil avec un compte développeur Apple (environ 99 $ par an) : plus d'avertissement. S'ajoute plus tard sans rien refaire.
3. Fabriquer sur le Mac du collègue : trop de manipulations à chaque version.

## Décidé avec l'utilisateur
- Un vrai installateur, dans une release GitHub ; il envoie le lien.
- Le dépôt deviendra public, par l'utilisateur lui-même. La release est donc dans ce dépôt.

## Ce qui est livré
- **Un seul `.pkg`**, pour les puces Apple et Intel, qui installe dans Applications. macOS 13 ou plus récent (limite d'Electron 44).
- **Raccourcis :** ⌘ dans les textes et les infobulles. Ctrl+clic est le clic droit du Mac : il ouvre le menu, sans sélectionner ni déplacer.
- **Menu Mac :** À propos, Masquer, Quitter ; Édition (sans lui, copier-coller ne marche pas dans les champs) ; Fenêtre. En français.
- **Fermer la fenêtre quitte l'appli**, avec la question d'enregistrement, comme sous Windows.
- **Setlists d'un système à l'autre :** les morceaux rangés à côté ou dans un sous-dossier sont retrouvés, accents compris. Une setlist déjà enregistrée sous Windows aussi.
- **Fabrication :** sur une étiquette `mac-*`, un Mac de GitHub lance les tests, fabrique l'installateur, l'installe, et rejoue les tests de l'appli sur l'appli installée. Un Mac Intel vérifie qu'elle s'ouvre.

## Règles
- La version Windows ne change pas.
- L'appli reste hors ligne. Aucun morceau protégé dans le dépôt ni dans les tests.

## Hors sujet
Compte Apple, mises à jour automatiques, Mac App Store, ouverture d'un `.show` par double-clic, nouvelle icône, barre tactile.
