# Phase 1 — Le simulateur : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** une application de bureau Windows où l'on décrit une scène (lieu, groupe, appareils ou kit), on dépose un WAV, l'outil l'analyse et génère une programmation lumière éditable dans une timeline, avec rendu 3D en direct, sauvegarde et partage en fichier `.show`.

**Architecture :** application Electron (main + preload + renderer React). Tout le métier vit dans `src/renderer/src/core/` en TypeScript pur, sans React ni DOM : modèle, grille des temps, analyse audio, effets, programmation automatique, format de fichier. Ce code est testé dans Node. L'interface (onglets Scène, Studio, Programmation) et la 3D (React Three Fiber) consomment le cœur via deux stores zustand. L'analyse audio tourne dans un Web Worker.

**Tech Stack :** electron-vite (template `react-ts`), Electron, React, TypeScript, three + @react-three/fiber + @react-three/drei, zustand, fflate (zip), fft.js (FFT), vitest + @testing-library/react + jsdom, Playwright (`_electron`) pour le test de bout en bout.

**Spec :** `docs/superpowers/specs/2026-12-18-simulateur-lumiere-design.md`. Les exécutants lisent la spec ET ce plan.

## Global Constraints

- **100 % hors ligne** : aucun appel réseau à l'exécution, aucune police ni ressource chargée depuis un CDN.
- **Windows d'abord**, sans rien qui empêche une version Mac (pas d'API Windows-only, chemins via `path`).
- **Textes d'interface en français.** Le code (identifiants, commentaires) est en anglais.
- **Nom de travail de l'application : « LightJam »** (repris des maquettes, modifiable).
- **Dépendances sous licence permissive uniquement** (MIT, BSD, Apache, ISC). Pas d'AGPL ni de GPL, donc pas d'Essentia.js ni d'aubio.
- **Entrée audio : WAV au minimum** (16 et 24 bits, 32 bits flottant, mono ou stéréo, 44,1 ou 48 kHz).
- **Fichier projet :** extension `.show`. C'est un zip qui contient `project.json` et `audio/<nom d'origine>`, avec `schemaVersion: 1`.
- **Un projet = un morceau.**
- **Toute position dans la programmation et les sections est exprimée en `Beat`** (index de pulsation flottant de la grille), jamais en secondes. Seule `BeatGrid.beatTimes` contient des secondes.
- **Programmation par appareil ou par groupe :** au niveau de l'appareil, elle l'emporte sur celle du groupe, paramètre par paramètre.
- **Qualité graphique :** `basse`, `moyenne` ou `haute`.
- **Onglets de la phase 1 :** Scène, Studio, Programmation. Live et Rendu sont visibles mais désactivés, avec l'infobulle « Bientôt ».
- **Messages de commit** terminés par la ligne `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Des WAV variés** (24 bits, 32 bits flottant, 48 kHz, stéréo, morceau de 8 minutes) s'importent sans erreur. Un fichier non audio affiche « Format audio non reconnu » sans planter. Tests : Task 6 (`decodeWav` sur chaque format) et Task 11 (import d'un fichier invalide).
2. **Un enregistrement sans pulsation claire** (silence, ambiance sans batterie) donne quand même une grille utilisable : repli sur 120 BPM constant, sections toutes les 8 mesures, aucun plantage. Test : Task 7 (`analyzeSong` sur du silence).
3. **Un fichier `.show` corrompu, tronqué ou d'une version de schéma plus récente** affiche un message clair, et le projet ouvert n'est pas perdu. Test : Task 5.
4. **Supprimer un appareil, un groupe ou une section utilisés ailleurs** ne laisse aucune référence orpheline : les pistes et appartenances aux groupes sont nettoyées. Une section supprimée fusionne avec la précédente. Test : Task 10.
5. **Fermer l'application ou ouvrir un autre projet avec des modifications non enregistrées** demande « Enregistrer les modifications ? » (Enregistrer / Ne pas enregistrer / Annuler). Test : Task 11.

---

## Structure des fichiers

```
package.json, electron.vite.config.ts, tsconfig*.json, vitest.config.ts, playwright.config.ts, .gitignore
src/main/index.ts                      fenêtre, IPC fichiers, confirmation à la fermeture
src/preload/index.ts                   expose window.api (types dans src/preload/api.d.ts)
src/renderer/index.html
src/renderer/src/
  main.tsx, App.tsx
  core/model/types.ts                  tous les types du domaine
  core/model/ids.ts                    newId()
  core/model/defaults.ts               createEmptyProject(), VENUE_PRESETS
  core/fixtures/library.ts             FIXTURE_TYPES (profils génériques + modes DMX)
  core/fixtures/kits.ts                buildKit(), suggestKitLevel()
  core/time/beatGrid.ts                beat <-> secondes, mesures, métrique, marqueurs
  core/project/fileFormat.ts           serializeShow(), parseShow(), migrate()
  core/project/reuseRig.ts             newSongProjectFromRig()
  core/analysis/wav.ts                 decodeWav() (+ encodeWav16 pour les tests)
  core/analysis/spectrum.ts            trames, FFT, flux spectral, chroma
  core/analysis/tempo.ts               estimateTempo()
  core/analysis/beats.ts               trackBeats(), findDownbeatPhase()
  core/analysis/kicks.ts               detectKicks()
  core/analysis/sections.ts            segmentSections()
  core/analysis/keyMode.ts             detectMode()
  core/analysis/mood.ts                MOODS, suggestMood()
  core/analysis/analyzeSong.ts         analyzeSong() — point d'entrée
  core/effects/registry.ts             EFFECTS
  core/effects/evaluate.ts             evaluateFixtureState()
  core/autoprog/generate.ts            generateProgram()
  store/projectStore.ts                état du projet + actions + annuler/rétablir
  store/uiStore.ts                     onglet, sélection, tête de lecture, lecture, boucle
  audio/player.ts                      lecture audio + horloge
  audio/analysisWorker.ts              worker qui appelle analyzeSong
  audio/importSong.ts                  pipeline dépôt WAV -> Song
  three/StageView.tsx, Venue.tsx, MemberFigure.tsx, FixtureModel.tsx, Beam.tsx, beamProps.ts, cameraPresets.ts, quality.ts
  ui/TopBar.tsx, ui/tabs/SceneTab.tsx, StudioTab.tsx, ProgrammingTab.tsx
  ui/timeline/geometry.ts, Timeline.tsx, Ruler.tsx, SectionsLane.tsx, TempoLane.tsx, Waveform.tsx, TrackList.tsx, LaneView.tsx, ClipView.tsx, KeyframeLane.tsx
  ui/panels/Library.tsx, Inspector.tsx, PlanView.tsx, StepRail.tsx
  ui/dialogs/SongQuestions.tsx, KitProposal.tsx, UnsavedPrompt.ts
tests/ (miroir de src/renderer/src pour les tests unitaires), tests/e2e/app.spec.ts, tests/helpers/synth.ts
```

---

### Task 1 : Squelette de l'application et outillage de test

**Files :**
- Create : tout le squelette electron-vite, `vitest.config.ts`, `.gitignore`, `tests/smoke.test.ts`

**Interfaces :**
- Produces : `npm run dev`, `npm test` (vitest), `npm run build`, `npm run test:e2e` (Playwright, utilisé en Task 16).

- [ ] **Step 1 :** dans le dossier projet, lancer `git init`. Créer le squelette dans un dossier temporaire avec `npm create @quick-start/electron@latest lightjam -- --template react-ts`, puis déplacer son contenu à la racine, sans écraser `docs/` ni `.superpowers/`. `.gitignore` contient `node_modules/`, `out/`, `dist/` et `.superpowers/`.
- [ ] **Step 2 :** installer `three @react-three/fiber @react-three/drei zustand fflate fft.js`, puis en dev `vitest jsdom @testing-library/react @testing-library/user-event @types/three @playwright/test`. Dans `vitest.config.ts`, l'environnement par défaut est `node`, et `jsdom` est activé par commentaire `// @vitest-environment jsdom` dans les tests de composants. L'alias `@core` pointe vers `src/renderer/src/core`.
- [ ] **Step 3 :** écrire `tests/smoke.test.ts` :

