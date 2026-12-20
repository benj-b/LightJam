# Placement à la souris dans la 3D — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the Scène tab, drag members and fixtures in the 3D view (floor items on the floor, hung fixtures along their bar) and turn members with the wheel or a ring handle, one undo entry per gesture.

**Architecture:** Pure placement maths in `core/stage/placement.ts` (shared with the 2D plan). A pure, WebGL-free drag controller in `three/stageDrag.ts` (threshold, preview, commit, cancel, wheel and ring rotation). A thin React Three Fiber layer in `StageView` that feeds it pointer rays and renders the preview; the project is written once, on release.

**Tech Stack:** TypeScript, React 19, three 0.187, @react-three/fiber 9, drei, zustand, vitest + jsdom, Playwright `_electron`.

**Spec:** `docs/superpowers/specs/2026-12-20-etape2-placement-3d-design.md`

## Global Constraints

- Only the **Scène** tab's 3D view is editable; Studio and Programmation keep today's behaviour.
- Drag threshold **4 px**; position step **5 cm**; rotation step **15°** (Maj = free on the ring); wheel = **±15° per notch** while dragging a member.
- Bounds: member x ∈ [−width/2, width/2], z ∈ [−depth, 0]; floor fixture (`sol`) x same, z ∈ [−depth, 0.5]; hung fixture (`pont`, `perche`) x ∈ [−width/2, width/2], y and z never change. y never changes for anything.
- One undo entry per completed gesture; nothing written when the final value equals the start value or on Escape.
- `rotationY` stored wrapped to [−π, π]; 0 = facing the audience (+z), three.js convention (positive = counter-clockwise seen from above).
- Fixture `aim` (pan/tilt) is never changed by a move.
- UI copy in French. Commit trailer exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- 100 % offline; no new runtime dependency.

## Review Focus

1. Releasing a drag with the pointer off the dragged mesh must not clear the selection (Canvas `onPointerMissed` fires on that click) → Task 2 e2e asserts the member stays selected after a drag.
2. Camera must not orbit or zoom while an item is pressed, and must work again after release or Escape → Task 2 controller test (lock/unlock calls) + e2e orbit check after a drag.
3. A grazing view where the ray misses the plane must not teleport the item → Task 1 `rayPlaneHit` returns null when parallel/behind/farther than 200 m; Task 2 test « hit null keeps last valid position ».
4. Undo after a drag restores exactly the start position in one Ctrl+Z → Task 2 e2e.
5. Selecting by plain click in the Scène tab (and Maj+click) still behaves as before → Task 2 controller tests for click vs drag.

---

### Task 1: Placement maths, shared with the 2D plan

**Files:**
- Create: `src/renderer/src/core/stage/placement.ts`
- Modify: `src/renderer/src/ui/panels/PlanView.tsx` (use the shared `snap5cm` and `clampToStage`; behaviour unchanged)
- Test: `tests/core/stage/placement.test.ts`

**Interfaces — Produces:**
```ts
export type Placeable = { kind: 'member' } | { kind: 'fixture'; mount: Mount }
export const FLOOR_FIXTURE_FRONT = 0.5
export function snap5cm(v: number): number
/** Clamp x/z to the stage for the 2D plan rules (fixture: front up to FLOOR_FIXTURE_FRONT, member: 0). */
export function clampToStage(kind: 'member' | 'fixture', x: number, z: number, stage: Pick<Stage, 'width' | 'depth'>): { x: number; z: number }
/** 3D rules: floor items move in x/z (snapped then clamped); hung fixtures move in x only. y always from `from`. */
export function placeOnStage(item: Placeable, from: Vec3, wanted: { x: number; z: number }, stage: Pick<Stage, 'width' | 'depth'>): Vec3
export interface DragPlane { point: Vec3; normal: Vec3 }
/** Floor items: horizontal plane through `at`; hung fixtures: vertical plane z = at.z. */
export function dragPlane(item: Placeable, at: Vec3): DragPlane
/** Null when the ray is parallel (|n·d| < 1e-6), the hit is behind the origin, or farther than 200 m. */
export function rayPlaneHit(origin: Vec3, dir: Vec3, plane: DragPlane): Vec3 | null
export function wrapAngle(a: number): number // to [−π, π]
/** rotationY making a member at `center` face `toward` (θ = atan2(dx, dz)); snapped to `stepDeg` unless null; wrapped. */
export function facingAngle(center: Vec3, toward: { x: number; z: number }, stepDeg: number | null): number
/** Turn by `steps` × 15°, result snapped to a multiple of 15° and wrapped. */
export function rotateBySteps(rotationY: number, steps: number): number
```

