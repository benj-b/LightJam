# Apparence des musiciens, « Chante aussi », second instrument — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members get an editable look (body, hair, beard, skin, clothes, guitar/bass model and finish), a « Chante aussi » flag with a microphone, and an optional second instrument placed beside them; file format v3.

**Architecture:** Model and pure helpers first (`core/model/memberLook.ts`, schema v3 migration, autoprog lookup), then the 3D figure (`three/MemberFigure.tsx` split into small look / instrument components with pure placement helpers), then the inspector UI and an end-to-end check.

**Tech Stack:** TypeScript, React 19, three 0.187, @react-three/fiber 9, zustand, vitest + jsdom, Playwright `_electron`.

**Spec:** `docs/superpowers/specs/2026-12-20-etape2-musiciens-design.md`

## Global Constraints

- Exact ids and French labels from the spec (§ Modèle, § Interface): body `homme|femme` (Homme, Femme); hair `rase|court|mi-long|long|queue` (Rasés, Courts, Mi-longs, Longs, Queue de cheval); hairColor `noir|brun|chatain|blond|roux|gris`; beard `aucune|moustache|courte|longue` (Aucune, Moustache, Courte, Longue); skin `1..5`; guitar shape `strat|lespaul|sg|explorer` (Strat, Les Paul, SG, Explorer); bass shape `precision|thunderbird` (Precision, Thunderbird); finish `sunburst|noir|blanc|rouge|naturel|bleu`; second instrument `guitare|basse|clavier`, side `gauche|droite`.
- Palettes: top 8 colours, bottom 6, hair 6, skin 5 — fixed `#rrggbb` lists in one module; the top palette's first 6 entries are today's `CLOTHES` in order, the bottom palette's first entry is `#1b1e26`.
- Schema version 3. v2 files migrate without loss: `sings: false`, `second: null`, `look = lookFromId(id)`. An invalid look field in a file is replaced by the `lookFromId` value for that field, never « corrompu ».
- A member's second instrument never equals its main instrument.
- Every UI change = one undo entry. UI copy in French.
- Commit trailer exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No new runtime dependency. 100 % offline.

## Review Focus

1. Opening an old v1 or v2 file keeps every member's current top colour and adds no visible change besides hair/beard defaults → Task 1 migration test on a v2 fixture asserts `look.top === CLOTHES[hash % 6]` and `look.bottom === '#1b1e26'`.
2. Changing the main instrument to the second instrument's value must not leave a duplicate → Task 1 store test.
3. A member with « Chante aussi » and no « Chant » member gets the silence douche → Task 1 autoprog test.
4. The second instrument moves and turns with the member, and clicking it selects the member (including in the Scène drag mode from chantier 1) → Task 2 figure structure test + Task 3 e2e.
5. Selecting many members or redrawing per frame must not re-create geometries each frame (memo equality must include `look`, `sings`, `second`) → Task 2 `sameMemberLook` test.

---

### Task 1: Model v3, look helpers, migration, store and autoprog

**Files:**
- Create: `src/renderer/src/core/model/memberLook.ts`
- Modify: `core/model/types.ts` (Member, MemberLook, schemaVersion 3), `core/project/fileFormat.ts` (v2→v3 migration, member normalisation), `core/model/defaults.ts` if it builds members, `store/projectStore.ts` (`updateMember` drops a second equal to the new main), `core/autoprog/generate.ts` (singer and guitarist lookup), `ui/panels/Library.tsx` (new member: `sings: false`, `second: null`, `look: randomLook(...)`), any test helper that builds a `Member`.
- Test: `tests/core/model/memberLook.test.ts`, `tests/core/project/migrateV3.test.ts`, `tests/store/projectStore.test.ts`, `tests/core/autoprog/*` (the existing generator test file).

**Interfaces — Produces:**
```ts
// core/model/types.ts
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
export interface Member { id; name; instrument; position; rotationY; sings: boolean; second: { instrument: SecondInstrument; side: 'gauche' | 'droite' } | null; look: MemberLook }
// core/model/memberLook.ts
export const TOP_COLORS: readonly string[]      // 8, first 6 = today's CLOTHES in order
export const BOTTOM_COLORS: readonly string[]   // 6, first = '#1b1e26'
export const HAIR_COLORS: Record<HairColor, string>
export const SKIN_COLORS: Record<SkinTone, string> // tone 3 = today's '#b48b73'
export const FINISH_COLORS: Record<Finish, { body: string; edge: string }>
export function lookFromId(id: string): MemberLook          // deterministic (hashString), top = TOP_COLORS[hash % 6], bottom = BOTTOM_COLORS[0]
export function randomLook(rng: () => number, genre: GenreId | null): MemberLook
export function sanitizeLook(raw: unknown, id: string): MemberLook // field by field, fallback lookFromId(id)
export function memberInstruments(m: Pick<Member, 'instrument' | 'second'>): Instrument[] // main first
export function hasGuitar(m): boolean; export function hasBass(m): boolean
export function leadSinger(members: Member[]): Member | undefined   // instrument 'chant', else first with sings
export function leadGuitarist(members: Member[]): Member | undefined // instrument 'guitare', else first with second 'guitare'
```

