# Étape 1 — Analyse et programmation plus fines : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** dans LightJam, la phase 1 étant terminée, on ajoute :
- l'import de tous les formats audio courants ;
- un tempo réglable par section, et la détection automatique des changements de tempo et des demi-tempos ;
- une détection de structure fondée sur les répétitions, avec des sections typées ;
- le genre et la couleur principale ;
- une programmation par défaut qui varie selon le type de partie et à l'intérieur de chaque partie.

**Architecture :**
- On garde l'architecture de la phase 1 : le métier pur dans `src/renderer/src/core/`, testé dans Node ; deux stores zustand ; l'interface React ; l'analyse dans un Web Worker.
- Le décodage audio passe par `decodeAudioData` sur le fil principal du renderer, puis le mono est transféré au worker.
- Le schéma du fichier passe en version 2, avec une migration depuis la version 1.

**Tech Stack :** identique à la phase 1 (electron-vite, React, TypeScript, three / R3F, zustand, fflate, fft.js, vitest, Playwright). Aucune nouvelle dépendance.

**Spec :**
- `docs/superpowers/specs/2026-12-19-etape1-analyse-programmation-design.md`. C'est l'autorité de ce plan, sa section 9 comprise (les précisions).
- Pour tout ce qu'elle ne change pas : `docs/superpowers/specs/2026-12-18-simulateur-lumiere-design.md`.

## Global Constraints

