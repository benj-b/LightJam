# Idées pour plus tard

Idées proposées en cours de route, hors du plan de la phase 1. On en rediscutera avant de les planifier.

## Genre musical (2026-12-19)

- À l'import d'un audio, demander aussi le **genre** du morceau, en plus de reprise/compo et de l'ambiance. Le genre pourrait influer sur les couleurs (palette) et sur le style de programmation par défaut.

## Comportements de la foule et des musiciens selon le genre (2026-12-19)

- **Rock / métal :** les musiciens et la foule font du **headbang** ; des **slams** (crowd surfing) dans la foule.
- **Breakdown :** si l'analyse détecte un silence (ou une forte baisse) suivi d'un moment très fort, le marquer comme breakdown. Dans le rendu vidéo, la foule pourrait alors faire un **mosh pit**, un **circle pit** ou un **wall of death** (la foule s'écarte en deux, puis se rentre dedans au moment fort).
- **Morceau lent :** la foule agite des **lumières** (briquets / téléphones) en faisant des **vagues**.

Points à creuser plus tard :
- la détection du breakdown (silence ou creux d'énergie, puis pic) s'appuie sur l'énergie par temps déjà calculée par l'analyse ;
- les mouvements de foule collectifs (pits, wall of death) demandent une animation de groupe (trajectoires), pas seulement des poses individuelles ;
- les lumières agitées par la foule ajoutent de petites sources lumineuses : à limiter selon la qualité.
