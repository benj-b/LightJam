# Étape 2, chantier 4 — effets spéciaux (pyrotechnie)

Conception courte, approuvée dans la conversation du 2026-12-21 (« ok go », avec la demande de décider à quels kits appartiennent les artifices et comment l'éclairage automatique s'en sert).

## Pourquoi

Un concert de rock ou de metal se joue aussi avec des flammes, des étincelles, du CO₂ et des confettis. L'utilisateur veut les voir dans la simulation, placés comme les projecteurs, utilisés par l'éclairage automatique et retouchables dans la timeline.

## Objectifs

1. Quatre appareils d'effets spéciaux : **Flammes**, **Étincelles froides**, **CO₂**, **Canon à confettis**.
2. Ils se placent, se déplacent, se sélectionnent, s'annulent, s'enregistrent et ont une adresse DMX comme les autres appareils.
3. Une ligne **« Tir »** dans la timeline : un bloc = un tir.
4. Un rendu 3D crédible et déterministe (une pause ou un retour en arrière montre exactement la même image).
5. Les kits en contiennent selon leur niveau et le lieu ; l'éclairage automatique s'en sert.

## Hors sujet

Son des effets, fumée lourde au sol, envoi DMX réel (mode live), règles de sécurité réelles (distances, autorisations), recharge des canons.

## Approches envisagées

1. **Les effets spéciaux sont des appareils** (retenue) : nouveaux types dans la bibliothèque, une nouvelle ligne de paramètre « Tir » et un effet « Tir » dans le moteur d'effets existant. Tout le reste (placement, undo, fichier, groupes, timeline, adresse DMX, génération par section) est réutilisé.
2. **Un système à part** (liste de déclenchements par morceau) : deuxième timeline, deuxième format, deuxième sélection, pour le même résultat.
3. **Automatique seulement** (pas d'édition) : l'utilisateur ne pourrait ni retirer ni déplacer un tir.

## Comportement

### Appareils (bibliothèque, rubrique « Effets spéciaux »)

| Type | Libellé | Ce qu'on voit | Réglages du tir |
|---|---|---|---|
| `flammes` | Flammes | Jet de flamme vertical, orange-jaune, qui éclaire la scène autour de lui (lumière orange qui vacille) pendant le tir. | Hauteur 2 à 4 m (défaut 3) |
| `etincelles` | Étincelles froides | Fontaine verticale d'étincelles blanc-doré qui retombent ; légère lueur. | Hauteur 1 à 4 m (défaut 3) |
| `co2` | CO₂ | Jet blanc vertical qui s'élargit en nuage et se dissipe en 2 s après la fin du tir ; les faisceaux qui le traversent le colorent. | — |
| `confettis` | Canon à confettis | Une salve au début du tir, vers le haut et un peu vers le public ; les confettis retombent en tournoyant sur l'avant-scène et les premiers rangs pendant environ 8 s, puis disparaissent. | Couleurs : « Couleur du morceau » (couleur principale et blanc, défaut) ou « Multicolore » |

- Ils sont au sol (pas au pont), tirent vers le haut ; leur orientation n'est pas réglable (le champ « Orientation » ne s'affiche pas pour eux).
- Le réglage de qualité réduit le nombre de particules (basse : environ un quart de la haute).
- Chaque type a un rôle « Effet spécial » et un mode DMX (Flammes : sécurité + tir ; Étincelles : tir + hauteur ; CO₂ : tir ; Confettis : tir).

### Ligne « Tir » et effet « Tir »

- Une seule ligne de paramètre pour ces appareils : « Tir ». Les autres appareils n'ont pas cette ligne.
- Un seul effet : « Tir ». Un bloc dure la durée du tir (flammes, étincelles, CO₂) ; pour les confettis, seul le début compte (une salve).
- Réglages du bloc : la hauteur ou les couleurs ci-dessus, et **« Ensemble » / « En alternance »** : sur un groupe, « En alternance » fait tirer les appareils l'un après l'autre, un par temps ressenti (de gauche à droite puis on recommence), chacun pendant un demi-temps.
- Le tir suit la timeline comme les autres effets : à l'arrêt, la scène montre l'état exact du moment (une flamme en cours, des confettis à mi-chute…).

### Kits

| Kit | Ajouts |
|---|---|
| Débutant | aucun effet spécial |
| Intermédiaire | 2 Étincelles froides au nez de scène |
| Pro | 2 Étincelles froides, 2 CO₂, 1 Canon à confettis (centre) et 2 Flammes au nez de scène — **pas de Flammes si le lieu est un club** |

Chaque type forme un groupe, comme les autres appareils des kits. Les projets existants ne changent pas tant qu'on ne réinstalle pas un kit.

### Éclairage automatique

Il ne se sert que des effets spéciaux présents sur la scène. Jamais dans une partie d'énergie basse, sans tempo ou en silence. « Dernier refrain » = la dernière suite de parties « Refrain » qui se touchent (un refrain coupé en deux compte une fois).

| Effet | Quand | Genres | Humeurs |
|---|---|---|---|
| Flammes | Tir « Ensemble » d'1 temps au premier temps de chaque refrain d'énergie haute ; dans le dernier refrain, en plus, « En alternance » sur ses 2 dernières mesures. | metal, rock, hip-hop : tout ; pop, électro, autre : seulement le premier temps du dernier refrain ; jazz, folk : jamais. | jamais en sombre, mélancolique, planant, romantique |
| CO₂ | Tir de 2 temps au premier temps d'un refrain qui suit un breakdown ou un pré-refrain (énergie moyenne ou haute). | électro, pop, hip-hop : chaque fois ; metal, rock, autre : seulement la dernière fois ; jazz, folk : jamais. | jamais en sombre, mélancolique, planant, romantique |
| Étincelles | 4 dernières mesures d'un solo ; 4 dernières mesures du dernier refrain ; 4 premières mesures d'une outro d'énergie haute. | tous ; jazz et folk : seulement le dernier refrain. | en sombre, mélancolique, planant, romantique : seulement le dernier refrain |
| Confettis | Une seule fois par morceau : salve au premier temps du dernier refrain (sans refrain : au premier temps de l'outro ; sans les deux : aucun). | tous | toutes |

- Les tirs tombent sur des temps (ressentis) de la grille.
- Régénérer une seule partie donne les mêmes tirs pour cette partie que la génération complète (la règle « une seule fois » reste vraie).

## Laissé au développeur

- Les formes exactes des particules et des flammes, leurs couleurs fines, les vitesses, pourvu que : flammes jusqu'à la hauteur réglée, étincelles qui montent à la hauteur réglée et retombent, CO₂ qui s'élargit et se dissipe en 2 s, confettis ~8 s.
- La technique de rendu (particules calculées à partir du temps écoulé depuis le tir, sur la carte graphique de préférence), tant que tout reste déterministe et fluide.
- L'apparence des boîtiers au sol.