- [ ] **Step 1: Write the failing tests.**
  - `memberLook.test.ts`: `lookFromId('m1')` equals itself on a second call; its `top` is `TOP_COLORS[hashString('m1') % 6]` and `bottom` `'#1b1e26'`; `randomLook` with a seeded rng returns only allowed ids and palette colours; over 400 draws with genre `'metal'`, explorer + sg ≥ 50 % of guitar shapes and `noir` ≥ 50 % of guitar finishes, while with `null` each guitar shape appears at least once; `sanitizeLook({ hair: 'bouclé', skin: 9 }, 'm1')` keeps nothing invalid and fills from `lookFromId('m1')`; `leadSinger` prefers `chant` over `sings`, falls back to the first `sings`; `leadGuitarist` falls back to a `second: guitare`; `memberInstruments({instrument:'guitare', second:{instrument:'clavier', side:'gauche'}})` → `['guitare','clavier']`.
  - `migrateV3.test.ts`: a v2 project JSON with two members and no new fields loads as v3 with `sings: false`, `second: null`, `look` equal to `lookFromId(id)`; a v3 file with an invalid `second` (`{instrument:'batterie'}`) or a second equal to the main loads with `second: null`; a v1 file still loads (chained migrations); saving then loading round-trips `look`, `sings`, `second`.
  - store: `updateMember(id, { instrument: 'clavier' })` on a member with `second.instrument === 'clavier'` leaves `second === null`, one undo entry.
  - autoprog: a project with a `clavier` member that `sings`, no `chant` member, a `silence` section and a mobile spot → the douche track targets that member's position (same check style as the existing douche test); a member `basse` with `second: guitare` and a `solo` section → solo spots aimed at that member.