```ts
import { expect, test } from 'vitest'
test('vitest tourne', () => { expect(1 + 1).toBe(2) })
```

- [ ] **Step 4 :** `npm test` doit afficher 1 passed, et `npm run dev` ouvrir une fenêtre Electron (vérification manuelle).
- [ ] **Step 5 :** remplacer le contenu de démonstration du template par `App.tsx`, qui affiche seulement « LightJam ». Titre de fenêtre : « LightJam ».
- [ ] **Step 6 :** commit `chore: squelette electron-vite + vitest`.

---

### Task 2 : Modèle de domaine

**Files :**
- Create : `core/model/types.ts`, `core/model/ids.ts`, `core/model/defaults.ts`
- Test : `tests/core/model/defaults.test.ts`

**Interfaces :**
- Produces (exactement ces noms, utilisés partout ensuite) :

```ts
export type Id = string
export type Beat = number
export interface Vec3 { x: number; y: number; z: number }  // mètres ; x gauche→droite vu du public, y hauteur, z = 0 au nez de scène, négatif vers le fond
export interface RGB { r: number; g: number; b: number }    // 0..1
export interface PanTilt { pan: number; tilt: number }       // degrés
export type VenueKind = 'club' | 'salle' | 'plein-air'
export type Decor = 'noir' | 'briques' | 'rideau'
export interface Stage { venue: VenueKind; width: number; depth: number; trussHeight: number; haze: number; decor: Decor; crowdEnabled: boolean }
export type Instrument = 'chant' | 'guitare' | 'basse' | 'batterie' | 'clavier' | 'autre'
export interface Member { id: Id; name: string; instrument: Instrument; position: Vec3; rotationY: number }
export type FixtureTypeId = 'par-led' | 'wash-led' | 'lyre-wash' | 'lyre-spot' | 'lyre-beam' | 'strobe' | 'blinder' | 'barre-led'
export type FixtureRole = 'face' | 'contre-jour' | 'mobile-wash' | 'mobile-spot' | 'mobile-beam' | 'strobe' | 'blinder' | 'decor'
export type Mount = 'sol' | 'pont' | 'perche'
export interface Fixture { id: Id; typeId: FixtureTypeId; name: string; role: FixtureRole; position: Vec3; aim: PanTilt; mount: Mount; dmx: { universe: number; address: number; modeId: string } }
export interface FixtureGroup { id: Id; name: string; fixtureIds: Id[] }
export type MoodId = 'energique' | 'sombre' | 'melancolique' | 'joyeux' | 'planant' | 'agressif' | 'romantique'
export interface Section { id: Id; name: string; start: Beat; end: Beat; free: boolean }
export interface MeterChange { atBeat: number; beatsPerBar: number; denominator: 2 | 4 | 8 }   // atBeat entier
export interface TempoMarker { id: Id; atBeat: Beat; ratio: number }
export interface BeatGrid { beatTimes: number[]; meters: MeterChange[]; tempoMarkers: TempoMarker[] }
export interface Song { kind: 'reprise' | 'compo'; title: string; artist: string | null; mood: MoodId; audioFileName: string; durationSec: number; grid: BeatGrid; sections: Section[]; energyPerBeat: number[]; kicks: Beat[]; mode: 'majeur' | 'mineur' }
export type ParamId = 'intensity' | 'color' | 'colorTemp' | 'movement' | 'zoom' | 'strobe'
export type ParamValue = number | RGB | PanTilt
export interface Keyframe { id: Id; beat: Beat; value: ParamValue; curve: 'linear' | 'step' | 'ease' }
export type EffectId = 'niveau' | 'montee' | 'pulsation-temps' | 'flash' | 'chenillard' | 'couleur-fixe' | 'fondu-couleur' | 'strobe-kicks' | 'strobe-continu' | 'position-fixe' | 'cercle' | 'croises' | 'balayage'
export interface Clip { id: Id; effectId: EffectId; start: Beat; length: Beat; params: Record<string, number | string | RGB> }
export interface Lane { param: ParamId; clips: Clip[]; keyframes: Keyframe[] }
export interface Track { id: Id; target: { kind: 'fixture' | 'group'; id: Id }; lanes: Lane[]; expanded: boolean }
export interface Program { tracks: Track[] }
export type TabId = 'scene' | 'studio' | 'programmation' | 'live' | 'rendu'
export type Quality = 'basse' | 'moyenne' | 'haute'
export interface Project { schemaVersion: 1; id: Id; name: string; stage: Stage; members: Member[]; fixtures: Fixture[]; groups: FixtureGroup[]; song: Song | null; program: Program; ui: { lastTab: TabId; quality: Quality } }
export interface FixtureState { intensity: number; color: RGB; colorTemp: number | null; pan: number; tilt: number; zoom: number; strobeHz: number }
```

- `newId(): Id` (via `crypto.randomUUID()`).
- `VENUE_PRESETS: Record<VenueKind, Pick<Stage, 'width' | 'depth' | 'trussHeight'> & { crowdSize: number; audienceDepth: number }>` avec club 6×4 m, pont à 3,5 m, foule 40 sur 6 m ; salle 10×7 m, pont à 6 m, foule 150 sur 12 m ; plein-air 16×10 m, pont à 9 m, foule 400 sur 25 m.
- `createEmptyProject(name: string, venue?: VenueKind): Project` : venue par défaut `'salle'`, haze 0,4, décor `'noir'`, `crowdEnabled: true`, tout le reste vide, `lastTab: 'scene'`, `quality: 'moyenne'`.

- [ ] **Step 1 :** test : `createEmptyProject('Test')` a `schemaVersion === 1`, `stage.width === 10`, `song === null`, `program.tracks` vide, `ui.lastTab === 'scene'`. Deux appels donnent des `id` différents. `createEmptyProject('X', 'club').stage.trussHeight === 3.5`.
- [ ] **Step 2 :** `npx vitest run tests/core/model` → FAIL (module absent).
- [ ] **Step 3 :** implémenter les trois fichiers.
- [ ] **Step 4 :** `npx vitest run tests/core/model` → PASS.
- [ ] **Step 5 :** commit `feat(core): modèle de domaine`.

---

### Task 3 : Bibliothèque d'appareils et kits

**Files :**
- Create : `core/fixtures/library.ts`, `core/fixtures/kits.ts`
- Test : `tests/core/fixtures/kits.test.ts`

**Interfaces :**
- Consumes : types de la Task 2, `newId`.
- Produces :

```ts
export interface DmxMode { id: string; channels: { name: string; offset: number }[] }
export interface FixtureType { id: FixtureTypeId; label: string; defaultRole: FixtureRole; params: ParamId[]; beamAngle: { min: number; max: number }; panRange: number; tiltRange: number; dmxModes: DmxMode[] }
export const FIXTURE_TYPES: Record<FixtureTypeId, FixtureType>
export type KitLevel = 'debutant' | 'intermediaire' | 'pro'
export function buildKit(level: KitLevel, stage: Stage): { fixtures: Fixture[]; groups: FixtureGroup[] }
export function suggestKitLevel(venue: VenueKind): KitLevel   // club→debutant, salle→intermediaire, plein-air→pro
```

Libellés et rôles par défaut :

| Type | Libellé | Rôle | Paramètres | Faisceau | Pan / Tilt |
|---|---|---|---|---|---|
| `par-led` | PAR LED | `face` | intensity, color, strobe | 25° | 0 |
| `wash-led` | Wash LED | `contre-jour` | intensity, color, colorTemp | 40° | 0 |
| `lyre-wash` | Lyre wash | `mobile-wash` | tous | 10–50° | 540 / 270 |
| `lyre-spot` | Lyre spot | `mobile-spot` | tous | 12–30° | 540 / 270 |
| `lyre-beam` | Lyre beam | `mobile-beam` | intensity, color, movement, strobe | 2–4° | 540 / 270 |
| `strobe` | Strobe | `strobe` | intensity, strobe | 90° | 0 |
| `blinder` | Blinder | `blinder` | intensity, colorTemp | 60° | 0 |
| `barre-led` | Barre LED | `decor` | intensity, color, strobe | 30° | 0 |

Chaque type a au moins un mode DMX, avec des canaux nommés dans l'ordre usuel (dimmer, r, g, b, strobe, pan, pan fine, tilt…). Les adresses ne servent qu'en phase 3.

