export type Id = string
export type Beat = number
export interface Vec3 { x: number; y: number; z: number }  // mètres ; x gauche→droite vu du public, y hauteur, z = 0 au nez de scène, négatif vers le fond
export interface RGB { r: number; g: number; b: number }    // 0..1
export interface PanTilt { pan: number; tilt: number }       // degrés
export type VenueKind = 'club' | 'salle' | 'plein-air'
export type Decor = 'noir' | 'briques' | 'rideau'
export interface Stage { venue: VenueKind; width: number; depth: number; trussHeight: number; haze: number; decor: Decor; crowdEnabled: boolean }
export type Instrument = 'chant' | 'guitare' | 'basse' | 'batterie' | 'clavier' | 'autre'
/** `rotationY`: turn about the vertical axis, in radians (three.js: positive = counter-clockwise seen from above); 0 = facing the audience (+z). */
export type BodyShape = 'homme' | 'femme'
export type HairStyle = 'rase' | 'court' | 'mi-long' | 'long' | 'queue'
export type HairColor = 'noir' | 'brun' | 'chatain' | 'blond' | 'roux' | 'gris'
export type Beard = 'aucune' | 'moustache' | 'courte' | 'longue'
export type SkinTone = 1 | 2 | 3 | 4 | 5
export type GuitarShape = 'strat' | 'lespaul' | 'sg' | 'explorer'
export type BassShape = 'precision' | 'thunderbird'
export type Finish = 'sunburst' | 'noir' | 'blanc' | 'rouge' | 'naturel' | 'bleu'
export interface MemberLook { body: BodyShape; hair: HairStyle; hairColor: HairColor; beard: Beard; skin: SkinTone; top: string; bottom: string; guitar: { shape: GuitarShape; finish: Finish }; bass: { shape: BassShape; finish: Finish } }
export type SecondInstrument = 'guitare' | 'basse' | 'clavier'
/** `sings`: « Chante aussi » (no effect when instrument is 'chant'). `second`: instrument placed beside the member, never equal to `instrument`; `second.sections`: ids of the sections where the member plays it (the main instrument everywhere else; unknown ids are ignored). */
export interface Member { id: Id; name: string; instrument: Instrument; position: Vec3; rotationY: number; sings: boolean; second: { instrument: SecondInstrument; side: 'gauche' | 'droite'; sections: Id[] } | null; look: MemberLook }
/** The last four are special effects (pyrotechnics): floor units fired by « Tir » clips, no beam. */
export type FixtureTypeId = 'par-led' | 'wash-led' | 'lyre-wash' | 'lyre-spot' | 'lyre-beam' | 'strobe' | 'blinder' | 'barre-led' | 'flammes' | 'etincelles' | 'co2' | 'confettis'
export type FixtureRole = 'face' | 'contre-jour' | 'mobile-wash' | 'mobile-spot' | 'mobile-beam' | 'strobe' | 'blinder' | 'decor' | 'pyro'
export type Mount = 'sol' | 'pont' | 'perche'
export interface Fixture {
  id: Id
  typeId: FixtureTypeId
  name: string
  role: FixtureRole
  position: Vec3
  aim: PanTilt
  mount: Mount
  dmx: { universe: number; address: number; modeId: string }
  /** Aimed at the musicians, the singer first (see core/stage/aimMusicians.ts). */
  follow?: true
}
export interface FixtureGroup { id: Id; name: string; fixtureIds: Id[] }
export type MoodId = 'energique' | 'sombre' | 'melancolique' | 'joyeux' | 'planant' | 'agressif' | 'romantique'
export type SectionKind = 'intro' | 'couplet' | 'pre-refrain' | 'refrain' | 'pont' | 'breakdown' | 'solo' | 'silence' | 'outro' | 'autre'
export type GenreId = 'metal' | 'rock' | 'pop' | 'electro' | 'hiphop' | 'jazz' | 'folk' | 'autre'
/** Colour of the spots on a musician: white, that of the song, in turn with its accent, or a chosen one. */
export type SpotColor = 'blanc' | 'morceau' | 'deux' | RGB
export type SpotEffect = 'fixe' | 'pulsation' | 'clignotement' | 'strobe'
/** What the crowd does in a section. */
export type CrowdMode = 'danse' | 'headbang' | 'mosh-pit' | 'circle-pit' | 'wall-of-death' | 'lumieres' | 'calme'
/** Where the video camera is and what it aims at, in metres. */
export interface CameraPose { position: Vec3; target: Vec3 }
/** The user's shot of a section: fixed on `from`, or gliding from `from` to `to` over the section. */
export interface SectionShot { from: CameraPose; to?: CameraPose }
/** `shot`: framed by the user for the video; absent = automatic. `crowd`: chosen by the user; absent = automatic, from the genre and the section (`sectionScenes`). */
/** Where a musician goes in a section: their own place, the front of the stage, out of it, or a point of it. */
export type SectionPlace = 'place' | 'devant' | 'dehors' | { x: number; z: number }
export interface Section { id: Id; name: string; kind: SectionKind; start: Beat; end: Beat; free: boolean; crowd?: CrowdMode; shot?: SectionShot; color?: RGB; mood?: MoodId; spot?: Id | 'personne'; spotColor?: SpotColor; spotEffect?: SpotEffect; moves?: Record<Id, SectionPlace> }   // moves : où va chaque musicien dans cette section, absent = automatique (voir stage/moves.ts) ; spot : le musicien que suivent les spots, absent = le chant, ou la guitare sur un solo ; spotColor, spotEffect : leur lumière, absent = automatique ; color : dans la timeline, absent = celle de la liste ; mood : absent = répartie entre celles du morceau
export interface MeterChange { atBeat: number; beatsPerBar: number; denominator: 2 | 4 | 8 }   // atBeat entier
/** `feel` (ratio 0.5 or 2): felt tempo, the grid is unchanged. `tempo`: the section's beats follow the new tempo. */
export interface TempoMarker { id: Id; atBeat: Beat; ratio: number; kind: 'tempo' | 'feel' }
export interface BeatGrid { beatTimes: number[]; meters: MeterChange[]; tempoMarkers: TempoMarker[] }
export interface Song { kind: 'reprise' | 'compo'; title: string; artist: string | null; mood: MoodId; moreMoods?: MoodId[]; audioFileName: string; durationSec: number; grid: BeatGrid; sections: Section[]; energyPerBeat: number[]; kicks: Beat[]; mode: 'majeur' | 'mineur'; genre: GenreId; mainColor: RGB; mainColorCustom: boolean; programSeed: number; baseBpm: number; autoExcluded?: AutoEffectId[] }   // autoExcluded : effets refusés à l'éclairage automatique, absent = aucun ; moreMoods : les ambiances mêlées à la première (voir autoprog/moods.ts)
export type ParamId = 'intensity' | 'color' | 'colorTemp' | 'movement' | 'zoom' | 'strobe' | 'tir'
export type ParamValue = number | RGB | PanTilt
/** `curve`: how the value goes to the next point. 'end': the lane stops responding, until the next point. */
export interface Keyframe { id: Id; beat: Beat; value: ParamValue; curve: 'linear' | 'step' | 'ease' | 'end' }
export type EffectId = 'niveau' | 'montee' | 'pulsation-temps' | 'flash' | 'chenillard' | 'couleur-fixe' | 'fondu-couleur' | 'strobe-kicks' | 'strobe-continu' | 'position-fixe' | 'cercle' | 'croises' | 'balayage' | 'tir' | 'descente' | 'vague' | 'scintillement' | 'pair-impair' | 'respiration' | 'arc-en-ciel' | 'chenillard-couleurs' | 'alternance-couleurs' | 'huit' | 'ballyhoo' | 'eventail' | 'vague-tilt' | 'viser'
/** What the user may refuse to the automatic lighting: effects, and kinds of special effects. */
export type AutoEffectId =
  | Exclude<EffectId, 'niveau' | 'montee' | 'descente' | 'couleur-fixe' | 'fondu-couleur' | 'position-fixe' | 'viser' | 'strobe-continu' | 'tir'>
  | 'flammes' | 'etincelles' | 'co2' | 'confettis'
export interface Clip { id: Id; effectId: EffectId; start: Beat; length: Beat; params: Record<string, number | string | RGB> }
export interface Lane { param: ParamId; clips: Clip[]; keyframes: Keyframe[] }
/** `solo` (a single light, or lights programmed together): out where its track says nothing, instead of following its groups. */
export interface Track { id: Id; solo?: true; target: { kind: 'fixture' | 'group'; id: Id }; lanes: Lane[]; expanded: boolean }
export interface Program { tracks: Track[] }
export type TabId = 'scene' | 'studio' | 'programmation' | 'live' | 'rendu'
export type Quality = 'basse' | 'moyenne' | 'haute'
export interface Project { schemaVersion: 3; id: Id; name: string; stage: Stage; members: Member[]; fixtures: Fixture[]; groups: FixtureGroup[]; song: Song | null; program: Program; ui: { lastTab: TabId; quality: Quality } }
/** `tir`: 1 while a special effect fires, else 0 (always 0 for the other fixtures); its tails come from `pyroShotsAt`. */
export interface FixtureState { intensity: number; color: RGB; colorTemp: number | null; pan: number; tilt: number; zoom: number; strobeHz: number; tir: number }