**Reprises de la phase 1, toujours valables :**
- 100 % hors ligne.
- Windows d'abord, sans rien qui empêche une version Mac.
- Textes d'interface en français ; code et commentaires en anglais.
- Dépendances sous licence permissive uniquement.
- Fichier `.show` = zip contenant `project.json` et `audio/<nom d'origine>`.
- Un projet = un morceau.
- Toute position dans la programmation et les sections est en `Beat`. Seule `BeatGrid.beatTimes` contient des secondes.
- Messages de commit terminés par la ligne `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Nouvelles contraintes :**
- **`schemaVersion: 2`.** Un fichier v1 s'ouvre sans perte, grâce à la migration v1 → v2.
- **Formats audio acceptés :** extensions `wav`, `mp3`, `flac`, `m4a`, `aac`, `ogg`, `oga`, `opus`, `webm`. Le fichier d'origine est stocké tel quel, sans réencodage.
- **Fichier audio illisible :** message exact « Format audio non pris en charge ou fichier abîmé ». Le projet reste intact.
- **Une seule source de décodage :** l'analyse, la forme d'onde, « Corriger le tempo » et le recalage d'une section utilisent tous le même décodage (`decodeAudioData`), pour que les temps de l'analyse et de la lecture coïncident.
- **Tempo d'une section :** bornes 30 à 300 BPM, comme « Corriger le tempo ».
  - ×½ et ×2 sont un tempo **ressenti** (`TempoMarker.kind = 'feel'`), qui ne modifie pas la grille.
  - Toute autre valeur re-suit les temps de la section (`kind = 'tempo'`). Tout ce qui est placé en temps reste attaché à son instant en secondes.
  - Une modification = une seule entrée d'annulation.
- **Types de section :** `intro | couplet | pre-refrain | refrain | pont | breakdown | solo | silence | outro | autre`. Libellés : Intro, Couplet, Pré-refrain, Refrain, Pont, Breakdown, Solo, Silence, Outro, Autre.
- **Genres :** identifiants `metal | rock | pop | electro | hiphop | jazz | folk | autre`. Libellés : « Métal / Metalcore », « Rock / Punk », « Pop », « Électro », « Hip-hop / R&B », « Jazz / Blues / Soul », « Folk / Acoustique », « Autre ».
- **Couleur principale :**
  - elle est proposée par `suggestedMainColor(genre, mood)` ;
  - `mainColorCustom: true` dès que l'utilisateur la change ;
  - « Revenir à la couleur proposée » la remet en suivi automatique.
- **Programmation reproductible :** même projet et même `programSeed` donnent la même programmation. « Autre variante » change la graine.
- **Morceaux de référence (droits d'auteur) :**
  - Ils sont dans `.superpowers/morceaux-test/` (*Choke* et *To the Hellfire*, avec `reference.json`), un dossier ignoré par git. Ils ne doivent jamais être versionnés, copiés dans `tests/` ni décrits dans un fichier versionné au-delà de leur nom.
  - Les tests versionnés utilisent uniquement des signaux synthétiques.

## Review Focus

1. **Un MP3 ou un M4A** a un décalage d'encodeur. Les temps détectés et la lecture doivent rester calés : clic de grille sur la frappe à ±25 ms près. Garanti parce que l'analyse et la lecture partagent `decodeAudioData`. Test : Task 1 (le même mono décodé sert à l'analyse et à la forme d'onde ; un fichier Opus généré dans l'e2e).
2. **Modifier le tempo d'une section qui contient des clips et des images-clés retouchés à la main :** ils restent au même instant en secondes, ceux d'après aussi, et un seul Ctrl+Z restaure tout. Test : Task 3 (`retimeProject`) et Task 4 (action du store et annulation).
3. **Ouvrir un `.show` v1 de la phase 1 puis l'enregistrer :** il devient v2 sans rien perdre. Un genre, un type ou un marqueur inconnu dans un fichier prend sa valeur par défaut au lieu de planter. Test : Task 2.
4. **Un morceau sans répétitions, très court (moins de 16 mesures) ou presque silencieux :** la structure reste valide. Les sections couvrent de 0 à la fin, sans trou ni chevauchement, et chaque section dure au moins 1 mesure. Test : Task 6.
5. **Une section `free` (sans tempo) ou un morceau à métrique non 4/4 :** la détection de demi-tempo et les variations par phrase respectent la métrique et ignorent les sections libres. Test : Task 5 et Task 8.

---

### Task 1 : Tous les formats audio

**Files :**
- Create : `src/renderer/src/audio/decode.ts`
- Modify : `audio/importSong.ts`, `audio/peaks.ts`, `ui/timeline/tempoFix.ts`, `ui/useWindowDrop.ts`, `src/main/index.ts` (filtre de la boîte de dialogue `audio:pick`), `src/renderer/src/App.tsx` (message d'erreur).
- Test : `tests/audio/decode.test.ts`, `tests/e2e/app.spec.ts`

**Interfaces :**
- Produces :
  - `AUDIO_EXTENSIONS: readonly string[]` ;
  - `isAudioFileName(name: string): boolean`, insensible à la casse ;
  - `decodeAudioFile(bytes: Uint8Array, ctx?: { decodeAudioData(b: ArrayBuffer): Promise<AudioBuffer> }): Promise<MonoAudio>`. Elle décode une copie des octets, mixe tous les canaux en mono par moyenne et renvoie `{ samples, sampleRate }`. En cas d'échec, elle lève `Error('Format audio non pris en charge ou fichier abîmé')`.
  - `decodedMono(audio: { bytes: Uint8Array }): Promise<MonoAudio>` : cache (`WeakMap` sur l'objet audio). Chaque appel renvoie une **copie** des échantillons, que l'appelant peut transférer au worker.
- Consumes : `MonoAudio` (`core/analysis/wav.ts`), `importSong`, `peaksFor`, `correctTempo`.

- [ ] **Step 1 : tests** (contexte audio factice injecté) :
  - un buffer stéréo [L, R] donne bien le mono (L+R)/2 ;
  - un rejet du décodeur donne le message exact ;
  - deux appels à `decodedMono` sur le même objet n'appellent le décodeur qu'une fois, et renvoient des tableaux distincts ;
  - `isAudioFileName('X.MP3')` vaut true et `isAudioFileName('a.show')` vaut false.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
  - `importSong` utilise `decodeAudioFile`. Le décodeur WAV maison n'est plus appelé dans le renderer, mais il reste pour les tests Node.
  - `peaksFor` et `correctTempo` utilisent `decodedMono`. `peaksFor` devient asynchrone, ou calcule d'abord une forme d'onde vide ; le composant Waveform affiche la forme d'onde une fois prête.
  - Glisser-déposer et boîte de dialogue : filtre « Fichiers audio » avec `AUDIO_EXTENSIONS`.
  - Le libellé « Importer un morceau… » est inchangé.
- [ ] **Step 4 : e2e** (nouveau `test` dans `app.spec.ts`) :
  1. Dans la page Electron, générer 8 s d'audio avec `OscillatorNode` et des clics à 120 BPM, enregistrées par `MediaRecorder` en `audio/webm;codecs=opus`, puis les écrire dans un fichier temporaire `.webm` via `electronApp.evaluate` et `fs`.
  2. L'importer avec le chemin du test existant.
  3. Vérifier que les questions apparaissent et que l'audio est lisible (`audioStatus === 'ready'`, ou l'indicateur visible de la TopBar).
- [ ] **Step 5 :** `npm test`, `npm run typecheck`, puis `npm run build && npm run test:e2e` → PASS.
- [ ] **Step 6 :** commit `feat(audio): import de tous les formats audio courants`.

---

### Task 2 : Modèle v2 (genre, couleur principale, types de section, marqueurs ressentis)

**Files :**
- Modify : `core/model/types.ts`, `core/project/fileFormat.ts`, `core/project/reuseRig.ts`, `core/model/defaults.ts` (ou l'endroit où l'on crée un `Song` à l'import), `store/projectStore.ts`
- Create : `core/model/sectionKinds.ts`, `core/autoprog/genres.ts`
- Test : `tests/core/project/migrateV2.test.ts`, `tests/core/autoprog/genres.test.ts`, `tests/store/projectStore.test.ts` (ajouts)

**Interfaces :**
- **Produces, types :**
  - `SectionKind` (10 valeurs, voir Global Constraints) ;
  - `Section` gagne `kind: SectionKind` ;
  - `TempoMarker` gagne `kind: 'tempo' | 'feel'` ;
  - `GenreId` (8 valeurs) ;
  - `Song` gagne `genre: GenreId`, `mainColor: RGB`, `mainColorCustom: boolean`, `programSeed: number` (entier ≥ 0) et `baseBpm: number` ;
  - `Project.schemaVersion: 2`.
- **Produces, `sectionKinds.ts` :**
  - `SECTION_KINDS: { id: SectionKind; label: string }[]` ;
  - `kindFromName(name: string): SectionKind`. Il compare le début du nom sans accents ni casse : intro, couplet, pré-refrain / pre-refrain, refrain, pont, breakdown, solo, silence, outro ; sinon `'autre'`.
- **Produces, `genres.ts` :**
  - `GENRES: { id: GenreId; label: string }[]` ;
  - `suggestedMainColor(genre: GenreId, mood: MoodId): RGB`. La table est un appel de l'implémenteur, dans l'esprit du §5.2 de la spec. Pour `autre`, c'est `MOODS[mood].palette.base`.
- **Produces, store :**
  - `setSectionKind(id, kind)` ;
  - `updateSong(patch)` (action existante) : quand le patch change `genre` ou `mood` et que `!mainColorCustom`, `mainColor` devient `suggestedMainColor(genre, mood)` ;
  - `setMainColor(rgb: RGB | null)` : `null` revient à la couleur proposée avec `mainColorCustom = false`, une couleur donne `mainColorCustom = true` ;
  - `newProgramSeed()`.
  - Chacune de ces actions crée une entrée d'annulation.
- **Migration v1 → v2 :**

  | Champ | Valeur |
  |---|---|
  | `genre` | `'autre'` |
  | `mainColor` | `suggestedMainColor('autre', mood)` |
  | `mainColorCustom` | `false` |
  | `programSeed` | hash entier de `project.id` |
  | `baseBpm` | estimé sur la grille avec `estimateBpm` (pente des moindres carrés, déjà dans `tempoFix.ts`, à déplacer dans `core/time/beatGrid.ts`) |
  | `Section.kind` | `kindFromName(name)` |
  | `TempoMarker.kind` | `'feel'` si le rapport vaut exactement 0,5 ou 2, sinon `'tempo'` |

- **Normalisation v2 :** une valeur inconnue ou invalide de `genre`, `kind`, `TempoMarker.kind`, `mainColor` ou `programSeed` prend sa valeur par défaut, sans erreur `corrompu`.

- [ ] **Step 1 : tests :**
  - un projet v1 de la phase 1 (fixture JSON en ligne dans le test) migre avec les valeurs ci-dessus et n'est pas modifié par ailleurs ;
  - `serializeShow` puis `parseShow` d'un projet v2 donne un projet égal ;
  - un genre `'zouk'` devient `'autre'`, et un `kind: 'chorus'` devient `kindFromName(name)` ;
  - `kindFromName('Pré-refrain 2')` vaut `'pre-refrain'` et `kindFromName('Partie 3')` vaut `'autre'` ;
  - `suggestedMainColor` est déterministe et renvoie des composantes dans [0, 1] pour les 8 × 7 couples ;
  - `updateSong({ genre })` change `mainColor` seulement si elle n'est pas personnalisée ;
  - `setMainColor(null)` revient à la couleur proposée ;
  - chaque action se défait en un seul `undo`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter. L'import remplit les nouveaux champs :
  - `genre` vient des réponses aux questions (Task 7). Jusque-là, `'autre'`.
  - `mainColor` vient des réponses, sinon de `suggestedMainColor`.
  - `programSeed` est tiré au hasard.
  - `baseBpm` vient de l'analyse (`analysis.bpm`, puis `analysis.baseBpm` après la Task 5).
  - `Section.kind` vient de l'analyse, ou de `kindFromName` tant que la Task 6 n'est pas faite.
- [ ] **Step 4 :** PASS. Les 375 tests existants passent toujours ; mettre à jour les fixtures v1 attendues si un test vérifiait `schemaVersion: 1`.
- [ ] **Step 5 :** commit `feat(modèle): schéma v2 — genre, couleur principale, types de section, tempo ressenti`.

---

### Task 3 : Moteur de tempo (temps ressenti et recalage)

**Files :**
- Modify : `core/time/beatGrid.ts`, `core/effects/evaluate.ts` (et les effets rythmiques qui lisent le temps), `core/analysis/beats.ts`
- Create : `core/time/retime.ts`
- Test : `tests/core/time/feltBeat.test.ts`, `tests/core/time/retime.test.ts`, `tests/core/analysis/trackRange.test.ts`, `tests/core/effects/evaluate.test.ts` (ajouts)

**Interfaces :**
- **Produces, `beatGrid.ts` :**
  - `feltBeat(grid: BeatGrid, beat: Beat): number`. C'est une intégrale par morceaux des rapports des marqueurs `'feel'` triés par `atBeat`. Exemple : un marqueur ×½ en 32 donne `feltBeat(40) = 32 + 8 × 0,5 = 36`. Les marqueurs `'tempo'` ne comptent pas.
  - `feltRatioAt(grid, beat): number`.
  - `bpmAt` multiplie le tempo mesuré par `feltRatioAt`, pour que la TopBar affiche le tempo ressenti.
  - `estimateBpm(grid)` est déjà dans `beatGrid.ts` (déplacé en Task 2).
  - **Sémantique d'un marqueur `'feel'` :** son rapport s'applique de son `atBeat` jusqu'au marqueur `'feel'` suivant. Un rapport 1 rétablit le tempo normal.
- **Produces, `beats.ts` :** `trackBeatsInRange(onset: Float32Array, hopSec: number, bpm: number, startSec: number, endSec: number): number[]`. Elle suit les temps sur la plage à tempo imposé ; le premier temps est le plus proche de `startSec`, le dernier < `endSec`.
- **Produces, `retime.ts` :** `retimeProject(project: Project, newBeatTimes: number[]): Project`. Elle convertit en secondes, avec l'**ancienne** grille, chaque position en temps, puis la reconvertit en `Beat` avec la nouvelle :
  - `Section.start` et `end`, `Clip.start` et `start + length` (la longueur est recalculée) ;
  - `Keyframe.beat` ;
  - `kicks` ;
  - `TempoMarker.atBeat`, et `MeterChange.atBeat` arrondi à l'entier ;
  - `energyPerBeat`, ré-échantillonné sur les nouveaux temps.

  Elle utilise `beatToSeconds` et `secondsToBeat`, et ne mute pas l'entrée.
- **Effets :** `evaluate` passe aux effets `rhythmic` le temps ressenti `feltBeat` au lieu du temps de grille. Le nombre de temps par mesure, pour les phrases et les chenillards, reste celui de la métrique, mais compté en temps ressentis. Les effets non rythmiques gardent le temps de grille.

- [ ] **Step 1 : tests :**
  - `feltBeat` avec 0, 1 et 2 marqueurs ressentis, ×½ puis ×2 ;
  - `bpmAt` vaut 60 à l'intérieur d'une section ×½ d'une grille à 120 ;
  - `retimeProject` : une grille de 120 recalée à 100 BPM sur les mesures 8 à 16 laisse un clip placé à 30 s au même instant, à ±1 ms près, et un clip placé avant la section inchangé ;
  - `trackBeatsInRange` sur un `clickTrack` à 140 BPM entre 10 s et 20 s trouve les clics à ±20 ms ;
  - un `pulsation-temps` dans une section ×½ pulse une fois tous les 2 temps de grille.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS, avec toute la suite.
- [ ] **Step 5 :** commit `feat(tempo): temps ressenti, recalage des positions et suivi des temps sur une plage`.

---

### Task 4 : Tempo d'une section dans l'interface

**Files :**
- Modify : `audio/analysisWorker.ts`, `audio/analyzeInWorker.ts`, `store/projectStore.ts`, `ui/panels/Inspector.tsx` (SectionInspector), `ui/timeline/TempoLane.tsx`, `ui/timeline/TimelineDialogs.tsx`
- Create : `ui/timeline/sectionTempo.ts`
- Test : `tests/ui/sectionTempo.test.tsx`, `tests/store/projectStore.test.ts` (ajouts)

**Interfaces :**
- **Produces, worker :** une deuxième sorte de requête `{ type: 'retrack', audio, bpm, startSec, endSec }` qui renvoie `{ ok: true, beatTimes: number[] }`. La requête d'analyse existante prend `type: 'analyze'`. `retrackInWorker(audio, bpm, startSec, endSec): Promise<number[]>`.
- **Produces, store :**
  - `setSectionFeel(sectionId, ratio: 0.5 | 1 | 2)` : pose, remplace ou enlève le marqueur `'feel'` au début de la section, et pose un marqueur `'feel'` de rapport 1 à sa fin si la section suivante n'a pas son propre marqueur `'feel'`. Une seule entrée d'annulation.
  - `applySectionRetrack(sectionId, rangeBeatTimes: number[], bpm: number)` : dans un `batch`, remplace les temps de la plage dans `grid.beatTimes`, applique `retimeProject`, puis pose le marqueur `'tempo'` (rapport = bpm / `baseBpm`) au début de la section. Le marqueur est enlevé si bpm ≈ `baseBpm` à ±0,5 près.
- **Produces, `sectionTempo.ts` :** `setSectionTempo(sectionId, bpm, deps)`.
  - Elle borne la valeur entre 30 et 300.
  - Si bpm vaut ×½ ou ×2 du tempo mesuré de la section à ±2 %, elle appelle `setSectionFeel`.
  - Sinon : `decodedMono`, puis `retrackInWorker`, puis `applySectionRetrack`.
  - « Même tempo que le morceau » donne `setSectionFeel(id, 1)` puis un recalage à `baseBpm` s'il existe un marqueur `'tempo'`.
- **Interface :**
  - SectionInspector affiche une ligne « Tempo » : un champ numérique (valeur = `bpmAt` au début de la section, arrondie), les boutons « ×2 », « ÷2 » et « Même tempo que le morceau », et l'indication « ressenti » quand un marqueur `'feel'` s'applique.
  - Pendant un recalage, la ligne affiche « Recalage… » et le champ est désactivé.
  - TempoLane affiche une étiquette « nnn BPM » à chaque marqueur, et un bouton « + Changement de tempo » qui ouvre le dialogue existant à la position de la tête de lecture.

- [ ] **Step 1 : tests :**
  - avec le worker remplacé par un mock, saisir 60 dans une section mesurée à 120 appelle `setSectionFeel(0,5)` et pas de recalage ;
  - saisir 100 appelle le recalage puis `applySectionRetrack` ;
  - un seul `undo` restaure la grille, les clips et les marqueurs ;
  - « Même tempo que le morceau » enlève le marqueur ;
  - le bouton « + Changement de tempo » ouvre le dialogue ;
  - les étiquettes affichent les BPM.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(ui): tempo modifiable par section, ressenti ×½ / ×2, changements de tempo visibles`.