Contenu des kits (cumulatif) :
- **Débutant :** 4 `par-led` en face, sur un pont avant (z = +0,5) ; 2 `wash-led` au sol à l'arrière (z = −depth + 0,5).
- **Intermédiaire :** Débutant + 4 `lyre-wash` sur le pont arrière (z = −depth × 0,6), 2 `strobe` sur le pont arrière, 4 `barre-led` au sol à l'arrière.
- **Pro :** Intermédiaire + 4 `lyre-spot` sur le pont avant, 4 `lyre-beam` au sol à l'arrière, 2 `blinder` au nez de scène, au sol, tournés vers le public.

Placement : les appareils d'un même lot sont répartis à intervalles égaux sur 80 % de `stage.width`, centrés. Un groupe est créé par lot, nommé `"<Libellé pluriel> <emplacement> (×n)"`, par exemple `"Lyres wash fond (×4)"`. Les adresses DMX sont séquentielles dans l'univers 1, à partir de 1, sans chevauchement.

- [ ] **Step 1 :** tests :
  - `buildKit('debutant', salle).fixtures.length === 6`, `'intermediaire' → 16`, `'pro' → 26` ;
  - un groupe par lot, et chaque appareil est dans exactement un groupe ;
  - tous les appareils ont `|x| ≤ width/2` ;
  - les plages d'adresses DMX (adresse + nombre de canaux du mode) ne se chevauchent pas ;
  - `suggestKitLevel('club') === 'debutant'`.
- [ ] **Step 2 :** lancer → FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** lancer → PASS.
- [ ] **Step 5 :** commit `feat(core): bibliothèque d'appareils et kits`.

---

### Task 4 : Grille des temps (pulsations, mesures, métrique, marqueurs)

**Files :**
- Create : `core/time/beatGrid.ts`
- Test : `tests/core/time/beatGrid.test.ts`

**Interfaces :**
- Produces :

```ts
export function beatToSeconds(grid: BeatGrid, beat: Beat): number      // interpolation linéaire dans beatTimes ; extrapolation avec le 1er/dernier intervalle hors bornes
export function secondsToBeat(grid: BeatGrid, sec: number): Beat       // inverse exact de beatToSeconds
export function beatsPerBarAt(grid: BeatGrid, beat: Beat): number
export function barAt(grid: BeatGrid, beat: Beat): { bar: number; beatInBar: number }   // bar commence à 0
export function barStartBeat(grid: BeatGrid, bar: number): Beat
export function barCount(grid: BeatGrid): number
export function snapBeat(grid: BeatGrid, beat: Beat, mode: 'off' | 'beat' | 'bar' | 'half'): Beat
export function bpmAt(grid: BeatGrid, beat: Beat): number             // 60 / intervalle local
export function constantGrid(bpm: number, durationSec: number, offsetSec?: number): BeatGrid   // repli
export function setMeterFrom(grid: BeatGrid, atBeat: number, beatsPerBar: number, denominator: 2 | 4 | 8): BeatGrid  // remplace la métrique à partir de atBeat ; renvoie une nouvelle grille
```

Règle : changer la métrique ne déplace rien dans le temps, elle regroupe seulement les pulsations en mesures différentes. `meters[0].atBeat` vaut toujours 0.

- [ ] **Step 1 :** tests, avec `g = constantGrid(120, 60)` :
  - `beatToSeconds(g, 4) === 2` ;
  - `secondsToBeat(g, 3) === 6` ;
  - `beatToSeconds(g, -1) === -0.5` (extrapolation) ;
  - `barAt(g, 9) → {bar: 2, beatInBar: 1}` ;
  - après `setMeterFrom(g, 8, 6, 8)` : `barAt(·, 14) → {bar: 3, beatInBar: 0}` et `barStartBeat(·, 3) === 14` ;
  - `snapBeat(g, 5.6, 'bar') === 4` et `snapBeat(g, 5.6, 'beat') === 6` ;
  - avec une grille irrégulière (`beatTimes [0, 0.5, 1.1, 1.6]`) : `secondsToBeat(·, beatToSeconds(·, 2.3))` vaut 2.3 à 1e-9 près.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter. Recherche binaire dans `beatTimes` ; les mesures se calculent en parcourant `meters`.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(core): grille des temps`.

---

### Task 5 : Format de fichier `.show` et reprise de la scène d'un autre morceau

**Files :**
- Create : `core/project/fileFormat.ts`, `core/project/reuseRig.ts`
- Test : `tests/core/project/fileFormat.test.ts`

**Interfaces :**
- Produces :

```ts
export const CURRENT_SCHEMA_VERSION = 1
export class ShowFileError extends Error { constructor(public code: 'corrompu' | 'version-future' | 'audio-manquant', message: string) }
export function serializeShow(project: Project, audio: { name: string; bytes: Uint8Array } | null): Uint8Array   // zip fflate
export function parseShow(bytes: Uint8Array): { project: Project; audio: { name: string; bytes: Uint8Array } | null }
export function migrate(raw: unknown): Project    // version absente ou < actuelle → migre ; > actuelle → ShowFileError('version-future')
export function newSongProjectFromRig(source: Project, name: string): Project   // copie stage, members, fixtures, groups ; song null ; program vide ; nouvel id de projet ; id des membres, appareils et groupes CONSERVÉS (setlists : compatibilité et déplacements des musiciens en phase 3)
```

Messages d'erreur, en français et affichés tels quels :
- `corrompu` : « Ce fichier est endommagé ou n'est pas un projet LightJam. »
- `version-future` : « Ce projet a été créé avec une version plus récente de LightJam. Mettez l'application à jour pour l'ouvrir. »
- `audio-manquant` : « Le fichier audio du projet est introuvable dans le fichier. »

- [ ] **Step 1 :** tests :
  - aller-retour `parseShow(serializeShow(p, audio))` : projet égal en profondeur, octets audio identiques ;
  - un nom audio accentué (`Démo – répét.wav`) est conservé ;
  - des octets aléatoires → `ShowFileError` code `corrompu` ;
  - un zip tronqué de moitié → `corrompu` ;
  - un `project.json` avec `schemaVersion: 2` → `version-future` ;
  - `song` non nul sans fichier audio → `audio-manquant` ;
  - `newSongProjectFromRig` : membres, fixtures et groupes identiques (mêmes id), `song === null`, `program.tracks` vide, `id` de projet différent.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter avec `zipSync` / `unzipSync` de fflate. `project.json` est encodé en UTF-8.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(core): format .show`.

---

### Task 6 : Analyse audio, partie 1 — décodage, spectre, tempo, pulsations, temps forts, kicks

**Files :**
- Create : `core/analysis/wav.ts`, `spectrum.ts`, `tempo.ts`, `beats.ts`, `kicks.ts`, `tests/helpers/synth.ts`
- Test : `tests/core/analysis/rhythm.test.ts`, `tests/core/analysis/wav.test.ts`

**Interfaces :**
- Produces :

```ts
// wav.ts
export interface MonoAudio { samples: Float32Array; sampleRate: number }
export function decodeWav(bytes: Uint8Array): MonoAudio       // PCM 16/24 bits, float 32, mono/stéréo (moyenne des canaux) ; sinon throw Error('Format audio non reconnu')
export function encodeWav16(audio: MonoAudio): Uint8Array    // pour les tests et l'e2e
// spectrum.ts
export const FRAME = 2048
export interface Spectra { hopSec: number; mags: Float32Array[]; binHz: number }
export function computeSpectra(a: MonoAudio): Spectra         // fenêtre de Hann, hop = 512 échantillons (après rééchantillonnage simple à 22050 Hz)
export function spectralFlux(s: Spectra, loHz?: number, hiHz?: number): Float32Array   // flux du log-magnitude, demi-onde, normalisé à max 1
export function chromaPerFrame(s: Spectra): Float32Array[]    // 12 classes, 55–5000 Hz
// tempo.ts
export function estimateTempo(onset: Float32Array, hopSec: number): number | null   // BPM, null si pas de pulsation (pic d'autocorrélation < 0,1)
// beats.ts
export function trackBeats(onset: Float32Array, hopSec: number, bpm: number): number[]          // secondes
export function findDownbeatPhase(beatTimes: number[], lowFlux: Float32Array, hopSec: number, beatsPerBar: number): number  // 0..beatsPerBar-1
// kicks.ts
export function detectKicks(lowFlux: Float32Array, hopSec: number): number[]   // secondes
// tests/helpers/synth.ts
export function clickTrack(o: { bpm: number; bars: number; beatsPerBar?: number; sampleRate?: number; accentDownbeat?: boolean; amplitude?: number }): MonoAudio  // kick (sinus 60 Hz amorti, 80 ms) sur les temps 1 (et 3 si 4/4), hi-hat (bruit filtré, 30 ms) sur tous les temps
export function silence(sec: number, sampleRate?: number): MonoAudio
export function loudnessSteps(o: { bpm: number; barsPerStep: number; levels: number[] }): MonoAudio  // clickTrack avec amplitude par blocs
```