- [ ] **Step 1: Write the failing tests** (`tests/core/stage/placement.test.ts`), stage `{ width: 6, depth: 4 }`:
  - `snap5cm(1.234) === 1.25`, `snap5cm(-0.02) === 0` (use `toBeCloseTo`).
  - `placeOnStage({kind:'member'}, {x:0,y:0.4,z:-1}, {x:5,z:2}, stage)` → `{x:3, y:0.4, z:0}`.
  - floor fixture `{kind:'fixture',mount:'sol'}` wanted `{x:-9,z:2}` → `{x:-3, z:0.5}`, y kept.
  - hung fixture `{mount:'pont'}` from `{x:0,y:3.5,z:0.5}` wanted `{x:1.23,z:-3}` → `{x:1.25, y:3.5, z:0.5}`; same for `'perche'`.
  - `dragPlane` floor → normal `{0,1,0}`, point = at; hung → normal `{0,0,1}`.
  - `rayPlaneHit` from `{0,5,5}` dir normalised `{0,-1,-1}` on floor plane y=0 → `{0,0,0}`; parallel ray → null; hit behind → null; hit at 300 m → null.
  - `facingAngle({0,0,0}, {x:0,z:1}, 15) === 0`; toward `{x:1,z:0}` → π/2; toward `{x:1,z:0.05}` with step 15 → π/2; with null → ≈ atan2(1, 0.05); toward `{x:0,z:-1}` → ±π (abs = π).
  - `rotateBySteps(0, 1) ≈ π/12`; `rotateBySteps(0.1, -1) ≈ -π/12` (add the steps, then snap to the nearest multiple of 15°); `rotateBySteps(π - 0.01, 1) ≈ -11π/12` (wrapped).
  - `clampToStage('fixture', 0, 9, stage).z === 0.5`, `clampToStage('member', 0, 9, stage).z === 0`.
- [ ] **Step 2: Run** `npx vitest run tests/core/stage/placement.test.ts` — expect FAIL (module missing).
- [ ] **Step 3: Implement** `placement.ts` (plain objects, no three import). Replace PlanView's local `snap5cm`/`clamp`/`FRONT_TRUSS_REACH` with the shared ones; PlanView keeps moving hung fixtures in z as today.
- [ ] **Step 4: Run** the new test and `npx vitest run tests/ui/panels.test.tsx` — PASS.
- [ ] **Step 5: Commit** `feat(scene): calcul de placement partagé entre le plan 2D et la 3D`.

### Task 2: Drag members and fixtures in the Scène 3D view

**Files:**
- Create: `src/renderer/src/three/stageDrag.ts` (pure controller), `src/renderer/src/three/StageDragLayer.tsx` (R3F glue inside the Canvas)
- Modify: `three/StageView.tsx` (`editable` prop, preview overrides, pointer-missed guard), `three/MemberFigure.tsx` and `three/FixtureModel.tsx` (optional `onPress`), `ui/tabs/StageSlot.tsx` (`editable` in `StageProps`, default false), `ui/tabs/SceneTab.tsx` (`editable`), the renderer `env.d.ts` (type of the debug hook)
- Test: `tests/three/stageDrag.test.ts`, `tests/ui/tabs.test.tsx` (editable only in Scène), `tests/e2e/placement.spec.ts`

