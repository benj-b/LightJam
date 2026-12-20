# Animer les instruments et le chant — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Musicians play their instruments in rhythm on the felt tempo (drums, guitar, bass, keyboard), the lead singer roams with the mic in hand, and a member with a second instrument plays the one chosen for each section.

**Architecture:** A pure, allocation-free pose engine in `core/anim/playing.ts` fed by an extended `DanceContextTracker` (felt beat, section start, beats since the last kick); a two-bone arm solver in `core/anim/arm.ts`; the figure updates its arm/leg/mic/offset objects imperatively in `useFrame`; the per-section choice lives in `Member.second.sections`.

**Tech Stack:** TypeScript, React 19, three 0.187, @react-three/fiber 9, zustand, vitest + jsdom, Playwright `_electron`.

**Spec:** `docs/superpowers/specs/2026-12-20-etape2-animations-design.md`

## Global Constraints

- Everything rhythmic uses the felt beat (`feltBeat` in `core/time/beatGrid.ts`), never wall-clock time; a paused playhead holds its pose (deterministic).
- Bar = `beatsPerBarAt` of the meter in force, counted in felt beats from the section's felt start; drum snare on even beats of the bar (0-based indices 1 and 3 in 4/4).
- Kick pedal down when `sinceKick < 0.15` felt beats. Strike rule: at the stroke instant the stick/hand is at its lowest; halfway between strokes it is at least 5 cm higher.
- Strum: one stroke per felt beat at energy `basse`, eighths at `moyenne`/`haute`; amplitude 6–8 cm; bass pluck 3 cm; keyboard press 2–3 cm.
- Singer roam: only instrument `chant`, energy `moyenne`/`haute`, section not free and not `silence`; radius ≤ 0.5 m; new target every 4 felt bars; glide 1 felt beat; never off the stage (`placeOnStage` bounds of chantier 1).
- Second instrument switch: glide 1 felt beat at the section's start; `second.sections` default `[]`; one undo entry per change.
- No allocation in the per-frame path (out-parameters, preallocated vectors). 12 animated members at 60 fps.
- Existing dance poses (lift, sway, headBob) unchanged. UI copy in French. Commit trailer exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No new runtime dependency.

## Review Focus

1. Half-time breakdown: strokes and snare hits halve their rate exactly where the feel marker starts → Task 1 test with a ×½ feel marker.
2. Scrubbing backwards or jumping (loop) gives the same pose as playing through → Task 1 test: pose at beat b computed fresh equals pose after a sweep.
3. A member whose `second.sections` names a deleted section, or whose second instrument was removed, plays the main instrument without error → Task 1 test.
4. Singer roam near the stage edge stays on stage → Task 1 test with a singer at x = width/2 − 0.1.
5. Dragging a member (chantier 1) while the song plays: the dragged preview keeps animating and the drop position is the member's base position, not the roam offset → Task 2 e2e/visual check and code review.

---

### Task 1: Pose engine (pure) and model field

**Files:**
- Create: `src/renderer/src/core/anim/playing.ts`, `src/renderer/src/core/anim/arm.ts`
- Modify: `core/anim/dance.ts` (`DanceContext` gains `felt`, `sectionFeltStart`, `sectionId`, `sectionKind`, `sinceKick`, `beatsPerBar`), `core/model/types.ts` (`second.sections: Id[]`), `core/model/memberLook.ts` (`sanitizeSecond` keeps a string array, default `[]`), `core/project/fileFormat.ts` if needed, `ui/panels/Inspector.tsx` / store call sites that build `second` (add `sections: []`)
- Test: `tests/core/anim/playing.test.ts`, `tests/core/anim/arm.test.ts`, `tests/core/anim/dance.test.ts` (context), `tests/core/project/migrateV3.test.ts` (sections default)