Algorithmes, à suivre :
- **Tempo :** autocorrélation de l'enveloppe d'onsets sur les décalages correspondant à 60–200 BPM, pondérée par une log-gaussienne centrée sur 120 BPM (σ = 1 octave). On retient le décalage maximal.
- **Pulsations :** programmation dynamique d'Ellis (2007). Période P = 60/bpm/hopSec trames. `score[t] = onset[t] + max_{τ∈[t−2P, t−P/2]} (score[τ] − 100·log((t−τ)/P)²)`. Retour en arrière depuis le meilleur score dans la dernière période.
- **Premier temps :** pour chaque phase k, on somme le flux basses fréquences (30–150 Hz) aux pulsations i ≡ k (mod beatsPerBar) et on prend la phase maximale. `analyzeSong` (Task 7) supprime ensuite les pulsations avant le premier temps fort, afin que la pulsation 0 soit un temps 1.
- **Kicks :** pics du flux 30–150 Hz au-dessus de `médiane locale (0,5 s) × 1,5 + 0,05`, espacés d'au moins 100 ms.

- [ ] **Step 1 :** tests :
  - **wav :** un aller-retour `decodeWav(encodeWav16(x))` reste à ±1/32768 près. Des en-têtes construits à la main en 24 bits, en float 32, en stéréo et à 48 kHz se décodent avec la bonne longueur et la bonne fréquence d'échantillonnage. `decodeWav(new Uint8Array([1,2,3]))` lève 'Format audio non reconnu'.
  - **rythme :**
    - `clickTrack({bpm: 120, bars: 16})` → `estimateTempo` dans [119, 121] ;
    - `trackBeats` : chaque pulsation à moins de 20 ms d'un vrai temps, et au moins 95 % des temps trouvés ;
    - `findDownbeatPhase` sur un clickTrack décalé d'un temps → phase 1 ;
    - `detectKicks` : nombre de kicks égal à 2 par mesure à ±2 près ;
    - 90 et 174 BPM → tempo à ±1,5 ;
    - `estimateTempo` sur `silence(10)` → `null`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter, en utilisant `fft.js` pour la FFT.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(analysis): décodage, tempo, pulsations, kicks`.

---

### Task 7 : Analyse audio, partie 2 — énergie, sections, mode, ambiance, `analyzeSong`

**Files :**
- Create : `core/analysis/sections.ts`, `keyMode.ts`, `mood.ts`, `analyzeSong.ts`
- Test : `tests/core/analysis/song.test.ts`

**Interfaces :**
- Consumes : Task 4 (`constantGrid`, `barStartBeat`, `secondsToBeat`) et Task 6.
- Produces :

```ts
export interface MoodDef { id: MoodId; label: string; palette: { base: RGB; accent: RGB; peak: RGB }; crowdEnergy: number }   // 0..1 : agressif 1, énergique 0.9, joyeux 0.8, sombre 0.5, romantique 0.4, mélancolique 0.3, planant 0.3
export const MOODS: Record<MoodId, MoodDef>   // libellés : Énergique, Sombre, Mélancolique, Joyeux, Planant, Agressif, Romantique
export function suggestMood(f: { meanEnergy: number; bpm: number; mode: 'majeur' | 'mineur' }): MoodId
export function detectMode(chroma: Float32Array[]): 'majeur' | 'mineur'    // profils Krumhansl-Kessler, 12 rotations, meilleure corrélation
export function segmentSections(barFeatures: number[][], barEnergy: number[]): { startBar: number; name: string }[]
export type AnalysisResult = Pick<Song, 'durationSec' | 'grid' | 'sections' | 'energyPerBeat' | 'kicks' | 'mode'> & { suggestedMood: MoodId; bpm: number; usedFallback: boolean }
export function analyzeSong(audio: MonoAudio): AnalysisResult
```

Règles :
- **Palettes** (base / accent / peak) :
  - Énergique : orange / blanc / rouge ;
  - Sombre : bleu nuit / violet / rouge sang ;
  - Mélancolique : bleu / cyan pâle / blanc chaud ;
  - Joyeux : jaune / magenta / cyan ;
  - Planant : violet / bleu / turquoise ;
  - Agressif : rouge / blanc / ambre ;
  - Romantique : rose / ambre / rouge.
- **`suggestMood`** (énergie moyenne normalisée 0..1, « forte » si ≥ 0,5) :
  - forte, mineur, bpm ≥ 140 → agressif ;
  - forte, mineur, sinon → sombre ;
  - forte, majeur, bpm ≥ 110 → énergique ;
  - forte, majeur, sinon → joyeux ;
  - faible, mineur, bpm < 100 → mélancolique ;
  - faible, mineur, sinon → sombre ;
  - faible, majeur, bpm < 90 → planant ;
  - faible, majeur, sinon → romantique.
- **Sections :**
  - On calcule, par mesure, un vecteur [énergie, part des basses, chroma×12].
  - Les frontières candidates tombent toutes les 4 mesures.
  - La nouveauté d'une frontière est la distance euclidienne entre les moyennes des 4 mesures avant et des 4 mesures après.
  - On garde les candidates dont la nouveauté dépasse moyenne + 0,5 σ, avec des segments d'au moins 4 mesures.
  - Nommage :
    - premier segment « Intro » si son énergie est sous la médiane des segments ;
    - dernier segment « Outro » sous la même condition ;
    - les autres : énergie ≥ médiane → « Refrain n », sinon → « Couplet n », numérotés dans l'ordre (le numéro n'apparaît que s'il y en a plusieurs).
- **`analyzeSong`** :
  - métrique 4/4 par défaut ;
  - `energyPerBeat` = RMS entre pulsations, normalisé au maximum ;
  - kicks convertis en `Beat` ;
  - repli (`usedFallback: true`) si le tempo est `null` : `constantGrid(120, durée)`, sections de 8 mesures nommées « Partie n », mode `majeur`, ambiance `planant`.

- [ ] **Step 1 :** tests :
  - `suggestMood` : un cas par ligne de la table (8 cas) ;
  - `detectMode` sur un chroma artificiel de do majeur → `majeur`, de la mineur → `mineur` ;
  - `analyzeSong(loudnessSteps({bpm: 120, barsPerStep: 16, levels: [0.2, 1, 0.2, 1]}))` → 4 sections, frontières aux mesures 16, 32 et 48 (±1 mesure), noms `['Intro', 'Refrain 1', 'Couplet', 'Refrain 2']`, `bpm` dans [119, 121] ;
  - `analyzeSong(silence(20))` → `usedFallback === true`, au moins 1 section, aucune exception ;
  - les sections couvrent [0, dernière pulsation] sans trou ni chevauchement.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(analysis): sections, mode, ambiance`.

---

### Task 8 : Effets et calcul de l'état d'un appareil

**Files :**
- Create : `core/effects/registry.ts`, `core/effects/evaluate.ts`
- Test : `tests/core/effects/evaluate.test.ts`

**Interfaces :**
- Consumes : Tasks 2, 3, 4.
- Produces :

```ts
export interface EffectCtx { t: Beat; length: Beat; beatsPerBar: number; index: number; count: number; kicksInClip: Beat[]; params: Clip['params'] }   // t relatif au début du clip ; index/count = rang de l'appareil dans le groupe ciblé
export interface EffectDef { id: EffectId; label: string; param: ParamId; rhythmic: boolean; defaults: Clip['params']; evaluate(ctx: EffectCtx): ParamValue }
export const EFFECTS: Record<EffectId, EffectDef>
export function evaluateFixtureState(project: Project, fixtureId: Id, beat: Beat): FixtureState
```

