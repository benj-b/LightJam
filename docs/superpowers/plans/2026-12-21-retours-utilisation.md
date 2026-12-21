# Retours d'utilisation — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Address the six usage remarks: copy / paste / duplicate in the timeline, timing finer than ¼ beat, 12 new effects, copy a colour, the slider drawn over its label, and the file name in the title.

**Architecture:** The timeline gets an in-app clipboard of clips (`uiStore`) and three editing actions (`ui/timeline/clipboard.ts`), wired to Ctrl+C / Ctrl+V / Ctrl+D in `App.tsx`, to Alt+drag in `ClipView` and to the context menus. Snap modes `quarter` / `eighth` reach down to 1/16-beat clips. The 12 effects are plain entries of `core/effects/registry.ts`, with Inspector labels. A colour clipboard and a « Couleurs du morceau » row reuse the same patterns. The title comes from a pure `windowTitle()` set on `document.title` and shown in the top bar.

**Tech Stack:** electron-vite, React 19, TypeScript, zustand, vitest + jsdom, Playwright `_electron`.

**Spec:** `docs/superpowers/specs/2026-12-21-retours-utilisation-design.md`

## Global Constraints

- 100 % offline; no new dependency.
- UI copy in French, exactly as written in this plan.
- Every editing action (paste, duplicate, Alt+drag, colour paste) is exactly one undo entry; an action that changes nothing records none.
- No `.show` schema change: `schemaVersion` stays 3. Old projects open and render the same, except that a « Flash » clip shorter than 1 beat now decays over its own length.
- Ctrl shortcuts stay in the single handler in `App.tsx`. They are ignored while typing in a field (`isEditableTarget`) or while a modal is open (`isModalOpen`).
- The autoprog uses none of the new effects in this chantier: generated programs are unchanged, and the Review Focus 2 snapshot of the pyro chantier must stay green untouched.
- Commit trailer exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Paste where the source lane is gone.** Copied clips whose track was deleted, or a paste after « Nouveau projet », do nothing: no crash, no undo entry. Clips whose track still exists are pasted.
2. **Ctrl+C / Ctrl+V / Ctrl+D inside a text field** act on the text, not on the clips.
3. **One undo step.** A paste of several clips on several lanes, a duplicate, and an Alt+drag are each undone by one Ctrl+Z.
4. **A group of one fixture**, or a fixture's own track, under « Vague », « Éventail », « Vague de tilt » or « Chenillard de couleurs » gives finite values: no NaN, and no division by `count - 1 = 0`.
5. **Pasting before beat 0.** A selection pasted or duplicated near the start never gets a start below 0: the whole group is shifted, keeping its relative offsets.

---

### Task 1: Copy, paste, duplicate, and timing finer than ¼ beat

**Files:**
- Create: `src/renderer/src/ui/timeline/clipboard.ts`
- Modify:
  - `src/renderer/src/store/uiStore.ts`
  - `src/renderer/src/core/time/beatGrid.ts`
  - `src/renderer/src/ui/timeline/geometry.ts`
  - `src/renderer/src/ui/timeline/Timeline.tsx`
  - `src/renderer/src/ui/timeline/ClipView.tsx`
  - `src/renderer/src/ui/timeline/LaneView.tsx`
  - `src/renderer/src/App.tsx`
  - `src/renderer/src/core/effects/registry.ts` (Flash only)
- Test:
  - `tests/ui/clipboard.test.ts`
  - `tests/core/time/beatGrid.test.ts`
  - `tests/core/effects/evaluate.test.ts`
  - `tests/e2e/edition.spec.ts`

**Interfaces:**
- Produces:
  - `SnapMode = 'off' | 'bar' | 'beat' | 'half' | 'quarter' | 'eighth'`, also accepted by `snapBeat`;
  - `MIN_CLIP_LENGTH = 1 / 16`;
  - `ClipboardClip { trackId: Id; param: ParamId; clip: Clip }` and `uiStore` fields `clipClipboard: ClipboardClip[]` (empty by default) with `setClipClipboard(c: ClipboardClip[])`;
  - in `clipboard.ts`:
    - `copySelectedClips(project: ProjectStore, ui: UiStore): boolean`;
    - `pasteClips(project, ui, at: Beat, target?: { trackId: Id; param: ParamId }): boolean`;
    - `duplicateSelectedClips(project, ui): boolean`;
    - `duplicateClipAt(project, ui, clipId: Id, start: Beat): void`.