**Interfaces — Consumes:** Task 1 `placeOnStage`, `dragPlane`, `rayPlaneHit`, `rotateBySteps`; store `updateMember(id, patch)`, `updateFixture(id, patch)` (each call = one undo entry); `uiStore.select(items, additive)`.

**Interfaces — Produces:**
```ts
export interface DragTarget { kind: 'member' | 'fixture'; id: Id; item: Placeable; start: Vec3; startRotation: number }
export interface DragPreview { kind: 'member' | 'fixture'; id: Id; position: Vec3; rotationY: number }
export interface DragDeps {
  /** Pointer (client px) → point on the given plane, or null. */
  hit(clientX: number, clientY: number, plane: DragPlane): Vec3 | null
  stage(): Pick<Stage, 'width' | 'depth'>
  select(target: DragTarget, additive: boolean, how: 'click' | 'drag'): void
  preview(p: DragPreview | null): void
  commit(target: DragTarget, position: Vec3, rotationY: number): void
  lockCamera(locked: boolean): void
}
export interface DragController {
  press(target: DragTarget, clientX: number, clientY: number, shift: boolean): void
  move(clientX: number, clientY: number): void
  wheel(deltaY: number): void   // only while dragging a member; sign → ±1 step
  release(): void
  cancel(): void                // Escape
  readonly phase: 'idle' | 'pressed' | 'dragging'
  /** True once, right after a release that ended a drag (for the Canvas pointer-missed guard). */
  consumeJustDragged(): boolean
}
export function createDragController(deps: DragDeps): DragController
```
Debug hook (read-only, also in production): `window.__lightjamStage = { screenPosition(kind: 'member' | 'fixture', id: string): { x: number; y: number } | null }` in client px, registered by `StageDragLayer`.

- [ ] **Step 1: Write the failing controller tests** (`tests/three/stageDrag.test.ts`) with fake deps (`hit` maps client px to metres: x = px/100, z = py/100 on the floor; hung plane uses x only):
  - press + release within 3 px → `select(..., 'click')` once, no `commit`, `lockCamera(true)` then `lockCamera(false)`.
  - press, move 5 px → `select(..., 'drag')` once, `preview` called with the placed position; release → `commit` once with `placeOnStage` result, then `preview(null)`, `lockCamera(false)`, `consumeJustDragged()` true then false.
  - drag back to the start position then release → no `commit`.
  - `cancel()` during drag → no `commit`, `preview(null)`, camera unlocked, phase idle.
  - `hit` returns null mid-drag → preview keeps the last valid position; commit uses it.
  - member: `wheel(-100)` twice during drag → preview/commit rotation = `rotateBySteps(start, 2)` (wheel up = +1 step); fixture: `wheel` changes nothing.
  - hung fixture: moving the pointer in y changes nothing; x moves along the bar, y/z unchanged.