Effets (libellé, paramètre visé, rythmique ou non, réglages) :

| Effet | Libellé | Paramètre | Rythmique | Réglages |
|---|---|---|---|---|
| `niveau` | Niveau | intensity | non | `level` |
| `montee` | Montée | intensity | non | `from`, `to` |
| `pulsation-temps` | Pulsation sur les temps | intensity | oui | `depth` ; décroissance exponentielle à chaque temps |
| `flash` | Flash | intensity | oui | 1 au premier temps, décroît sur 1 temps |
| `chenillard` | Chenillard | intensity | oui | `direction` (`'g-d'` ou `'d-g'`), `beatsPerStep` ; l'appareil d'index `i` est allumé quand `floor(t/beatsPerStep) % count == i` |
| `couleur-fixe` | Couleur fixe | color | non | `color` |
| `fondu-couleur` | Fondu de couleur | color | non | `from`, `to` (linéaire sur la durée du clip) |
| `strobe-kicks` | Strobe sur les kicks | strobe | oui | 15 Hz pendant 1/8 de temps après chaque kick, sinon 0 |
| `strobe-continu` | Strobe continu | strobe | oui | `hz` |
| `position-fixe` | Position fixe | movement | non | `pan`, `tilt` |
| `cercle` | Cercle | movement | oui | `barsPerTurn`, `amplitude`, `spread` (déphasage par index) |
| `croises` | Croisés | movement | oui | pan alterné ±`amplitude` selon la parité de l'index, bascule toutes les `bars` mesures |
| `balayage` | Balayage | movement | oui | sinus en pan sur `barsPerSweep` |

Le mouvement s'ajoute à l'orientation de repos `fixture.aim`.

Résolution de `evaluateFixtureState`, paramètre par paramètre :
1. On cherche la piste de l'appareil. Si une de ses lignes pour ce paramètre a un clip qui couvre `beat` (`start ≤ beat < start + length`), on prend la valeur du clip. Sinon, si `beat` est dans l'étendue de ses keyframes, on interpole. Après le dernier keyframe, la dernière valeur est maintenue.
2. Sinon, même chose sur les pistes des groupes qui contiennent l'appareil. Si plusieurs groupes répondent, la dernière piste dans l'ordre de `program.tracks` l'emporte.
3. Sinon, valeur par défaut : intensité 0, couleur blanche, `colorTemp` null, pan/tilt = `aim`, zoom = milieu de `beamAngle`, strobe 0.

Interpolation : `linear` (linéaire), `step` (maintien de la valeur précédente), `ease` (smoothstep). Une couleur s'interpole composante par composante, un mouvement aussi.

- [ ] **Step 1 :** tests :
  - un groupe de 4 avec le clip `niveau 0.8` sur [0, 16), et l'appareil 2 avec son propre clip `niveau 0.2` sur [4, 8) → l'appareil 2 donne 0.2 à 5 et 0.8 à 9, l'appareil 1 donne 0.8 à 5 ;
  - keyframes 0 → 0 et 4 → 1 en `linear` → 0.5 à 2 ; en `step` → 0 à 3.9 ; maintien à 1 à 10 ;
  - `chenillard` avec 4 appareils et `beatsPerStep` 1 → à 2,5, seul l'index 2 est allumé ;
  - `strobe-kicks` avec un kick à 3 → `strobeHz` 15 à 3,05 et 0 à 3,5 ;
  - un appareil sans piste → valeurs par défaut ;
  - `fondu-couleur` rouge → bleu sur 8 temps → à 4, r = b = 0,5.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(core): effets et évaluation`.

---

### Task 9 : Programmation automatique

**Files :**
- Create : `core/autoprog/generate.ts`, `core/autoprog/energy.ts`
- Test : `tests/core/autoprog/generate.test.ts`

**Interfaces :**
- Consumes : `MOODS` (Task 7), `EFFECTS` (Task 8), `FIXTURE_TYPES`, `buildKit` (Task 3).
- Produces :
  - `generateProgram(project: Project): Program`. Lève une erreur si `project.song` est null.
  - dans `core/autoprog/energy.ts` : `export type EnergyClass = 'basse' | 'moyenne' | 'haute'` et `export function sectionEnergyClasses(song: Song): Record<Id, EnergyClass>`, qui applique la règle des classes ci-dessous. Elle est réutilisée par la Task 12b.

Règles :
- **Pistes :** une piste par groupe. Un appareil hors de tout groupe a sa propre piste. Lignes créées pour chaque paramètre supporté par le type.
- **Classe d'énergie de chaque section :**
  - énergie moyenne de la section comparée aux tiers des sections : `basse`, `moyenne` ou `haute` ;
  - Intro et Outro forcées en `basse` ;
  - une section `free` n'a que des effets non rythmiques.
- **Couleurs :** `base`, `accent` et `peak` viennent de la palette de l'ambiance.
- **Clips :** un par section et par ligne, couvrant exactement la section. Pas de clip vide : si la règle dit « rien », on ne pose pas de clip.

| Rôle | basse | moyenne | haute |
|---|---|---|---|
| `face` | niveau 0.5, couleur base | niveau 0.7, couleur base | niveau 0.9, fondu base→accent |
| `contre-jour` | niveau 0.4, accent | niveau 0.6, accent | niveau 1, peak |
| `mobile-wash` | niveau 0.4, accent, position-fixe | niveau 0.7, accent, cercle 1 tour/mesure | niveau 1, peak, croisés |
| `mobile-spot`, `mobile-beam` | rien | niveau 0.7, base, balayage 2 mesures | niveau 1, peak, croisés |
| `strobe` | rien | rien | strobe-kicks + niveau 1 |
| `blinder` | rien | rien | flash au début de la section |
| `decor` | niveau 0.3, base | chenillard g-d 1 temps, accent | pulsation-temps, peak |

- [ ] **Step 1 :** tests (projet avec le kit Pro et une song synthétique de 4 sections dont l'énergie est connue : Intro basse, Couplet moyenne, Refrain haute, Outro basse) :
  - aucun clip `strobe-kicks` hors de la section haute ;
  - aucun clip rythmique dans une section `free` ;
  - aucun chevauchement de clips sur une même ligne ;
  - tous les clips dans [0, fin de la dernière section] ;
  - les lignes `color` du Refrain contiennent la couleur `peak` de l'ambiance (pour `contre-jour`) ;
  - le nombre de pistes égale le nombre de groupes ;
  - `generateProgram` sans song lève une erreur ;
  - `sectionEnergyClasses` : Intro et Outro sont `basse`, et le Refrain est `haute`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter (table de règles en données, pas en `if` imbriqués).
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(core): programmation automatique`.

---

### Task 10 : Stores (projet + interface) avec annuler / rétablir

**Files :**
- Create : `store/projectStore.ts`, `store/uiStore.ts`
- Test : `tests/store/projectStore.test.ts`, `tests/store/uiStore.test.ts`