**Behaviour:**
- **Copy.**
  - `copySelectedClips` stores the selected clips, each cloned, with its track and param.
  - It returns false, and leaves the clipboard unchanged, when no clip is selected.
- **Paste.**
  - `pasteClips` places the clips so that the earliest copied start lands on `at`. Each clip keeps its offset from that earliest start.
  - Each pasted clip gets a new id.
  - Without `target`, each clip goes back to its own `trackId` / `param` lane; clips whose track no longer exists are skipped.
  - With `target`, every clip goes on that lane, which is only allowed when every copied clip has `param === target.param`; otherwise it returns false and changes nothing.
  - If `at` would put a start below 0, the whole group is shifted right so that its earliest start is 0.
  - All clips are added in one `batch`, and the pasted clips become the selection.
  - It returns false, with no undo entry, when nothing was pasted.
- **Duplicate.**
  - `duplicateSelectedClips` copies the selection onto the same lanes, shifted by its span: max end minus min start.
  - It selects the copies.
  - It does not touch the clipboard.
- **Alt+drag.** `duplicateClipAt` adds one copy of the clip at `start`, keeping its length, and selects the copy.
- **Shortcuts** in `App.tsx`:
  - Ctrl+C copies;
  - Ctrl+V pastes at `snapBeat(grid, playheadBeat, snap)`, or at the playhead with no song;
  - Ctrl+D duplicates.
  
  Call `preventDefault` only when the action ran.
- **Context menu on a clip**: « Copier », « Coller », « Dupliquer », a separator, then « Supprimer ».
  - « Coller » is disabled when the clipboard is empty, and pastes at the clicked clip's start.
  - Right-clicking a clip that is already in a multi-selection keeps the selection: « Copier » and « Dupliquer » then act on the whole selection.
- **Context menu on an empty spot of a lane**: one entry, « Coller ici ».
  - It pastes on this lane, at the snapped clicked beat.
  - It is disabled when the clipboard is empty or when a copied clip has another param.
  - This replaces the current `preventDefault`-only handler.
- **Alt+drag.**
  - A move-mode drag that started with Alt held leaves the original in place and calls `duplicateClipAt` at the dropped position.
  - Resizing with Alt held behaves as a plain resize.
  - The preview shows the copy, and the original stays drawn where it was.
- **Snap.**
  - `SNAP_OPTIONS` order and labels: `['off','Off'], ['bar','Mesure'], ['beat','Temps'], ['half','½ temps'], ['quarter','¼ temps'], ['eighth','⅛ temps']`.
  - `quarter` rounds to 1/4 beat and `eighth` to 1/8 beat.
- **Minimum clip length.** `MIN_CLIP_LENGTH = 1/16`. At the maximum zoom of 400 px per beat, that is 25 px.
- **Flash** decays linearly over `min(length, 1)` beats: `max(0, 1 - t / min(length, 1))`, and stays 1 for a zero length. Clips of 1 beat or more are unchanged.

- [ ] **Step 1: Write the failing tests**

`clipboard.test.ts`. Build the stores as `tests/ui/actions.test.ts` does.

| Test | Asserts |
|---|---|
| `copy then paste at beat 8 on the same lanes` | Two clips at 2 and 3.5 on two lanes come back at 8 and 9.5, on their own lanes, with new ids; the selection is the two new clips. |
| `paste skips clips whose track was deleted` | With one track removed, only the other clip comes back. |
| `paste of clips whose tracks are all gone changes nothing` | Undo stack length is unchanged; returns false. |
| `paste on a target lane` | A copied `intensity` clip lands on another track's `intensity` lane. |
| `paste on a target lane of another param is refused` | A `color` clip is refused on an `intensity` lane. |
| `paste never starts below 0` | `at = -2` puts the earliest clip at 0. |
| `duplicate shifts by the selection span` | Clips at 0 (length 2) and 1 (length 4) are copied to 5 and 6. |
| `one undo step per paste and per duplicate` | Each is undone by one `undo()`. |
| `duplicateClipAt keeps the original` | The original stays; the copy is at the given start and selected. |