---

### Task 5 : Détection des changements de tempo et des demi-tempos

**Files :**
- Modify : `core/analysis/analyzeSong.ts`, `core/analysis/tempo.ts`
- Create : `core/analysis/tempoChanges.ts`
- Test : `tests/core/analysis/tempoChanges.test.ts`, `tests/helpers/synth.ts` (ajouts)

**Interfaces :**
- **Produces :** `detectTempoSegments(onset: Float32Array, low: Float32Array, hopSec: number, beatTimes: number[], beatsPerBar: number): { startBeat: number; kind: 'tempo' | 'feel'; ratio: number }[]`.
  - **Tempo local :** autocorrélation sur des fenêtres d'environ 8 mesures, avec un pas de 1 mesure. Un écart de plus de 8 % qui dure au moins 4 mesures et n'est pas un rapport ½ ou 2 donne un segment `'tempo'`.
  - **Densité de frappes :** pics de la bande basse et de l'onset par mesure. Une densité ≈ ½ de la médiane du morceau sur au moins 4 mesures, avec une énergie au-dessus de la médiane, donne un segment `'feel'` de rapport 0,5.
  - Les seuils sont un appel de l'implémenteur. Un faux demi-tempo est pire qu'un oubli.
- **Produces, `AnalysisResult` :** il gagne `baseBpm` et `tempoMarkers: TempoMarker[]`.
  - Les segments `'tempo'` sont re-suivis avec `trackBeatsInRange`, et `beatTimes` est remplacé sur leur plage.
  - Les sections libres n'existent pas encore à l'analyse ; rien à exclure ici.