**Interfaces :**
- Consumes : Tasks 2 à 9.
- Produces : `createProjectStore(initial?: Project)`, un store zustand vanilla `createStore` avec un hook `useProjectStore` exporté. État : `{ project: Project; audio: { name: string; bytes: Uint8Array } | null; filePath: string | null; dirty: boolean }`. Actions :
  - **scène :** `setStage(patch)` ;
  - **membres :** `addMember(m)`, `updateMember(id, patch)`, `removeMember(id)` ;
  - **appareils :** `addFixture(typeId, position)`, `updateFixture(id, patch)`, `removeFixture(id)` ;
  - **kits :** `applyKit(level)` (remplace les appareils et les groupes, efface les pistes orphelines) ;
  - **groupes :** `createGroup(name, fixtureIds)`, `updateGroup(id, patch)`, `removeGroup(id)` ;
  - **morceau :** `setSong(song, audio)`, `updateSong(patch)` ;
  - **sections :** `renameSection(id, name)`, `moveSectionBoundary(id, newStart)`, `splitSection(atBeat)`, `removeSection(id)` (fusion avec la précédente, ou avec la suivante si c'est la première), `setSectionFree(id, free)` ;
  - **grille :** `setMeter(atBeat, beatsPerBar, denominator)`, `addTempoMarker(atBeat, ratio)`, `removeTempoMarker(id)` ;
  - **programmation :** `setProgram(p)`, `regenerateProgram()`, `addClip(trackId, param, clip)`, `updateClip(clipId, patch)`, `removeClip(clipId)`, `addKeyframe(trackId, param, kf)`, `updateKeyframe(id, patch)`, `removeKeyframe(id)`, `toggleTrackExpanded(trackId)`, `addTrackFor(target)` ;
  - **historique :** `undo()`, `redo()` ;
  - **fichier :** `loadFrom(project, audio, filePath)`, `markSaved(filePath)`.

  Toute action qui modifie le projet empile un instantané (`structuredClone`, 200 au maximum), vide la pile « rétablir » et passe `dirty` à true. `loadFrom` vide l'historique.
- `createUiStore()` / `useUiStore`. État : `{ activeTab: TabId; selection: { kind: 'fixture' | 'group' | 'member' | 'clip' | 'keyframe' | 'section'; id: Id }[]; playheadBeat: Beat; playing: boolean; loop: { start: Beat; end: Beat } | null; snap: 'off' | 'beat' | 'bar' | 'half'; timelineZoom: number }`. Actions : `setTab`, `select(items, additive?)`, `clearSelection`, `setPlayhead`, `setPlaying`, `setLoop`, `setSnap`, `setZoom`.

- [ ] **Step 1 :** tests :
  - `removeFixture` sur un appareil d'un groupe : il disparaît de `group.fixtureIds`, et sa piste propre est supprimée ;
  - `removeGroup` supprime la piste du groupe ;
  - `removeSection(B)` dans [A, B, C] → A s'étend jusqu'à la fin de B, et C est inchangée ;
  - `removeSection(A)` → B commence à 0 ;
  - `moveSectionBoundary` ne peut pas rendre une section de longueur nulle ou négative (borne au minimum à 1 temps) ;
  - `undo` après `addClip` retire le clip, et `redo` le remet ;
  - `dirty` vaut false après `markSaved` et true après n'importe quelle action ;
  - `applyKit('pro')` donne 26 appareils, et `regenerateProgram()` produit des pistes ;
  - uiStore : `select([x], true)` ajoute, `select([x])` remplace ;
  - changer d'onglet conserve `selection` et `playheadBeat`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(store): stores projet et interface`.

---

### Task 11 : Fichiers (ouvrir, enregistrer), dépôt du WAV, questions et proposition de kit

**Files :**
- Modify : `src/main/index.ts`, `src/preload/index.ts`
- Create : `src/preload/api.d.ts`, `audio/analysisWorker.ts`, `audio/importSong.ts`, `ui/dialogs/SongQuestions.tsx`, `ui/dialogs/KitProposal.tsx`, `ui/dialogs/UnsavedPrompt.ts`
- Test : `tests/audio/importSong.test.ts`, `tests/ui/SongQuestions.test.tsx`, `tests/ui/unsaved.test.ts`

**Interfaces :**
- `window.api` (exposé par le preload) :

```ts
interface LightJamApi {
  openShow(): Promise<{ path: string; bytes: Uint8Array } | null>
  saveShow(bytes: Uint8Array, path: string | null): Promise<string | null>   // path null → boîte « Enregistrer sous », filtre *.show
  pickAudio(): Promise<{ name: string; bytes: Uint8Array } | null>          // filtre *.wav
  setDirty(dirty: boolean): void
  onCloseRequested(cb: () => void): void      // le main demande au renderer de gérer la fermeture si dirty
  confirmClose(): void                         // le renderer autorise la fermeture
}
```

- `importSong(file: { name: string; bytes: Uint8Array }, analyze: (a: MonoAudio) => Promise<AnalysisResult>): Promise<{ analysis: AnalysisResult; audio: { name: string; bytes: Uint8Array } }>`. Elle lève `Error('Format audio non reconnu')` si `decodeWav` échoue. En production, `analyze` passe par `analysisWorker.ts`.
- `askUnsaved(dirty: boolean, prompt: () => Promise<'enregistrer' | 'ignorer' | 'annuler'>, save: () => Promise<boolean>): Promise<boolean>` (true = on peut continuer). Elle sert à la fermeture et à « Ouvrir ».
- `SongQuestions` (props `{ suggestedMood: MoodId; defaultTitle: string; onDone(r: { kind: 'reprise' | 'compo'; title: string; artist: string | null; mood: MoodId }): void }`) :
  - boutons radio « Reprise » / « Compo » ;
  - champs « Titre » et « Artiste original » (ce dernier seulement pour une reprise) ;
  - liste des 7 ambiances, la suggestion présélectionnée et marquée « suggérée » ;
  - bouton « Générer l'éclairage ».
- `KitProposal` : affiché si `project.fixtures` est vide après les questions. Texte : « Aucun appareil sur scène. Je te propose le kit *<niveau>* adapté à ce lieu. » Boutons « Utiliser ce kit » et « Choisir un autre kit », avec un choix parmi les 3 niveaux.

Parcours après le dépôt d'un WAV (sur toute la fenêtre) ou « Importer un morceau » :
1. `importSong`.
2. `SongQuestions`.
3. `setSong`.
4. `KitProposal` si besoin, puis `applyKit`.
5. `regenerateProgram`.

Pendant l'analyse, un indicateur « Analyse du morceau… » s'affiche. Si `usedFallback` vaut true, un bandeau indique : « Tempo non détecté : grille à 120 BPM par défaut, ajuste-la dans la timeline. »

Fermeture : le main intercepte `close` quand `dirty` vaut true et appelle `onCloseRequested`. Le renderer passe par `askUnsaved`. La boîte de dialogue est native : titre « Enregistrer les modifications ? », boutons Enregistrer / Ne pas enregistrer / Annuler.

- [ ] **Step 1 :** tests :
  - `importSong` avec un WAV de `clickTrack` et un `analyze` factice → renvoie l'analyse, et le nom est conservé ;
  - avec des octets invalides → rejette avec 'Format audio non reconnu' ;
  - `askUnsaved(false, …)` → true sans appeler `prompt` ;
  - `askUnsaved(true, 'annuler')` → false ;
  - `askUnsaved(true, 'enregistrer')` avec `save` → false → false (l'enregistrement a été annulé) ;
  - `askUnsaved(true, 'ignorer')` → true ;
  - `SongQuestions` (jsdom) : l'ambiance suggérée est cochée ; choisir « Compo » masque « Artiste original » ; le clic sur « Générer l'éclairage » appelle `onDone` avec les valeurs saisies.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter (IPC via `ipcMain.handle` et `dialog`).
- [ ] **Step 4 :** PASS, puis vérification manuelle avec `npm run dev` : déposer un WAV réel, répondre aux questions, voir le kit proposé.
- [ ] **Step 5 :** commit `feat: import audio, fichiers .show, confirmation de fermeture`.

---

### Task 12 : Scène 3D

**Files :**
- Create : `three/StageView.tsx`, `Venue.tsx`, `MemberFigure.tsx`, `FixtureModel.tsx`, `Beam.tsx`, `beamProps.ts`, `cameraPresets.ts`, `quality.ts`
- Test : `tests/three/beamProps.test.ts`

**Interfaces :**
- Consumes : `evaluateFixtureState`, les stores.
- Produces :
  - `<StageView compact?: boolean showCameraButtons?: boolean />`. Lit le projet et `playheadBeat`, et calcule l'état de chaque appareil dans `useFrame`, sans re-render React. Un clic sur un appareil ou un membre appelle `select`.
  - `beamProps(state: FixtureState, type: FixtureType, time: number): { visible: boolean; color: RGB; opacity: number; angleDeg: number; direction: Vec3 }`. Le strobe se traduit en `visible` alterné selon `strobeHz` et `time`, et l'intensité 0 donne `visible: false`.
  - `CAMERA_PRESETS: Record<'face' | 'cote' | 'plongee', { position: Vec3; target: Vec3 }>`, relatifs aux dimensions de la scène, plus le mode « Libre » (OrbitControls de drei).
  - `QUALITY_SETTINGS: Record<Quality, { dpr: number; beamSegments: number; shadows: boolean; reflections: boolean }>` : basse = {1, 16, false, false}, moyenne = {1.25, 32, false, true}, haute = {2, 64, true, true}.

Rendu :
- **Lieu :** sol réfléchissant (en qualité moyenne et haute) ; décor selon `stage.decor` ; ponts aux hauteurs des appareils.
- **Membres :** silhouettes stylisées avec l'instrument en forme simple (pied de micro, guitare, batterie).
- **Faisceaux :** `Beam` est un cône ouvert, en matériau additif, avec un dégradé d'opacité le long de l'axe, multiplié par `stage.haze`. Une tache au sol est projetée à l'intersection avec y = 0.

- [ ] **Step 1 :** tests `beamProps` :
  - intensité 0 → non visible ;
  - `strobeHz` 10 → visible à t = 0,01 et invisible à t = 0,06 ;
  - pan 90° et tilt 0 sur un appareil qui vise le sol → la direction tourne autour de y ;
  - `angleDeg` = `state.zoom`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS, puis vérification manuelle : le kit Pro avec une programmation générée s'anime en lecture, les 3 points de vue et la caméra libre fonctionnent, et le changement de qualité s'applique tout de suite.
- [ ] **Step 5 :** commit `feat(3d): scène 3D`.

---

### Task 12b : Personnages animés — musiciens et foule

**Files :**
- Create : `core/anim/dance.ts`, `three/Crowd.tsx`
- Modify : `three/MemberFigure.tsx`, `three/StageView.tsx`, `three/Venue.tsx`
- Test : `tests/core/anim/dance.test.ts`

**Interfaces :**
- Consumes : `beatToSeconds`/`secondsToBeat`/`barAt` (Task 4), `MOODS[].crowdEnergy` (Task 7), `VENUE_PRESETS` (Task 2), `QUALITY_SETTINGS` (Task 12), `EnergyClass` et `sectionEnergyClasses` (Task 9, `core/autoprog/energy.ts`).
- Produces :

```ts
export interface Pose { lift: number; sway: number; armsUp: number; headBob: number }   // lift en mètres (≥ 0), sway en radians, armsUp/headBob 0..1
export function musicianPose(o: { beat: Beat; energy: EnergyClass; free: boolean; instrument: Instrument; seed: number }): Pose
export function crowdPose(o: { beat: Beat; energy: EnergyClass; free: boolean; moodEnergy: number; seed: number }): Pose
export function crowdCount(venue: VenueKind, quality: Quality): number   // round(crowdSize × {basse: .25, moyenne: .6, haute: 1})
export function crowdLayout(count: number, stage: Stage, audienceDepth: number, seed: number): Vec3[]   // positions devant la scène (z > 0,5), espacement min 0,45 m, densité plus forte près de la scène
```

Règles des poses :
- **Musiciens, sauf batterie :** `lift = A × max(0, sin(π × fraction du temps))`, avec A = 0,02 m (basse), 0,06 m (moyenne) ou 0,15 m (haute). `headBob` sur chaque temps.
- **Batterie :** `lift = 0`, `headBob` et `sway` seulement.
- **Section sans tempo :** `lift = 0`, et `sway` lent (période 4 s, calculée sur les secondes, pas sur les temps).
- **Foule :** énergie e = clamp(moodEnergy × {basse: 0,5, moyenne: 0,8, haute: 1,2}, 0, 1). Saut A = 0,25 × e m si e > 0,6, sinon balancement seul. `armsUp` = 1 si e > 0,85 et section haute. Chaque personne a un déphasage de ±0,1 temps et une amplitude ×0,8–1,2, tirés de `seed`.
- **Rendu :** `Crowd` dessine des silhouettes simples en `InstancedMesh`, avec une matrice par instance à chaque frame. Absent si `stage.crowdEnabled` est false.

- [ ] **Step 1 :** tests :
  - `musicianPose` d'un guitariste : au temps entier → `lift` vaut 0 ; au demi-temps en section haute → `lift` ≈ 0,15 ;
  - la batterie a toujours `lift === 0` ;
  - en section `free`, `lift === 0` ;
  - `crowdPose` avec `moodEnergy` 1 en section haute → `armsUp === 1` ; avec `moodEnergy` 0,3 → `lift` max < 0,01 ;
  - deux seeds différents donnent des poses différentes au même temps ;
  - `crowdCount('salle', 'moyenne') === 90` ;
  - `crowdLayout` : toutes les positions ont z > 0,5, et deux positions quelconques sont à au moins 0,45 m l'une de l'autre.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS, puis vérification manuelle : en lecture, les musiciens sautent sur les temps, et la foule est plus agitée sur une ambiance Agressif que Planant.
- [ ] **Step 5 :** commit `feat(3d): musiciens et foule animés`.

---

### Task 13 : Timeline et lecture

**Files :**
- Create : `audio/player.ts`, `ui/timeline/geometry.ts` et les composants `ui/timeline/*.tsx` listés plus haut
- Test : `tests/ui/timeline/geometry.test.ts`, `tests/ui/timeline/Timeline.test.tsx`

**Interfaces :**
- Produces :
  - `createPlayer(): { load(bytes: Uint8Array): Promise<void>; play(fromSec: number): void; pause(): void; currentSec(): number; onEnded(cb: () => void): void }` (Web Audio). Un appel `requestAnimationFrame` met à jour `uiStore.playheadBeat` via `secondsToBeat`. Une boucle active fait revenir la lecture à `loop.start` en atteignant `loop.end`.
  - `geometry.ts` : `beatToX(beat, view: { zoom: number; scrollBeat: number }): number` (zoom = pixels par temps), `xToBeat(x, view)`, `visibleBars(grid, view, widthPx): { bar: number; beat: Beat; x: number }[]`, `clipRect(clip, view): { x: number; w: number }`.
  - `<Timeline height?: number compact?: boolean />` affiche, de haut en bas :
    - la règle des mesures ;
    - la ligne des sections : double-clic pour renommer, glisser une frontière, clic droit → « Couper ici », « Supprimer », « Section sans tempo » ;
    - la ligne tempo / métrique : clic droit → « Changer la mesure ici… », « Marqueur de tempo… » (rapport ×0,5, ×2 ou valeur libre) ;
    - la forme d'onde ;
    - les pistes dépliables, avec une ligne par paramètre.

Interactions de la timeline :
- **Clips :** glisser pour déplacer, bords pour redimensionner, avec l'aimantation choisie (barre d'outils : Off, Temps, ½ temps, Mesure). Double-clic sur une ligne vide → menu des effets compatibles avec ce paramètre.
- **Keyframes :** Alt+clic sur une ligne → ajouter ; glisser pour déplacer ; clic droit → courbe.
- **Suppression :** `Suppr` supprime la sélection.
- **Raccourcis :** `Ctrl+Z` et `Ctrl+Y` pour annuler et rétablir, `Espace` pour lecture/pause.
- **Navigation :** clic sur la règle → déplacer la tête de lecture ; Maj+glisser sur la règle → définir la boucle ; molette + Ctrl → zoom.
- Les noms de pistes affichent le nom du groupe ou de l'appareil, et la sélection est synchronisée avec `uiStore`.

- [ ] **Step 1 :** tests :
  - `geometry` : `xToBeat(beatToX(b))` donne b, et `visibleBars` respecte un changement de métrique en 6/8 (mesure 3 au temps 14 avec la grille de la Task 4) ;
  - `Timeline` (jsdom, projet de test) :
    - glisser un clip de +3,4 temps avec l'aimantation « Temps » → `start` augmenté de 3 ;
    - `Suppr` sur un clip sélectionné le supprime ;
    - double-clic sur le nom d'une section, puis saisie de « Pont » → la section est renommée ;
    - `Ctrl+Z` annule ;
    - le clic sur une piste sélectionne le groupe dans `uiStore`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter (DOM + SVG pour les courbes, sans canvas, pour rester testable).
- [ ] **Step 4 :** PASS, puis vérification manuelle : lecture synchronisée avec la 3D, et boucle fonctionnelle.
- [ ] **Step 5 :** commit `feat(ui): timeline et lecture`.

---

### Task 14 : Panneaux — bibliothèque, inspecteur, plan vu de dessus, fil d'étapes

**Files :**
- Create : `ui/panels/Library.tsx`, `Inspector.tsx`, `PlanView.tsx`, `StepRail.tsx`
- Test : `tests/ui/panels.test.tsx`

**Interfaces :**
- `Library`, en onglets :
  - **Lieu :** type de lieu, dimensions, décor, curseur de brume, case « Afficher la foule ».
  - **Groupe :** ajouter un membre (nom + instrument), liste.
  - **Appareils :** les 3 kits avec leur contenu résumé, puis la bibliothèque des 8 types. Clic → ajout au centre de la scène.
  - **Effets :** liste glissable vers une ligne de la timeline.
- `Inspector` montre la sélection courante :
  - **appareil :** nom, type, rôle (modifiable), position x/y/z, orientation, accroche, adresse DMX (affichée, éditable, sans effet en phase 1) ;
  - **groupe :** nom et membres ;
  - **membre :** nom, instrument, position ;
  - **clip :** effet et réglages (curseurs et sélecteurs de couleur générés depuis `EffectDef.defaults`) ;
  - **section :** nom, sans tempo, métrique ;
  - **rien :** réglages du morceau (titre, artiste, ambiance, avec le bouton « Régénérer l'éclairage » qui demande confirmation : « Remplacer toute la programmation actuelle ? »).
- `PlanView` : vue de dessus en SVG, à l'échelle de la scène, avec appareils (pastille de la couleur courante), membres (icône d'instrument) et la mention PUBLIC en bas. Clic = sélection, Maj+clic = ajout à la sélection, glisser = déplacer (appelle `updateFixture` / `updateMember`). Bouton « Grouper la sélection ».
- `StepRail` : étapes « Scène, Groupe, Lumières, Morceau, Programmation, Rendu, Live ». Une étape est ✓ quand :
  - Scène : toujours ;
  - Groupe : au moins un membre ;
  - Lumières : au moins un appareil ;
  - Morceau : `song` non nul ;
  - Programmation : au moins un clip.

  Rendu et Live sont grisés en phase 1. Un clic ouvre le panneau correspondant de la Library ou le dépôt audio.

- [ ] **Step 1 :** tests (jsdom) :
  - `StepRail` : sur un projet vide, seule Scène a ✓ ; avec song et clips, cinq ✓ ;
  - `PlanView` : clic sur une pastille → `uiStore.selection` contient l'appareil ; glisser de 50 px → `updateFixture` appelé avec un x changé ;
  - `Inspector` d'un clip `cercle` : il affiche les curseurs `barsPerTurn`, `amplitude` et `spread`, et en modifier un appelle `updateClip` ;
  - « Régénérer l'éclairage » demande confirmation.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(ui): panneaux`.

---

### Task 15 : Onglets et barre du haut

**Files :**
- Create : `ui/TopBar.tsx`, `ui/tabs/SceneTab.tsx`, `StudioTab.tsx`, `ProgrammingTab.tsx`
- Modify : `App.tsx`
- Test : `tests/ui/tabs.test.tsx`

**Interfaces :** les dispositions reprennent les maquettes de `.superpowers/brainstorm/402-1797619616/content/interface-principale-v2.html`.
- **TopBar :**
  - logo ; menu Fichier : Nouveau, Nouveau morceau avec la même scène… (`newSongProjectFromRig`), Ouvrir…, Enregistrer, Enregistrer sous…, Importer un morceau… ;
  - onglets Scène, Studio, Programmation, et Live / Rendu désactivés avec l'infobulle « Bientôt » ;
  - transport : ⏮, ▶/⏸, boucle ; position `mesure.temps` et BPM local (`bpmAt`) ; mesure courante (ex. `4/4`) ;
  - sélecteur Qualité ; bouton Annuler / Rétablir.
- **SceneTab** : `StageView` plein cadre, puis par-dessus et dans des panneaux flottants : `StepRail` en haut, palette d'outils à gauche, `Inspector` compact à droite si une sélection existe. `Timeline compact` en tiroir en bas, repliable et agrandissable.
- **StudioTab** : grille avec `Library` à gauche (210 px), `StageView` au centre, `Inspector` à droite (230 px), et `Timeline` en bas sur toute la largeur (≈ 40 % de la hauteur, redimensionnable).
- **ProgrammingTab** : `PlanView` en haut à gauche (260 px), `StageView compact` en haut à droite avec un bouton « Plein écran » qui bascule vers l'onglet Scène, et `Timeline` sur environ 70 % de la hauteur.
- **Règles :**
  - l'onglet actif est enregistré dans `project.ui.lastTab` ;
  - un nouveau projet s'ouvre sur Scène, un projet chargé sur son `lastTab` ;
  - la sélection et la tête de lecture sont partagées entre les onglets (stores) ;
  - une seule instance du player.

- [ ] **Step 1 :** tests (jsdom, `StageView` remplacé par un mock) :
  - un nouveau projet affiche SceneTab ;
  - `loadFrom` d'un projet avec `lastTab: 'programmation'` affiche ProgrammingTab ;
  - sélectionner un groupe dans Studio puis passer à Programmation → la piste du groupe est surlignée ;
  - les onglets Live et Rendu sont `disabled`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** PASS, puis vérification manuelle des trois onglets en fenêtre 1366×768 et 1920×1080.
- [ ] **Step 5 :** commit `feat(ui): onglets Scène / Studio / Programmation`.

---

### Task 16 : Test de bout en bout et build Windows

**Files :**
- Create : `tests/e2e/app.spec.ts`, `playwright.config.ts`
- Modify : `package.json` (scripts `test:e2e`, `build:win`)

**Interfaces :** Playwright `_electron.launch` sur le build (`out/main/index.js`). Les boîtes de dialogue natives sont remplacées par `electronApp.evaluate(({ dialog }) => { dialog.showOpenDialog = …; dialog.showSaveDialog = … })`.

- [ ] **Step 1 :** écrire le scénario :
  1. lancement → l'onglet Scène est visible ;
  2. Fichier → Importer un morceau, avec un WAV `clickTrack` de 120 BPM et 32 mesures écrit dans un dossier temporaire ;
  3. le dialogue des questions apparaît ; choisir « Compo », titre « Test » → « Générer l'éclairage » ;
  4. la proposition de kit apparaît → « Utiliser ce kit » ;
  5. onglet Programmation → au moins 3 pistes visibles, et le BPM affiché vaut 120 ;
  6. Fichier → Enregistrer sous dans le dossier temporaire → le fichier `.show` existe ;
  7. Fichier → Nouveau, puis Ouvrir ce fichier → mêmes pistes, et l'onglet rouvert est Programmation.
- [ ] **Step 2 :** `npm run build && npm run test:e2e` → PASS.
- [ ] **Step 3 :** configurer `electron-builder` (déjà présent dans le template) pour une cible Windows NSIS, nom de produit « LightJam ». `npm run build:win` doit produire l'installeur dans `dist/`.
- [ ] **Step 4 :** vérification manuelle : installer, déposer un vrai enregistrement du groupe, enregistrer, rouvrir.
- [ ] **Step 5 :** commit `test: bout en bout + build Windows`.

---

## Couverture de la spec

| Spec | Task |
|---|---|
| Lieu, environnement, brume | 2, 12, 14 |
| Groupe et instruments | 2, 12, 14 |
| Appareils par rôle, kits | 3, 14 |
| Dépôt WAV, analyse, BPM | 6, 7, 11 |
| Questions reprise/compo et ambiance | 7, 11 |
| Programmation par défaut, proposition de kit si scène vide | 9, 11 |
| Timeline (pistes, lignes, groupes, clips, keyframes, aimantation, boucle) | 8, 13 |
| Sections éditables, métrique, marqueurs de tempo, sections sans tempo | 4, 10, 13 |
| Kicks relevés | 6, 7, 8 |
| 3D en direct, points de vue, qualité | 12 |
| Musiciens qui sautillent, foule qui danse selon l'ambiance | 12b |
| Fichier `.show`, partage, reprise de la scène | 5, 11, 15 |
| Onglets et règles d'ouverture | 15 |
| Préparation DMX (profils, adresses) | 3 (données), 14 (affichage) |
