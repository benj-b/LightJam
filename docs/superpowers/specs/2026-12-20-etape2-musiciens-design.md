# Étape 2, chantier 2 — apparence des musiciens, « Chante aussi », second instrument, guitares variées

Conception courte, approuvée dans la conversation du 2026-12-20 (« C'est pas mal ! », puis « Ok » sur les trois points).

## Pourquoi

Tous les musiciens ont aujourd'hui la même silhouette, sans cheveux ni barbe ; seule la couleur du haut change (tirée d'après l'identifiant, non modifiable). Tous les guitaristes ont la même guitare. Chaque membre n'a qu'un instrument : impossible de montrer une chanteuse au piano, ni l'utilisateur lui-même, guitariste qui passe au piano sur un morceau. L'utilisateur veut reconnaître son groupe sur scène et varier l'image.

## Objectifs

1. **Apparence** réglable par musicien : silhouette, cheveux, couleur des cheveux, barbe, peau, couleur du haut et du bas, modèle et finition de la guitare / de la basse.
2. **« Chante aussi »** : un membre qui n'est pas « Chant » peut chanter ; un micro est placé pour lui. L'éclairage automatique en tient compte.
3. **Second instrument** posé à côté du membre (guitare, basse ou clavier), qui le suit quand on le déplace ou le tourne.
4. **Guitares et basses variées**, tirées au hasard à la création, réglables ensuite.

## Hors sujet

- Choisir, partie par partie, lequel des deux instruments le membre joue (vient avec le chantier « animations des instruments »). Ici le personnage joue toujours de son instrument principal ; le second est posé à côté.
- Plus de deux instruments ; batterie en second instrument.
- Visages détaillés, vêtements à motifs, accessoires (casquettes, lunettes).
- Les idées de foule (déjà notées pour plus tard).

## Approches envisagées

1. **Une case « Chante aussi » + un champ « Second instrument » + une apparence par membre** (retenue). Couvre la chanteuse au piano (« Clavier » + « Chante aussi »), les chœurs (guitariste ou batteur avec un micro) et le guitariste qui passe au piano (« Guitare » + second « Clavier »), avec deux champs simples.
2. **Liste libre d'instruments par membre.** Plus générale, mais il faudrait décider partout lequel est « le » principal (pose, mains, éclairage), et le chant mélangé aux instruments rend la douche ambiguë. Plus lourd pour un cas rare.
3. **Ne rien faire pour le second instrument.** Écarté : c'est le cas de l'utilisateur dans son propre groupe.

## Modèle

Format de fichier **v3** (migration depuis v2, sans perte).

```
Member {
  id, name, instrument, position, rotationY,          // inchangés
  sings: boolean,                                       // « Chante aussi » ; sans effet si instrument = 'chant'
  second: { instrument: 'guitare' | 'basse' | 'clavier'; side: 'gauche' | 'droite' } | null,
  look: MemberLook
}
MemberLook {
  body: 'homme' | 'femme',
  hair: 'rase' | 'court' | 'mi-long' | 'long' | 'queue',
  hairColor: 'noir' | 'brun' | 'chatain' | 'blond' | 'roux' | 'gris',
  beard: 'aucune' | 'moustache' | 'courte' | 'longue',
  skin: 1 | 2 | 3 | 4 | 5,                              // de très claire à très foncée
  top: string, bottom: string,                          // couleurs #rrggbb prises dans des palettes fixes
  guitar: { shape: 'strat' | 'lespaul' | 'sg' | 'explorer'; finish: Finish },
  bass:   { shape: 'precision' | 'thunderbird';         finish: Finish }
}
Finish = 'sunburst' | 'noir' | 'blanc' | 'rouge' | 'naturel' | 'bleu'
```

- `guitar` sert à toute guitare du membre (principale ou seconde), `bass` à toute basse : un membre garde la même guitare s'il change d'instrument.
- Le second instrument ne peut pas être l'instrument principal ; changer l'instrument principal vers celui du second retire le second.
- **Migration v2 → v3** : `sings: false`, `second: null`, apparence déduite de l'identifiant (stable) ; le haut reprend la couleur actuelle (`CLOTHES[hash % 6]`), le bas la couleur actuelle du pantalon (`#1b1e26`). Une apparence invalide dans un fichier est remplacée champ par champ par cette apparence déduite (pas une erreur « fichier corrompu »).
- **Nouveau membre** : apparence tirée au hasard (une seule fois, puis enregistrée). Si un morceau est chargé et que son genre est metal, le tirage favorise les formes Explorer et SG et la finition noire (au moins une chance sur deux).

## Rendu 3D

- Style actuel conservé : personnages stylisés, facettes plates (« low-poly »), lisibles depuis la caméra « Face » d'un club.
- **Silhouette** : « femme » = épaules plus étroites, hanches plus larges, poitrine ; « homme » = la silhouette actuelle.
- **Cheveux** : rasé (calotte très fine), court, mi-long (jusqu'au cou), long (sur les épaules), queue de cheval. Les cheveux suivent la tête (hochements).
- **Barbe** : moustache, courte, longue (couvre le menton).
- **Peau** : 5 teintes ; **haut** et **bas** aux couleurs choisies.
- **Guitares** : 4 formes de corps reconnaissables (Strat, Les Paul, SG, Explorer) et 2 basses (Precision, Thunderbird), 6 finitions (« sunburst » = dégradé ou deux tons du centre vers le bord).
- **Micro « Chante aussi »** : pied de micro devant la bouche pour un membre debout (guitare, basse, autre) ; pied à perche venant de côté pour le clavier et la batterie, sans traverser l'instrument.
- **Second instrument** : posé à environ 0,9 m sur le côté choisi (gauche / droite du musicien), légèrement tourné vers lui ; clavier sur son stand, guitare ou basse sur un stand au sol. Il fait partie du personnage : il bouge et tourne avec lui ; cliquer dessus sélectionne le membre.

## Interface

Panneau de droite d'un musicien, sous « Instrument » :
- case **« Chante aussi »** (cachée si l'instrument est « Chant ») ;
- **« Second instrument »** : Aucun, Guitare, Basse, Clavier (sans l'instrument principal) ; si choisi, **« Côté »** : Gauche, Droite.

Nouvelle rubrique **« Apparence »** :
- Silhouette (Homme, Femme), Cheveux (Rasés, Courts, Mi-longs, Longs, Queue de cheval), Couleur des cheveux (6 pastilles), Barbe (Aucune, Moustache, Courte, Longue), Peau (5 pastilles), Haut (8 pastilles), Bas (6 pastilles) ;
- Guitare : Modèle (Strat, Les Paul, SG, Explorer) + Finition (6), affiché seulement si le membre a une guitare ; Basse : Modèle (Precision, Thunderbird) + Finition, seulement s'il a une basse ;
- bouton **« Tirer au hasard »** (nouvelle apparence complète, même règle metal).
- Chaque changement = une entrée d'annulation.

Ailleurs : le plan 2D et la liste du groupe montrent les deux instruments (« Gt+Cl ») et un petit repère quand le membre chante.

## Éclairage automatique

- La douche (silence) vise le membre « Chant » ; à défaut, le premier membre qui « chante aussi ».
- Les lyres du solo visent le premier membre « Guitare » ; à défaut, le premier membre dont le second instrument est une guitare.

## Laissé au développeur

- La géométrie exacte des corps, cheveux, barbes, guitares et micros, et les teintes exactes des palettes (sobres, lisibles sous les projecteurs colorés).
- La forme du tirage au hasard (une graine aléatoire, puis un générateur déterministe).