- [ ] **Step 2: Run** `npx vitest run tests/three/stageDrag.test.ts` — FAIL.
- [ ] **Step 3: Implement `createDragController`.** Lock the camera on press (OrbitControls ignores moves once disabled), unlock on release/cancel.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Wire it in the 3D view.** `StageDragLayer` (inside `<Canvas>`) builds the controller with `useThree` camera/raycaster and the canvas rect, attaches window `pointermove`/`pointerup`/`keydown` (Escape)/non-passive `wheel` listeners only while pressed, and sets `document.body.style.cursor` (`grab` on hover of an item when editable, `grabbing` while dragging). `commit` calls `updateMember(id, { position, rotationY })` (rotationY only when changed) or `updateFixture(id, { position })`. `select` maps to `uiStore.select([{kind,id}], additive)` — on 'drag' keep the current selection when the item is already selected. `StageView`: when `editable`, items get `onPress` and a no-op `onSelect`; the preview overrides the member/fixture passed to `MemberFigure`, `FixtureModel` and `Venue` (so the truss follows); `onPointerMissed` returns early when `consumeJustDragged()` is true. `StageSlot`/`SceneTab`: `editable` only in Scène.
- [ ] **Step 6: Add a UI test** in `tests/ui/tabs.test.tsx`: the stage props store has `editable` true on Scène and false on Studio and Programmation.
- [ ] **Step 7: Write the e2e** `tests/e2e/placement.spec.ts` (after `npm run build`): new project in Scène; add one member (library) and the beginner kit; use `window.__lightjamStage.screenPosition` to find the member; drag it 80 px right with `page.mouse` → the inspector's X field changed and the member is still selected; Ctrl+Z → X back to the start value; drag a hung fixture 80 px right → its X changed, Y and Z unchanged; start a drag and press Escape → X unchanged; after all this, drag in empty space → the « Libre » camera button becomes pressed (camera still orbits).
- [ ] **Step 8: Run** `npm test`, `npm run typecheck`, `npm run build`, `npx playwright test tests/e2e/placement.spec.ts` — all pass.
- [ ] **Step 9: Commit** `feat(scene): glisser musiciens et appareils dans la vue 3D`.

### Task 3: Ring handle to turn a member, full verification

**Files:**
- Create: `src/renderer/src/three/RotationHandle.tsx`
- Modify: `three/stageDrag.ts` (rotate mode), `three/StageView.tsx`, `three/StageDragLayer.tsx`, `ui/panels/Inspector.tsx` (member « Orientation (°) » field)
- Test: `tests/three/stageDrag.test.ts`, `tests/ui/panels.test.tsx`, `tests/e2e/placement.spec.ts`

**Interfaces — Consumes:** Task 1 `facingAngle`; Task 2 controller and deps.
**Interfaces — Produces:** `DragController.pressRotate(target: DragTarget, clientX: number, clientY: number): void`; `RotationHandle({ member: Member, onPress(e) })`; debug hook gains `handlePosition(memberId): { x: number; y: number } | null` (client px of the knob).

- [ ] **Step 1: Write the failing tests:** `pressRotate` then move (fake floor hit) to the member's right → preview `rotationY` = π/2; Maj held (pass `shift` to `move` — extend `move(clientX, clientY, shift?: boolean)`) gives the unsnapped `facingAngle`; release → `commit` with the start position and the new rotation, once; release without change → no commit; `cancel()` → no commit.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** rotate mode (no threshold needed for the knob: rotation starts on the first move) and `RotationHandle`: thin ring (radius 0.55 m, `SELECTION_COLOR`, y = member y + 0.02, no shadow, not raycast) and a knob sphere (radius 0.07 m) at 0.55 m in the facing direction, the only raycastable part. Shown only when `editable`, exactly one item is selected, it is a member, and no gesture is in progress; it follows the preview rotation during the gesture.
- [ ] **Step 4: Add the member inspector field** under « Position »: heading « Orientation », `NumberField` « Orientation (°) » showing `rotationY` in degrees (0 decimals, min −180, max 180; 0 = face au public), committing `wrapAngle(deg × π/180)` (one undo entry). Test in `tests/ui/panels.test.tsx`: a member with rotationY π/2 shows 90; typing −90 stores ≈ −π/2.
- [ ] **Step 5: Run** the controller and panel tests — PASS.
- [ ] **Step 6: Extend the e2e:** select the member, drag the knob a quarter turn → the inspector's « Orientation (°) » field shows a multiple of 15° different from the start; Ctrl+Z restores it.
- [ ] **Step 7: Run** `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e` (all specs), `npm run build:win` — all pass.
- [ ] **Step 8: Commit** `feat(scene): poignée pour tourner un musicien dans la vue 3D`.
