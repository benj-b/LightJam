# Journal des décisions — étape 3, export vidéo

Branche `etape3-export-video`, de 1e12fe3 à 7cea3f2. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-21-etape3-export-video-design.md` ; plan : `docs/superpowers/plans/2026-12-21-etape3-export-video.md`.

## Décisions prises (Ruling)

- Ruling: mediabunny (MPL-2.0) as the MP4 muxer/WebCodecs wrapper — the only new dependency, bundled, offline — cost if wrong: swap the muxer behind encoder.ts
- Ruling: export settings live in uiStore for the session, not in the .show (no schema change) — cost if wrong: settings reset at each launch
- Ruling: mediabunny goes to devDependencies like every other renderer library (electron-vite bundles it; the plan's « runtime dependency » would pack its node_modules into the asar) — cost if wrong: none (licenses script reads devDeps too — verify)
- Ruling: the sink writes to `<path>.partial` next to the target and renames onto the target on close; abort deletes the .partial — an export cancelled over an existing file leaves the old file intact — cost if wrong: a stray .partial if the app crashes mid-export
- Ruling: fix round 1 takes I1, I2 and minors 3, 4, 6 (Electron/user-visible or cheap); minor 5 deferred (Windows target, window-all-closed path already waits)
- Ruling: keep antialias (MSAA): Review Focus 2 « same frame twice gives the same image » means the same scene state; the driver's MSAA gives ≤ 2/255 noise on ~0.2 % of channels, invisible — rendering at 2× without MSAA would cost ~4× GPU — cost if wrong: two exports are not bit-identical
- Ruling: shots.ts must not live in core/ while it imports three/ (core never depends on three) — move it to src/renderer/src/export/ (with its test) in the fix round, or move the pure preset math to core — cost if wrong: none
- Ruling: drei Stars placed at random per mount accepted (fixed within one export) — cost if wrong: two exports of an open-air venue show different star fields
- Ruling: M2 accepted — a section of 8–9 bars stays one shot (no ≤1-bar tail shot) and a section start within 1 s of a range edge is not a cut (no flash shot) — cost if wrong: a shot slightly longer than 8 bars
- Ruling: fix round 1 takes I1, M1, M3, M4, plus a screenshot check that the editor Scène view looks unchanged; M5 deferred (existing editor behaviour, one frame)
- Ruling: the StepRail « Rendu » step must stop showing « Bientôt » (user-visible inconsistency) — goes into the fix loop even though StepRail.tsx was not in the brief's file list
- Ruling: the editor 3D pauses (frameloop 'never') while the Rendu tab is shown — the tab hides it anyway; saves the GPU during exports — cost if wrong: none visible
- Ruling: the preview during an export copies the hidden export canvas ~10×/s into a visible canvas (CSS scaling would make R3F resize it) — cost if wrong: a choppy preview, not the video
- Ruling: fix round 1 takes the StepRail item, every user-visible minor (loop label, reveal failure, truncation, apostrophe), the two test gaps, and an e2e assertion that the playhead, play state and quality are restored after an export; the RenderTab split is deferred
- Ruling: the single fix wave takes I1, I2, M1–M5 and M7; M6 deferred (performance only)
- Ruling: I2 — retry the rename a few times on EPERM/EBUSY/EACCES; on final failure keep the video under a free sibling name (« <nom> (2).mp4 ») and report that name in « Vidéo enregistrée » — cost if wrong: a second file next to the old one
- Ruling: M2 — closing the window during an export always asks « Un export vidéo est en cours. Fermer quand même ? » (Fermer / Continuer l'export), whatever the project's dirty state — cost if wrong: one more dialog
- Ruling: M5 — the temporary file is opened exclusively ('wx'); if `<path>.partial` exists, use `<path>.<n>.partial` — cost if wrong: none

## Points mineurs reportés

- T1: minor (deferred): on macOS, a quit via app.quit() without window-all-closed does not wait for partial-file deletion
- T1: minor (deferred): a crash mid-export can leave a stray .partial next to the target
- T1: minor (deferred): IPC errors reach the renderer prefixed « Error invoking remote method… » (strip it in the UI)
- T2: minor (deferred): the drummer's sit/stand switch is React state set in useFrame — one frame of lag, also in exports
- T3: minor (deferred): RenderTab.tsx is 419 lines (PlayheadPreview / fitPreview / useBoxSize could move out)
- T3: minor (deferred): the e2e compares the restored playhead to bar.beat and 0.1 s (no store exposed to e2e)
- T4: minor (deferred): while the song plays on the Rendu tab, the idle preview renders every frame twice (performance only)
- Final: minor (deferred): if the .partial itself stays locked through the sibling-name retries, the video is still deleted
- Final: minor (deferred): a dev-only renderer reload during an export leaves main's exporting flag set until the window closes
- Final: minor (deferred): a stray .partial left by a crash is not reused (next export writes <path>.1.partial)

## Avancement

- Task 1: complete (commits 1e12fe3..115c69a, review clean)
- Task 2: complete (commits 115c69a..85b3add, review clean)
- Task 3: complete (commits 7745a19..ad3851a, review clean)
- Final review: dispatched (1e12fe3..ad3851a, opus)
- Final review: ready with fixes — I1 GPU context loss mid-export unnoticed (black/frozen video saved as done), I2 a failed final rename deletes the finished video (Windows file locks); minors M1 hidden export started in the dialog window, M2 closing a clean project during an export asks nothing, M3 no powerSaveBlocker, M4 unbounded write position, M5 'w' would clobber a user's own X.mp4.partial, M6 preview renders twice per frame while playing, M7 @types listed as shipped licences
- Final fix wave: dispatched (base ad3851a, opus)
- Final fix wave: DONE (7cea3f2) — 981 tests, e2e 21/21, build:win OK, packaged 2/2
- Final re-review: 8/8 addressed, no new C/I