- [ ] **Step 2: Run** `npx vitest run tests/core/model/memberLook.test.ts tests/core/project/migrateV3.test.ts` — FAIL.
- [ ] **Step 3: Implement** the types, `memberLook.ts`, the migration (`MIGRATIONS[2]`), member normalisation in `normalize` (via `sanitizeLook`, `second` validation, `sings` boolean), `CURRENT_SCHEMA_VERSION = 3`, the store rule, the autoprog lookups, the Library default. Fix every test helper / fixture that builds a `Member` so `npm test` stays green.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck` — PASS.
- [ ] **Step 5: Commit** `feat(musiciens): apparence, « chante aussi » et second instrument dans le modèle (format v3)`.

### Task 2: Draw the look, the guitars, the microphone and the second instrument

**Files:**
- Create: `src/renderer/src/three/figure/FigureLook.tsx` (body shape, hair, beard, skin/clothes materials), `three/figure/Guitars.tsx` (4 guitar + 2 bass bodies, finishes), `three/figure/memberProps.ts` (pure placement helpers), `three/figure/materialCache.ts` (one shared material per colour)
- Modify: `three/MemberFigure.tsx` (uses the above; draws mic and second instrument), `three/sceneEquality.ts`
- Test: `tests/three/memberProps.test.ts`, `tests/three/sceneEquality.test.ts`, `tests/three/materialCache.test.ts`

**Interfaces — Consumes:** Task 1 types, palettes, `FINISH_COLORS`, `hasGuitar`, `hasBass`.
**Interfaces — Produces:**
```ts
// three/figure/memberProps.ts — figure frame: facing +z, the musician's left toward +x
export function secondInstrumentPlacement(side: 'gauche' | 'droite'): { x: number; z: number; rotationY: number } // |x| ≈ 0.9, turned ~25° toward the musician
export function micPlacement(instrument: Instrument, seated: boolean): { kind: 'stand' | 'boom'; base: [number, number, number]; mouth: [number, number, number] }
// 'stand' for guitare/basse/autre (base in front at z ≈ 0.4), 'boom' for clavier and batterie (base to the side, outside the instrument footprint); mouth at the figure's mouth height (standing ≈ 1.56, seated ≈ 1.14)
// three/figure/materialCache.ts
export function standardMaterial(color: string, opts?: { flat?: boolean; metal?: number; rough?: number }): THREE.MeshStandardMaterial // cached by key
```

- [ ] **Step 1: Write the failing tests.**
  - `memberProps.test.ts`: `secondInstrumentPlacement('gauche').x > 0.8` and `'droite'.x < -0.8` (figure's left = +x); its rotation turns the instrument toward the musician (sign test); `micPlacement('guitare', false).kind === 'stand'` with base z between 0.3 and 0.6; `micPlacement('clavier', false)` and `micPlacement('batterie', true)` are `'boom'` with a base outside the instrument footprint (|x| ≥ 0.6 for the keyboard, |x| ≥ 0.75 for the drums) and `mouth[1]` ≈ 1.56 standing / ≈ 1.14 seated (± 0.1).
  - `sceneEquality.test.ts`: `sameMemberLook` is false when only `look.hair`, `look.guitar.finish`, `sings`, `second` or `second.side` differs; true for a structurally equal copy.
  - `materialCache.test.ts`: two calls with the same colour return the same instance; different colours different instances.
- [ ] **Step 2: Run** these tests — FAIL.
- [ ] **Step 3: Implement** the helpers, then the figure: body proportions per `body`, hair and beard meshes attached to the head group (they follow the nod), skin/top/bottom colours from the look via the material cache, the 6 instrument shapes and finishes (sunburst = two concentric discs or a darker edge), the mic (stand or boom) when `sings && instrument !== 'chant'`, the second instrument at `secondInstrumentPlacement` inside the figure's group (so it moves and turns with it, and its meshes carry the figure's press/click handlers). Keep flat shading and the current low-poly style; drop the old `CLOTHES` constant in favour of `look.top`.
- [ ] **Step 4: Run** `npm test`, `npm run typecheck` — PASS.
- [ ] **Step 5: Visual check.** `npm run build`, then a throwaway Playwright script (git-ignored, under `.superpowers/demo/`) that builds a 5-member band (femme long blond chant; homme court barbe longue guitare explorer noir + chante; femme queue basse thunderbird; homme rasé batterie + chante; guitare strat sunburst + second clavier à gauche), takes `Face` and `Plongée` screenshots of the Scène tab, saved as `.superpowers/demo/e2-band-face.png` and `e2-band-plongee.png`. Look at them: bodies, hair, beards, guitars, mics and the second keyboard must be recognisable and must not intersect. List what you checked in the report.
- [ ] **Step 6: Commit** `feat(musiciens): silhouettes, cheveux, barbes, guitares variées, micro et second instrument en 3D`.

### Task 3: Inspector, band list and plan tags, end-to-end

**Files:**
- Create: `src/renderer/src/ui/panels/MemberLookFields.tsx` (« Apparence » section, swatch pickers)
- Modify: `ui/panels/Inspector.tsx` (« Chante aussi », « Second instrument », « Côté », the look section), `ui/panels/labels.ts` (French labels for the new ids), `ui/panels/Library.tsx` and `ui/panels/PlanView.tsx` (tags like « Gt+Cl », a small « chante » mark), the relevant CSS file
- Test: `tests/ui/panels.test.tsx` (or a new `tests/ui/memberLook.test.tsx`), `tests/e2e/musiciens.spec.ts`

**Interfaces — Consumes:** Task 1 (`randomLook`, `hasGuitar`, `hasBass`, palettes, store `updateMember`), Task 2 (rendering reacts to the fields).

- [ ] **Step 1: Write the failing UI tests.**
  - « Chante aussi » checkbox is absent for a `chant` member, present otherwise; checking it stores `sings: true` with one undo entry.
  - « Second instrument » options exclude the main instrument (a `guitare` member sees Aucun, Basse, Clavier); choosing Clavier shows « Côté » with Gauche selected by default; choosing Aucun hides « Côté » and stores `second: null`.
  - « Apparence »: changing « Cheveux » to « Longs » stores `look.hair === 'long'`; clicking a « Haut » swatch stores that colour; swatches have accessible names (the colour name or « Couleur n ») and `aria-pressed` on the current one.
  - Guitar fields appear only when the member has a guitar (main or second), bass fields only with a bass.
  - « Tirer au hasard » changes `look` in one undo entry.
  - Band list / plan tag for `guitare` + second `clavier` reads « Gt+Cl ».
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the fields and labels (exact French labels from the spec), the swatch picker (keyboard reachable buttons), the tags and the « chante » mark.
- [ ] **Step 4: Run** the UI tests, `npm test`, `npm run typecheck` — PASS.
- [ ] **Step 5: Write the e2e** `tests/e2e/musiciens.spec.ts`: new project; add a guitarist; set « Chante aussi », « Second instrument » Clavier, Cheveux Longs, Barbe Courte, a Haut swatch, Guitare Explorer; save to a temp `.show`, « Nouveau », reopen → all values shown again in the inspector; in the Scène tab, drag the member (using `window.__lightjamStage` from chantier 1) and check the selection is still that member; a press on the second instrument's screen position selects the member (add a read-only `secondInstrumentPosition(memberId)` to the debug hook if needed).
- [ ] **Step 6: Run** `npm run build`, `npm run test:e2e` (all specs), `npm run build:win` — all pass.
- [ ] **Step 7: Commit** `feat(musiciens): réglages d'apparence, « chante aussi » et second instrument dans le panneau`.