- **Produces, synth :**
  - `drumPattern({ bpm, bars, halfTimeBars?: [number, number], sampleRate? })` : kick et snare en motif rock, plus dense ; demi-tempo sur la plage donnée ;
  - `tempoChange({ bpmA, bpmB, barsA, barsB })`.

- [ ] **Step 1 : tests :**
  - `drumPattern` à 120 BPM, avec les mesures 16 à 24 en demi-tempo, donne un marqueur `'feel'` 0,5 entre les mesures 15 et 17 ;
  - `tempoChange` 120 → 150 donne un marqueur `'tempo'` au changement, à ±1 mesure ;
  - un `clickTrack` constant ne donne aucun marqueur ;
  - un silence ne donne aucun marqueur ;
  - une métrique en 3/4 (`beatsPerBar` 3) est respectée.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS. Puis **calibration locale** avec l'outil de la Task 6 s'il existe déjà, sinon avec un script ad hoc sous `.superpowers/` :
  - *Choke* : un demi-tempo vers 2:20 ;
  - *To the Hellfire* : des demi-tempos vers 1:30 et 5:13.
  - Rapporter dans le rapport ce qui est détecté, sans sur-apprendre.
- [ ] **Step 5 :** commit `feat(analyse): détection des changements de tempo et des demi-tempos`.