`beatGrid.test.ts`:
- `snapBeat quarter and eighth`: 1.13 → 1.25 in `quarter`; 1.13 → 1.125 in `eighth`.

`evaluate.test.ts`:
- `a flash shorter than a beat decays over its own length`: a ¼-beat flash gives 0.5 at t = 1/8.
- `a flash of 2 beats still decays over one beat`: it gives 0 at t = 1.

`tests/e2e/edition.spec.ts`. Follow `tests/e2e/etape1.spec.ts` to import the click song and draw a clip.
1. Select a clip, press Ctrl+C, move the playhead, press Ctrl+V: a second `.tl-clip` exists on the same lane.
2. Ctrl+D adds a third.
3. Ctrl+Z three times leaves one clip.
4. With the inspector's name field focused, Ctrl+D does not duplicate.
5. Choose « ⅛ temps » in the snap select, then resize a clip to 1/8 beat: its `data-clip-id` clip has length 0.125 in the store.

- [ ] **Step 2: Run them: they fail**

Run `npx vitest run tests/ui/clipboard.test.ts tests/core/time/beatGrid.test.ts tests/core/effects/evaluate.test.ts`. Expected: FAIL, because `clipboard.ts` does not exist, `quarter` is unknown and the flash is too long.

- [ ] **Step 3: Implement as specified above**

- [ ] **Step 4: Run everything**

Run `npm test`, `npm run typecheck`, `npm run build` and `npm run test:e2e`. Expected: all pass.

- [ ] **Step 5: Commit**

`feat(timeline): copier, coller, dupliquer et placement au ⅛ de temps`

### Task 2: Twelve new effects

**Files:**
- Modify:
  - `src/renderer/src/core/model/types.ts` (`EffectId`)
  - `src/renderer/src/core/effects/registry.ts`
  - `src/renderer/src/ui/panels/Inspector.tsx` (labels)
- Test:
  - `tests/core/effects/newEffects.test.ts`
  - `tests/e2e/edition.spec.ts`

**Interfaces:**
- Produces these `EffectId`s and labels, in this order, after the existing ones of the same param. Each param's list in the library follows registry order.

| `EffectId` | Label |
|---|---|
| `'descente'` | Descente |
| `'vague'` | Vague |
| `'scintillement'` | Scintillement |
| `'pair-impair'` | Pair / impair |
| `'respiration'` | Respiration |
| `'arc-en-ciel'` | Arc-en-ciel |
| `'chenillard-couleurs'` | Chenillard de couleurs |
| `'alternance-couleurs'` | Alternance de deux couleurs |
| `'huit'` | Huit |
| `'ballyhoo'` | Ballyhoo |
| `'eventail'` | Éventail |
| `'vague-tilt'` | Vague de tilt |

- New param keys:
  - `barsPerCycle`, a slider labelled « Mesures par cycle », 0.25–8, step 0.25, shown in bars;
  - `density`, a slider labelled « Densité », 0–1, shown in percent;
  - `color2`, a colour labelled « Deuxième couleur »;
  - `color3`, a colour labelled « Troisième couleur »;
  - `nombre`, an enum labelled « Nombre de couleurs », with options `['2','2 couleurs']` and `['3','3 couleurs']`.
- Hide `color3` when `nombre === '2'`.
- Consumed by Task 3: the colour keys of a clip are its RGB params, in the order `color, from, to, color2, color3`.

**Effects.** In the formulas:
- `P = bars × beatsPerBar` beats;
- `rel = count > 1 ? index / (count - 1) : 0.5`;
- `pos = count > 1 ? 2 × rel − 1 : 0`.

Every value is finite for `count = 1`.