**Interfaces — Produces:**
```ts
// core/anim/playing.ts — figure frame: facing +z, the musician's left toward +x, metres
export type V3 = [number, number, number]
export interface PlayingPose {
  left: V3; right: V3          // hand targets
  footDown: number             // drummer right pedal 0..1
  micInHand: boolean
  offset: { x: number; z: number } // roam or move-to-second, in the member's frame
  instrument: Instrument       // the instrument actually played now
  rightArmUp: number           // 0..1 (singer)
}
export function newPlayingPose(): PlayingPose
export interface PlayingInput {
  member: Pick<Member, 'id' | 'instrument' | 'second' | 'position'>
  ctx: Readonly<DanceContext>
  stage: Pick<Stage, 'width' | 'depth'>
  seed: number
}
/** Fills `out` (no allocation) and returns it. */
export function playingPose(i: PlayingInput, out: PlayingPose): PlayingPose
export function playedInstrument(m: Pick<Member, 'instrument' | 'second'>, sectionId: Id | null): Instrument
// core/anim/arm.ts
/** Two-bone IK: elbow position for shoulder→hand with segment lengths, bending toward `hint`. Writes into `out`. */
export function solveElbow(shoulder: V3, hand: V3, upper: number, fore: number, hint: V3, out: V3): V3
```

- [ ] **Step 1: Write the failing tests.**
  - `arm.test.ts`: reachable hand → `|elbow − shoulder| ≈ upper` and `|hand − elbow| ≈ fore` (1e-6); elbow on the `hint` side of the shoulder–hand line; out-of-reach hand → elbow on the straight line (arm fully extended toward the hand); returns `out`.
  - `playing.test.ts` (build `DanceContext` values directly):
    - drummer 4/4, energy moyenne: right hand lowest at felt beats k·0.5 and ≥ 5 cm higher at k·0.5 + 0.25; left hand lowest at bar beats 1 and 3 (0-based), not at 0 and 2; `footDown === 1` when `sinceKick = 0.05`, `0` when `sinceKick = 0.5`; first beat of a section → right hand at the crash position (distinct x/z from the hi-hat).
    - half-time: same song beat range under a ×½ feel marker gives half the strokes (count local minima of the right hand over 4 song beats: 8 normally, 4 at ×½).
    - guitar: `basse` → one minimum of the strumming hand per felt beat; `haute` → two; amplitude between 0.06 and 0.08; fret hand x changes between bars, constant within a bar; free section → at most one stroke per bar.
    - bass pluck amplitude ≤ 0.035; keyboard hands alternate (left low on even beats, right low on odd), press depth 0.02–0.03.
    - singer: `moyenne`, not free → `micInHand` true and `|offset| ≤ 0.5`; same target for every beat of one 4-bar block (after the 1-beat glide), different block → may differ; `silence` kind or `free` or `basse` → `micInHand` false and offset (0,0); singer at `position.x = width/2 − 0.1` → `position.x + offset.x ≤ width/2`; refrain + `haute` → `rightArmUp` 1 on bar beats 0 and 2.
    - second instrument: `second = {instrument:'clavier', side:'gauche', sections:['s2']}` in section `s2` → `instrument === 'clavier'` and offset moves toward the keyboard spot (`secondInstrumentPlacement` from chantier 2) after 1 felt beat, halfway during the first beat; in `s1` → main instrument, offset 0; `sections:['deleted']` → main instrument.
    - determinism: pose at beat 37.3 computed fresh equals the pose at 37.3 after evaluating 0..60 in 0.1 steps; `playingPose` returns the same `out` object.
  - `dance.test.ts`: tracker gives `felt`, `sectionFeltStart`, `sectionId`, `sectionKind`, `beatsPerBar`, and `sinceKick` (from `song.kicks`, `Infinity` before the first kick) for a song with a ×½ feel marker.
  - `migrateV3.test.ts`: a v3 member whose `second` lacks `sections` loads with `sections: []`; non-string entries are dropped.
- [ ] **Step 2: Run** `npx vitest run tests/core/anim` — FAIL.
- [ ] **Step 3: Implement** `arm.ts`, the tracker fields (kick lookup with a cached index, binary search on jumps, like the section lookup), `playingPose`, `playedInstrument`, the `sections` field and its sanitising. Reuse `secondInstrumentPlacement` (move it to `core/` if `core` must not import from `three/`) and `placeOnStage` for the roam clamp.
- [ ] **Step 4: Run** `npm test`, `npm run typecheck` — PASS.
- [ ] **Step 5: Commit** `feat(animations): moteur de gestes des musiciens et choix de l'instrument par partie (modèle)`.

### Task 2: Articulated arms and per-frame playing in 3D