---

### Task 6 : Détection de la structure par répétitions

**Files :**
- Modify : `core/analysis/analyzeSong.ts` (caractéristiques par mesure, sections depuis 0), `core/analysis/sections.ts` (remplacé)
- Create : `core/analysis/similarity.ts`, `tools/calibrate/calibrate.demo.ts`, `tools/calibrate/vitest.calibrate.config.ts`
- Modify : `package.json` (script `calibrate`)
- Test : `tests/core/analysis/sections.test.ts` (réécrit), `tests/helpers/synth.ts` (ajouts)

**Interfaces :**
- **Produces, `similarity.ts` :**
  - `barFeatureMatrix(...)` : par mesure ressentie, timbre en environ 20 bandes logarithmiques de 40 Hz à 10 kHz, chroma, sonie, densité d'onsets et densité de la bande basse. Chaque groupe est normalisé en z-score puis pondéré.
  - `selfSimilarity(features, context = 2): Float32Array[]` : similarité cosinus.
  - `novelty(S, halfWidth): Float32Array` : noyau en damier gaussien.
  - `pickBoundaries(novelties: Float32Array[], loudness: number[], minBars = 4): number[]` : échelles 4 et 8 mesures ; seuil adaptatif = médiane locale sur environ 24 mesures + marge ; un passage très calme d'au moins 2 mesures est toujours isolé.
  - `clusterSegments(S, segments): number[]` : similarité alignée sur la diagonale, regroupement par agglomération avec seuil.
- **Produces, `sections.ts` :** `segmentSections(input: { features: number[][]; loudness: number[]; halfTimeBars: boolean[] }): { startBar: number; kind: SectionKind; name: string }[]`. Les règles de nommage sont celles du §4.2.5 de la spec. Les noms sont numérotés quand un type revient (« Couplet 2 »), dans le format actuel.
- **Analyse :** `analyzeSong` place la première section à la mesure 0, c'est-à-dire au début de la grille, qui commence à 0 s ou avant. Les sections couvrent toute la grille. Les mesures en demi-tempo de la Task 5 alimentent `halfTimeBars`.
- **Outil de calibration :** `npm run calibrate` lance `vitest` avec `tools/calibrate/vitest.calibrate.config.ts`.
  - Il lit le dossier donné par la variable d'environnement `LIGHTJAM_REFS`, par défaut `.superpowers/morceaux-test`, avec `reference.json` et les fichiers audio.
  - S'il ne trouve rien, il s'arrête avec un message clair.
  - Pour chaque morceau, il affiche : coupures retrouvées / total, avec une tolérance de max(1 mesure, 2 s) ; fausses coupures ; types corrects sur les coupures retrouvées ; temps d'analyse.
  - Il ne fait **pas** partie de `npm test`.
- **Synth :** `songForm(parts: { kind: SectionKind; bars: number; texture: 'a' | 'b' | 'c' | 'd' | 'quiet' | 'silence'; halfTime?: boolean }[], bpm)`. Il assemble un morceau synthétique dont les textures ont des timbres, des accords et des motifs distincts, et dont la même texture se répète à l'identique.

