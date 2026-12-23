# LightJam

Un simulateur de lumières de scène pour groupes de musique : tu poses ta scène, tes musiciens et tes projecteurs, tu importes un morceau, et LightJam propose un éclairage que tu peux retoucher, voir en 3D, exporter en vidéo ou enchaîner en concert.

Tout se passe sur ton ordinateur : rien n'est envoyé sur internet.

## Installer sur Mac

Il faut macOS 13 (Ventura) ou plus récent. Pour le savoir : menu  > **À propos de ce Mac**.

1. Dans [les versions publiées](https://github.com/benj-b/LightJam/releases), télécharge le fichier `LightJam-…-mac.pkg`.
2. Ouvre-le. macOS le bloque, parce que LightJam n'est pas enregistré chez Apple : clique sur **Terminé** (surtout pas sur « Placer dans la corbeille »).
3. Va dans **Réglages Système > Confidentialité et sécurité**, descends jusqu'à **Sécurité** et clique sur **Ouvrir quand même**. Ce bouton reste affiché environ une heure après l'étape 2.
4. Confirme avec ton mot de passe, puis suis l'installateur. LightJam arrive dans **Applications**.

Si macOS bloque aussi LightJam à sa première ouverture, refais l'étape 3. Pour une nouvelle version, recommence depuis le début : elle remplace l'ancienne, et tes fichiers ne bougent pas.

Pour désinstaller : mets LightJam à la corbeille depuis **Applications**.

## Installer sur Windows

Ouvre `lightjam-…-setup.exe`. Si Windows affiche « Windows a protégé votre ordinateur », clique sur **Informations complémentaires**, puis sur **Exécuter quand même**.

L'installateur demande si LightJam est pour toi seul ou pour tous les comptes du PC, puis dans quel dossier l'installer : **Parcourir** permet de choisir un autre disque. Il crée un dossier `lightjam` à cet endroit. Pour une nouvelle version, il propose le même dossier. La mise à jour et la désinstallation n'effacent que LightJam, pas les morceaux que tu aurais rangés à côté.

## Développer

Il faut Node.js 22 ou plus récent.

```bash
npm install
npm run dev         # lancer l'appli
npm test            # tests unitaires
npm run build:win   # installateur Windows, dans dist/
npm run test:e2e    # tests de l'appli, après un build
```

L'installateur Mac ne se fabrique que sur un Mac (`npm run build:mac`). GitHub s'en charge quand on pousse une étiquette `mac-…` : voir [mac.yml](.github/workflows/mac.yml).