| Effect | Param | Rhythmic | Defaults | Value |
|---|---|---|---|---|
| Descente | intensity | no | `from 1, to 0` | Same ramp as « Montée ». |
| Vague | intensity | yes | `barsPerCycle 1, depth 1` | `1 − depth + depth·(0.5 + 0.5·cos 2π(t/P − index/count))` |
| Scintillement | intensity | yes | `density 0.3, beatsPerStep 0.25` | See note 1. |
| Pair / impair | intensity | yes | `beatsPerStep 1` | 1 when `(index + floor(t / beatsPerStep))` is even, else 0. |
| Respiration | intensity | yes | `barsPerCycle 2, depth 0.8` | `1 − depth·(0.5 + 0.5·cos 2πt/P)`. It starts at full level, is lowest halfway through, then rises again. |
| Arc-en-ciel | color | yes | `barsPerCycle 4, spread 0.25` | HSV with S = 1, V = 1 and hue `frac(t/P + spread·index)`. |
| Chenillard de couleurs | color | yes | `color` red, `color2` blue, `color3` white, `nombre '3'`, `beatsPerStep 1` | `colors[(index + floor(t/beatsPerStep)) mod n]` |
| Alternance de deux couleurs | color | yes | `color` red, `color2` blue, `beatsPerStep 1` | `color` on even steps and `color2` on odd ones, the whole group together. |
| Huit | movement | yes | `barsPerTurn 2, amplitude 30, spread 0` | See note 2. |
| Ballyhoo | movement | yes | `barsPerTurn 1, amplitude 45, spread 0.5` | See note 3. |
| Éventail | movement | no | `amplitude 30` | `pan = amplitude·pos, tilt = 0` |
| Vague de tilt | movement | yes | `barsPerSweep 1, amplitude 20` | `pan = 0, tilt = amplitude·sin 2π(t/P − index/count)` |

Notes:
1. **Scintillement.** With `s = floor(t / beatsPerStep)`, the fixture is lit when `hash(s, index) < density`. A lit step gives `exp(−6·frac(t / beatsPerStep))`, an unlit one gives 0. `hash` is any deterministic integer hash mapped to [0, 1).
2. **Huit.** With `θ = 2π(t/P + spread·index)`: `pan = amplitude·sin θ`, `tilt = amplitude/2·sin 2θ`.
3. **Ballyhoo.** With `θ = 2π(t/P + spread·index)`: `pan = amplitude·sin θ`, `tilt = 0.6·amplitude·sin(2.3θ + 1.7·index)`.

- [ ] **Step 1: Write the failing tests**

`newEffects.test.ts` calls `EFFECTS[id].evaluate` with a hand-built `EffectCtx`.

| Test | Asserts |
|---|---|
| `every new effect is registered with its label and param` | All 12 match the table. |
| `all new effects give finite values for count 1 and count 6, t from 0 to 8` | Includes Review Focus 4. |
| `vague peaks on index 0 at t = 0 and on the next fixture later` | |
| `scintillement is deterministic and lit about density of the steps` | Same inputs give the same output; over 2000 steps the lit fraction is 0.3 ± 0.05. |
| `pair-impair alternates per step` | |
| `respiration is 1 at t = 0 and 1 − depth at half a cycle` | |
| `arc-en-ciel is pure red at t = 0, index 0` | |
| `chenillard-couleurs with nombre '2' never shows color3` | |
| `alternance-couleurs swaps every beatsPerStep` | |
| `eventail spreads pan from −amplitude to +amplitude across the group` | |
| `vague-tilt keeps pan at 0` | |

In `edition.spec.ts`, add a test: the library's Intensité list shows « Vague », and dropping it on a lane creates a clip whose inspector shows « Mesures par cycle ».

- [ ] **Step 2: Run: it fails**

Run `npx vitest run tests/core/effects/newEffects.test.ts`. Expected: FAIL, because the ids are unknown.

- [ ] **Step 3: Implement the effects and the Inspector labels**

- [ ] **Step 4: Run everything**

Run `npm test`, `npm run typecheck`, `npm run build` and `npm run test:e2e`. Expected: all pass. The pyro snapshot is unchanged.

- [ ] **Step 5: Commit**

`feat(effets): douze nouveaux effets`

### Task 3: Colour copy, the « Couleurs du morceau » row, the slider layout and the file name

**Files:**
- Create:
  - `src/renderer/src/ui/colorKeys.ts`
  - `src/renderer/src/ui/windowTitle.ts`
- Modify:
  - `src/renderer/src/store/uiStore.ts`
  - `src/renderer/src/ui/timeline/ClipView.tsx`
  - `src/renderer/src/ui/timeline/KeyframeLane.tsx`
  - `src/renderer/src/ui/panels/fields.tsx`
  - `src/renderer/src/ui/panels/Inspector.tsx`
  - `src/renderer/src/ui/panels/panels.css`
  - `src/renderer/src/ui/TopBar.tsx`
  - `src/renderer/src/App.tsx`