- [ ] **Step 1 : tests synthétiques :**
  - `songForm` intro(quiet, 4), couplet(a, 8), pré-refrain(b, 4), refrain(c, 8), couplet(a, 8), pré-refrain(b, 4), refrain(c, 8), silence(2), breakdown(d, halfTime, 8), refrain(c, 8), outro(quiet, 4) donne :
    - des coupures à ±1 mesure de chaque frontière ;
    - les types intro, couplet, pré-refrain, refrain, silence, breakdown et outro ;
    - « Refrain 1 », « Refrain 2 » et « Refrain 3 » ;
  - un morceau sans répétition reste valide (couverture complète, au moins 1 section, chaque section ≥ 1 mesure) ;
  - un morceau de 12 mesures donne 1 à 3 sections valides ;
  - un silence complet donne 1 section `autre` ;
  - la première section commence au Beat 0 de la grille.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
  - Le prototype local `.superpowers/demo/proto.demo.ts` est un point de départ à porter proprement, pas du code à recopier.
  - Le temps d'analyse reste sous 10 s pour 6 minutes : mesurer avec `npm run calibrate`.
- [ ] **Step 4 :** PASS. Puis la boucle de calibration :
  - `npm run calibrate` ;
  - réglage des poids et seuils ;
  - re-vérification des tests synthétiques.
  - **Objectifs :** *Choke* ≥ 10/13 coupures, ≤ 2 fausses, refrains et couplets typés correctement ; *To the Hellfire* ≥ 12/18.
  - Si un objectif n'est pas atteint après un effort raisonnable, s'arrêter, rapporter les scores (avant / après) et rendre DONE_WITH_CONCERNS (spec §9).
  - Coller la sortie de `npm run calibrate` dans le rapport, sans aucun extrait audio.
- [ ] **Step 5 :** commit `feat(analyse): structure par répétitions, sections typées, outil de calibration`.

---

### Task 7 : Genre et couleur principale dans l'interface