**Files:**
- Create: `src/renderer/src/three/figure/Arm.tsx` (upper arm + forearm meshes updated through refs)
- Modify: `three/MemberFigure.tsx`, `three/figure/FigureLook.tsx` / `three/figure/Limb.tsx` as needed (a Limb that can be re-aimed imperatively), the drummer right leg, the mic (on the stand or in the left hand), the instrument shown at the played spot (guitar from its stand to the body when played)
- Test: `tests/three/limbAim.test.ts` (the imperative re-aim helper: given two points it sets position, quaternion and length scale; no new objects across calls)

**Interfaces — Consumes:** Task 1 `playingPose`, `newPlayingPose`, `solveElbow`, extended `DanceContext`.

- [ ] **Step 1: Write the failing test** for the re-aim helper (`aimLimb(object3d, from, to, baseLength)`): the object's position is the midpoint, its local +y points from `from` to `to`, its y-scale is `|to − from| / baseLength`; calling it 1000 times allocates no new Vector3/Quaternion (spy on constructors or check identity of reused temporaries).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the arms (shoulder → elbow → hand, elbow from `solveElbow` with an outward-down hint), per-frame updates in the figure's existing `useFrame` (one `playingPose` call per member per frame into a per-figure preallocated pose), the pedal leg, the mic in hand, the offset applied to the body group (not to the member's stored position — the selection ring, rotation handle and drag preview stay at the base position), the guitar moving from its stand when played as a second instrument.
- [ ] **Step 4: Run** `npm test`, `npm run typecheck`, `npm run build`, `npx playwright test tests/e2e/placement.spec.ts tests/e2e/musiciens.spec.ts` — PASS.
- [ ] **Step 5: Visual check.** Throwaway git-ignored script under `.superpowers/demo/` (as in chantier 2): a 5-member band on a synthetic click song with a ×½ section; screenshots at several playhead positions (`e3-drums-hit.png`, `e3-drums-up.png`, `e3-singer-roam.png`, `e3-second-keyboard.png`, Face view, zoomed crops). Check: elbows bend naturally, sticks reach the drums, hands stay on the instruments, nothing passes through the body. Report what you checked. Also measure frame time with 12 members (`performance.now()` around 300 frames of playback in the built app) and report it.
- [ ] **Step 6: Commit** `feat(animations): bras articulés et gestes de jeu en 3D`.

### Task 3: « Joue » per section, end-to-end

**Files:**
- Modify: `ui/panels/Inspector.tsx` (`SectionInspector`: one row per member with a second instrument), `store/projectStore.ts` (`setMemberPlaysSecond(memberId, sectionId, second: boolean)` — one undo entry), the debug hook in `three/StageDragLayer.tsx` (read-only `memberAnimatedPosition(memberId)` in client px)
- Test: `tests/ui/panels.test.tsx` (or `tests/ui/sectionPlays.test.tsx`), `tests/store/projectStore.test.ts`, `tests/e2e/animations.spec.ts`

**Interfaces — Consumes:** Task 1 `second.sections`, `playedInstrument`; Task 2 rendering.

- [ ] **Step 1: Write the failing tests.**
  - store: `setMemberPlaysSecond(m, s2, true)` adds `s2` once (idempotent), `false` removes it, each a single undo entry; no-op when the member has no second instrument.
  - UI: a section with two members, one having `second: clavier` → exactly one row labelled with the member's name, a select « Joue » with options « Guitare » and « Clavier » (main first); choosing « Clavier » stores `sections` containing the section id; a section where nobody has a second instrument shows no « Joue » row.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the store action, the row (French label « Joue », options are the instrument labels), the debug hook getter.
- [ ] **Step 4: Run** the tests, `npm test`, `npm run typecheck` — PASS.
- [ ] **Step 5: Write the e2e** `tests/e2e/animations.spec.ts`: import the click song (existing helper), add a guitarist with second instrument « Clavier » on the left, select the second section, set « Joue » to « Clavier », move the playhead into that section past its first beat → `memberAnimatedPosition` is within 0.4 m (projected: within the keyboard's screen neighbourhood — compare with `secondInstrumentPosition`) of the keyboard; move the playhead back into section 1 → back near the base position; Ctrl+Z restores « Guitare ».
- [ ] **Step 6: Run** `npm run build`, `npm run test:e2e` (all specs), `npm run build:win` — all pass.
- [ ] **Step 7: Commit** `feat(animations): choisir l'instrument joué dans chaque partie`.