- Test:
  - `tests/ui/colorKeys.test.ts`
  - `tests/ui/windowTitle.test.ts`
  - `tests/e2e/edition.spec.ts`

**Interfaces:**
- Consumes the colour keys from Task 2.
- Produces:
  - in `colorKeys.ts`:
    - `COLOR_LABELS` (moved here from the Inspector, plus `color2` and `color3`);
    - `clipColorKeys(clip: Clip): string[]`;
    - `programColors(project: Project, max = 12): RGB[]`;
  - in `uiStore.ts`: `colorClipboard: RGB | null` and `setColorClipboard(c: RGB | null)`;
  - in `windowTitle.ts`: `windowTitle(filePath: string | null, dirty: boolean): string` and `fileLabel(filePath: string | null): string`.

**Behaviour:**
- **Colour clips: context menu.** On a clip with colour keys, these entries go before « Supprimer ».
  - With one key: « Copier la couleur » and « Coller la couleur ».
  - With several: one « Copier : <label> » and one « Coller : <label> » per key, for example « Copier : Couleur de départ ».
  - « Coller » is disabled when `colorClipboard` is null.
  - A paste is one `updateClip` of that key.
- **Colour keyframes.** A keyframe whose value is an RGB gets « Copier la couleur » and « Coller la couleur » in its existing context menu.
- **`programColors`.**
  - It lists the song's `mainColor` first when there is a song, then every RGB found in colour-lane clips (by their colour keys) and keyframes.
  - Tracks are taken in program order and clips by start.
  - Colours are deduplicated by their hex string and capped at `max`.
- **`ColorField`** gets an optional `swatches?: RGB[]` prop.
  - When it is non-empty, it renders a small caption « Couleurs du morceau » under the field, followed by one button per swatch.
  - Each button has `aria-label` set to the hex value and commits that colour on click.
  - The Inspector passes `programColors(project)` to the clip and keyframe colour fields, but not to « Couleur principale ».
- **Slider layout.**
  - In `.pn-slider`, the label takes its own full-width first row; the range input and its value share the second row.
  - The label is never drawn over or under the input.
  - Check it on every effect that has sliders, at the narrowest right-panel width.
- **Title.**
  - `fileLabel` returns the file's base name. It splits on both `/` and `\`, and gives « Sans titre » for null.
  - `windowTitle` returns `LightJam — <fileLabel>`, followed by ` •` when `dirty`.
  - `App` sets `document.title` from it. Electron then shows it in the window title bar, because `main` does not block `page-title-updated`; check that.
  - The top bar shows `fileLabel` after the logo, followed by « • » when dirty. Its `title` attribute is the full path.

- [ ] **Step 1: Write the failing tests**

`colorKeys.test.ts`:

| Test | Asserts |
|---|---|
| `clipColorKeys` | `couleur-fixe` → `['color']`; `fondu-couleur` → `['from','to']`; `chenillard-couleurs` → `['color','color2','color3']`; `niveau` → `[]`. |
| `programColors lists the main colour first, dedups, caps at max` | |

`windowTitle.test.ts`:

| Input | Expected |
|---|---|
| `(null, false)` | `LightJam — Sans titre` |
| `('C:\\a\\b\\Mon morceau.show', true)` | `LightJam — Mon morceau.show •` |
| `('/x/y.show', false)` | `LightJam — y.show` |

`edition.spec.ts` gets these tests:
1. Right-click a « Couleur fixe » clip, choose « Copier la couleur », then right-click another colour clip and choose « Coller la couleur »: both clips have the same colour in the store. Then one Ctrl+Z restores the second clip's colour.
2. The window title (`await window.title()`) contains « Sans titre » on a new project, and contains `•` after an edit.
3. Select a « Pulsation sur les temps » clip: the bounding box of the « Profondeur » label ends above the top of its range input.

- [ ] **Step 2: Run: it fails**

Run `npx vitest run tests/ui/colorKeys.test.ts tests/ui/windowTitle.test.ts`. Expected: FAIL, because the modules do not exist.

- [ ] **Step 3: Implement as specified above**

- [ ] **Step 4: Run everything**

Run `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e` and `npm run build:win`. Expected: all pass.

- [ ] **Step 5: Commit**

`feat(edition): copier une couleur, couleurs du morceau, curseurs lisibles, nom du fichier`