**Files :**
- Modify : `ui/dialogs/SongQuestions.tsx`, `ui/panels/Inspector.tsx` (SongInspector, SectionInspector), `src/renderer/src/App.tsx` (passage des réponses à l'import)
- Create : `ui/lastGenre.ts`
- Test : `tests/ui/songQuestions.test.tsx`, `tests/ui/panels.test.tsx` (ajouts)

**Interfaces :**
- **Produces :** `SongAnswers` gagne `genre: GenreId` et `mainColor: RGB | null` (`null` = couleur proposée). `lastGenre.ts` fournit `readLastGenre(): GenreId` et `writeLastGenre(g)`, dans `localStorage` sous la clé `lightjam.lastGenre`, avec une valeur invalide qui donne `'autre'`.
- **Questions d'import :**
  - une liste « Genre » (valeur par défaut `readLastGenre()`) placée sous l'ambiance ;
  - un sélecteur « Couleur principale » : un `input type=color` avec la couleur proposée, mise à jour quand le genre ou l'ambiance change tant que l'utilisateur ne l'a pas touchée.
  - Valider enregistre le genre comme dernier choisi.
- **SongInspector :** listes Genre et Ambiance ; « Couleur principale » avec l'indication « personnalisée » et le bouton « Revenir à la couleur proposée » ; les boutons existants « Régénérer l'éclairage » et « Autre variante ». « Autre variante » appelle `newProgramSeed()` puis la régénération, avec la même confirmation que « Régénérer ».
- **SectionInspector :** liste « Type de partie » avec les 10 types, branchée sur `setSectionKind`.

- [ ] **Step 1 : tests :**
  - changer le genre dans les questions met à jour la couleur proposée ;
  - après un choix manuel de couleur, changer le genre ne la touche plus ;
  - valider écrit le dernier genre ;
  - une valeur `localStorage` invalide donne `'autre'` ;
  - l'inspecteur affiche « personnalisée » et le bouton de retour fonctionne ;
  - « Type de partie » appelle `setSectionKind` ;
  - « Autre variante » change la graine et régénère après confirmation.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(ui): genre, couleur principale, type de partie, autre variante`.

---

### Task 8 : Programmation par type de partie, genre et couleur, avec variations

**Files :**
- Modify : `core/autoprog/generate.ts`, `core/autoprog/energy.ts`
- Create : `core/autoprog/palette.ts`, `core/autoprog/styles.ts`, `core/autoprog/random.ts`, `core/autoprog/aim.ts`
- Test : `tests/core/autoprog/generate.test.ts` (réécrit ou étendu), `tests/core/autoprog/palette.test.ts`

**Interfaces :**
- **Produces, `palette.ts` :** `paletteFor(song: Song): { base: RGB; near: RGB[]; accent: RGB; peak: RGB }`.
  - `base` = `mainColor` ;
  - `near` = variantes à ±15° de teinte et en saturation ou luminosité ;
  - `accent` = blanc ou complémentaire selon `GENRE_STYLES[genre].accent` ;
  - `peak` = blanc pour strobes et blinders.
- **Produces, `styles.ts` :** `GENRE_STYLES: Record<GenreId, { accent: 'blanc' | 'complementaire'; speed: number; strobes: 'aucun' | 'rare' | 'kicks'; movement: 'lent' | 'fluide' | 'sec'; blackoutBeforeBreakdown: boolean }>`, ainsi que la table des traitements par type de partie (§7 de la spec). Les valeurs sont un appel de l'implémenteur, dans l'esprit des §5.2 et §7.
- **Produces, `random.ts` :** `seeded(seed: number): () => number` (mulberry32).
- **Produces, `aim.ts` :** `aimAt(fixture: Fixture, target: Vec3): { pan: number; tilt: number }`. Elle respecte la convention de la phase 1 : pan 0 vers −z, tilt −90 vers le bas, direction = (sin p·cos t, sin t, −cos p·cos t), en tenant compte de la position et de l'accroche.
- **`generateProgram(project)` :**
  - **Règles :** par `Section.kind` × rôle d'appareil ; les sections `autre` gardent la règle actuelle par classe d'énergie.
  - **Phrases :** découpage en phrases de 4 mesures ressenties (8 en refrain ou breakdown si le genre est lent). Chaque phrase choisit, avec la graine, un motif parmi 2 ou 3 possibles pour le rôle.
  - **Fin de partie :** la dernière mesure avant un changement de type reçoit un accent (montée, flash ou coupure) selon le type suivant.
  - **Breakdown :** noir sur le temps qui le précède si `blackoutBeforeBreakdown`.
  - **Silence :** noir, ou une seule douche sur le chant si un membre a l'instrument chant.
  - **Solo :** les lyres spot visent le guitariste (premier membre guitare) avec `position-fixe` et `aimAt`.
  - **Sections libres :** les substituts actuels sont conservés.
  - Le résultat est déterministe pour un même projet.

- [ ] **Step 1 : tests :**
  - même projet et même graine donnent des programmes égaux, aux identifiants près : comparer sans les `id` ;
  - deux graines différentes donnent au moins un clip différent ;
  - un couplet de 16 mesures contient au moins 2 motifs différents sur la lane mouvement des lyres ;
  - le refrain utilise `mainColor` sur les washes ;
  - Métal en violet personnalisé donne une base violette avec des accents blancs ;
  - un breakdown en Métal est précédé d'un temps à intensité 0 ;
  - Silence avec un chanteur : seule la douche est allumée ;
  - Solo : le pan et le tilt de la lyre spot pointent vers le guitariste, à ±2° ;
  - `aimAt` est vérifié sur 4 cas géométriques simples ;
  - une section libre n'a aucun effet rythmique ;
  - les tests existants sur les rôles et les classes d'énergie passent toujours, ou sont adaptés en le signalant dans le rapport.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS, puis vérification visuelle par le contrôleur sur *Choke* : différences visibles entre couplet, pré-refrain, refrain et breakdown.
- [ ] **Step 5 :** commit `feat(autoprog): programmation par type de partie, genre et couleur principale, variations par phrase`.

---

### Task 9 : Timeline réductible et marqueurs de tempo modifiables (spec §11.1, §11.2)

**Files :**
- Modify : `ui/tabs/ProgrammingTab.tsx`, `store/uiStore.ts`, `ui/timeline/TempoLane.tsx`, `ui/timeline/TimelineDialogs.tsx`, `ui/timeline/sectionTempo.ts`, `store/projectStore.ts`, `ui/shell.css` ou `ui/timeline/timeline.css`
- Test : `tests/ui/tempoMarkers.test.tsx`, `tests/ui/tabs.test.tsx` (ajouts), `tests/store/projectStore.test.ts` (ajouts)

**Interfaces :**
- **Consumes :** `ResizeHandle` (existant), `setSectionTempo` / `applySectionRetrack` / `retrackInWorker` (Task 4), `removeTempoMarker` (existant).
- **Produces, store :** `moveTempoMarker(id, atBeat)` (une entrée d'annulation, `atBeat` ≥ 0) ; `setTempoMarkerFeel(id, 0.5 | 1 | 2)`.
- **Produces, `sectionTempo.ts` :** `setRangeTempo(startBeat, endBeat, bpm, deps)`, généralisation de `setSectionTempo` à une plage quelconque ; `setSectionTempo` s'appuie dessus. `deleteTempoMarker(id, deps)` : `'feel'` → `removeTempoMarker` ; `'tempo'` → re-suivi de sa plage au tempo qui le précède puis retrait du marqueur, le tout en une entrée d'annulation.
- **Produces, `uiStore` :** `programmingTimelineShare` + setter, comme `studioTimelineShare`.

- [ ] **Step 1 : tests :**
  - Programmation affiche une poignée « Redimensionner la timeline » ; ↑ agrandit la timeline ;
  - glisser un marqueur le déplace (position magnétisée, ≥ 0) et un `undo` le remet ;
  - double-clic sur un marqueur `'feel'` ouvre le dialogue pré-rempli ; choisir ×2 met à jour le rapport ;
  - double-clic sur un marqueur `'tempo'` puis saisir 100 appelle le re-suivi de sa plage (worker mocké) ;
  - Suppr sur un marqueur `'tempo'` sélectionné re-suit la plage au tempo précédent et enlève le marqueur, un seul `undo` restaure tout ;
  - l'infobulle du marqueur est « Glisser pour déplacer · double-clic pour modifier · Suppr pour effacer ».
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(ui): timeline réductible dans Programmation, marqueurs de tempo déplaçables et modifiables`.

---

### Task 10 : Ajouter une section par type avec un éclairage proposé (spec §11.3)

**Files :**
- Modify : `core/autoprog/generate.ts`, `store/projectStore.ts`, `ui/timeline/SectionsLane.tsx`, `ui/timeline/TimelineDialogs.tsx`, `ui/panels/Inspector.tsx` (SectionInspector)
- Create : `core/autoprog/generateSection.ts`, `core/model/insertSection.ts`
- Test : `tests/core/autoprog/generateSection.test.ts`, `tests/core/model/insertSection.test.ts`, `tests/ui/addSection.test.tsx`

**Interfaces :**
- **Consumes :** le générateur de la Task 8 (règles par type × rôle, palette, styles, phrases), `setRangeTempo` (Task 9), `setSectionKind` (Task 2).
- **Produces :**
  - `insertSection(sections, startBeat, endBeat, kind, name): Section[]` (pur) : couverture complète sans trou, voisines raccourcies, sections couvertes retirées, chaque section ≥ 1 mesure ; nom numéroté comme à l'analyse.
  - `generateSection(project, sectionId): Lane[]` par appareil : les clips et images-clés de la plage remplacés, le reste intact, les clips qui débordent coupés à la frontière.
  - **Graine par section :** le générateur de la Task 8 tire ses aléas d'un générateur dérivé de (`programSeed`, identifiant de la section), pour que `generateSection` donne exactement ce que la génération complète donne pour cette section.
  - Store : `addSectionWithLights(...)` et `regenerateSection(id)`, chacune une entrée d'annulation (re-suivi éventuel compris).
- **Interface :** bouton « + Section » sur la ligne des sections ; dialogue « Nouvelle section » (Type de partie, BPM pré-rempli au tempo de base, Longueur en mesures : 8 par défaut, 4 pour pré-refrain et silence) ; placement par fantôme aligné sur les mesures, clic pour poser, Échap pour annuler ; bouton « Régénérer cette section » dans l'inspecteur de section ; après un changement de type, l'indication « Type modifié : régénérer l'éclairage de cette section ? » à côté du bouton.

- [ ] **Step 1 : tests :**
  - `insertSection` au milieu d'une section, à cheval sur deux, couvrant entièrement une section, au début et à la fin : couverture valide à chaque fois ;
  - `generateSection` sur un refrain ne modifie aucun clip hors de sa plage, et ses clips sont égaux (sans les `id`) à ceux de `generateProgram` pour ce refrain ;
  - changer la graine change l'éclairage de la section ;
  - le flux UI : « + Section », Refrain, 8 mesures, clic sur la ligne → une section « Refrain n » apparaît, ses clips sont générés, un seul `undo` restaure tout ;
  - un BPM saisi de 60 dans une zone à 120 pose un marqueur ressenti ×½ ;
  - Échap pendant le placement n'ajoute rien ;
  - « Régénérer cette section » ne touche que sa plage.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS, y compris les tests de la Task 8 (déterminisme).
- [ ] **Step 5 :** commit `feat(sections): ajouter une section par type avec son éclairage, régénérer une section`.

---

### Task 11 : Bout en bout et vérification sur les morceaux de référence

**Files :**
- Modify : `tests/e2e/app.spec.ts`
- Test : `tests/e2e/etape1.spec.ts`

- [ ] **Step 1 : scénario e2e** (WAV synthétique `songForm` écrit dans le dossier temporaire du test) :
  1. Import, puis questions : genre « Métal / Metalcore », couleur principale violette, « Générer l'éclairage », « Utiliser ce kit ».
  2. Onglet Programmation : les sections affichent des types variés, avec au moins « Couplet » et « Refrain ».
  3. Sélectionner un refrain et saisir le tempo 60 : l'indication « ressenti » apparaît, et la TopBar affiche 60 BPM quand la tête de lecture est dans ce refrain.
  4. Ctrl+Z : retour à 120.
  5. Enregistrer sous, Nouveau, Ouvrir : le genre, la couleur et les types sont conservés.
- [ ] **Step 2 :** `npm run build && npm run test:e2e` → PASS (tous les specs, y compris celui du build empaqueté si l'exe existe).
- [ ] **Step 3 :** `npm run calibrate` sur les deux morceaux de référence. Le contrôleur fait des captures de *Choke* (couplet, pré-refrain, refrain et breakdown) et les envoie à l'utilisateur avec les scores.
- [ ] **Step 4 :** `npm run build:win` → l'installeur est produit.
  6. Programmation : redimensionner la timeline ; double-cliquer un marqueur de tempo et le supprimer.
  7. « + Section » : poser un Breakdown de 8 mesures, son éclairage apparaît, Ctrl+Z l'enlève.
- [ ] **Step 5 :** commit `test: bout en bout de l'étape 1`.

---

## Couverture de la spec

| Spec (étape 1) | Task |
|---|---|
| §2 Formats audio | 1 |
| §3.1 Tempo d'une section | 3, 4 |
| §3.2 Changements de tempo et demi-tempos | 5 |
| §3.3 Sections depuis 0 | 6 |
| §4 Structure, types, calibration | 2, 6 |
| §5 Genre | 2, 7, 8 |
| §6 Couleur principale | 2, 7, 8 |
| §7 Programmation variée | 8 |
| §8 Schéma v2 et migration | 2 |
| §9 Précisions | 3, 4, 5, 6, 8 |
| §11.1, §11.2 Timeline réductible, marqueurs modifiables | 9 |
| §11.3 Ajouter une section par type | 10 |
| Bout en bout | 11 |
