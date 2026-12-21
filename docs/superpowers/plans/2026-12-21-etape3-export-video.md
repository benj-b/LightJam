# Étape 3 : plan d'implémentation de l'export vidéo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export the song's 3D show with its audio as an MP4 file, from the « Rendu » tab.

**Architecture:**
- A main-process file sink writes the MP4 as it is produced; the renderer only holds an opaque handle.
- In the renderer, an encoder module wraps mediabunny (H.264 + AAC, MP4).
- A dedicated R3F canvas renders frame by frame from a deterministic clock.
- The pure `directorShots` function drives the camera in « Réalisateur » mode.
- The Rendu tab holds the settings, the preview, the progress and the cancel button.

**Tech Stack:** Electron 44 (WebCodecs), React 19, @react-three/fiber 9, three 0.187, zustand, mediabunny (new dependency), vitest, Playwright `_electron`.

**Spec:** `docs/superpowers/specs/2026-12-21-etape3-export-video-design.md`

## Global Constraints

- **Offline, no external tool.**
  - 100 % offline; no ffmpeg or any other external tool.
  - The only new dependency is `mediabunny`, as a runtime dependency. Check its API with Context7 (`/vanilagy/mediabunny`) before you use it.
  - Make sure `npm run licenses` picks it up.
- **Paths stay in main.**
  - The renderer never builds or sees a file path for the export: main shows the dialog and returns a handle.
  - Main deletes the file on cancel or error.
- **Encoding.**
  - Video codec `avc`, audio codec `aac`, container MP4, `Quality('high')`.
  - Audio is 48 kHz stereo.
  - Check `canEncode` at the requested size before starting.
- **Sizes.** The short side is 720, 1080 or 2160: horizontal gives 1280×720, 1920×1080 or 3840×2160; vertical swaps width and height.
- **Frame rate.** 30 or 60 fps.
- **Frames.** Frame `i` shows song time `t = start + i / fps`. The video lasts `end − start`, and the audio covers exactly the same range.
- **Render settings.** The render always uses the « haute » quality settings and the full crowd. When it ends or is cancelled, the editor's quality, playhead, play state and camera are restored.
- **UI copy.** French, exactly as written in the spec and in this plan.
- **Commits.** The trailer is exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Cancelling or failing midway leaves no file behind.** This covers a press on « Annuler », an encoder error, the window closing during the export, and a disk-full write error.
2. **Determinism.** Rendering the same frame twice gives the same image: no animation reads wall-clock time, `performance.now()` or a real `delta` during an export. This includes the house-lights fade, which uses `delta`, `beamProps`, which uses `clock.elapsedTime`, the drei `Stars` and the crowd.
3. **Audio/video sync.** With a loop that starts mid-song, the first video frame and the first audio sample are the same song instant, and the two durations match within one frame.
4. **Unsupported resolution.** If 4K or 60 fps is not encodable on the machine, the user gets a clear French message before any file is created.
5. **Editor state comes back.** After the export (done or cancelled), the playhead, the quality setting and the editor camera are as before, and playback is stopped.

---

### Task 1: File sink, encoder and audio range

**Files:**
- Create:
  - `src/main/exportSink.ts`
  - `src/renderer/src/export/encoder.ts`
  - `src/renderer/src/export/audioRange.ts`
- Modify:
  - `src/main/index.ts`
  - `src/preload/index.ts` and its `LightJamApi` type
  - `package.json` (dependency `mediabunny`)
- Test:
  - `tests/main/exportSink.test.ts` (or next to `tests/pathGuard.test.ts`, following the existing layout)
  - `tests/export/audioRange.test.ts`

**Interfaces:**
- Produces (main):
  - `createExportSink(fsLike)` with `open(path): Promise<number>`, `write(id, position, bytes)`, `close(id)` and `abort(id)` (closes, then deletes the file);
  - IPC `export:choose-file` (`defaultName`) → `{ id: number; fileName: string } | null`, plus `export:write`, `export:close`, `export:abort` and `export:reveal(id)`. `export:reveal` calls `shell.showItemInFolder` on the closed file.
  - When the window closes, every open handle is aborted.
- Produces (preload, on `window.api`):
  - `exportChooseFile(defaultName)`;
  - `exportWrite(id, position, bytes)`;
  - `exportClose(id)`;
  - `exportAbort(id)`;
  - `exportReveal(id)`.
- Produces (renderer):
  - `audioRange(buffer: AudioBuffer, startSec: number, endSec: number, ctx: BaseAudioContext): AudioBuffer`, a copy of `[start, end)` that keeps the sample rate and channels;
  - `decodeSongAudio(bytes: Uint8Array): Promise<AudioBuffer>` (OfflineAudioContext, 48 kHz, stereo);
  - `checkEncodable(width: number, height: number, fps: number): Promise<string | null>`, which returns null or the French message « Cette machine ne sait pas encoder une vidéo de cette taille. Essaie une résolution plus petite. »;
  - `createVideoEncoder({ canvas, width, height, fps, audio: AudioBuffer | null, sinkId }): { addFrame(i: number): Promise<void>; finish(): Promise<void>; cancel(): Promise<void> }`. It uses mediabunny with `Mp4OutputFormat` and `StreamTarget`, whose chunks go to `exportWrite` at their position, a `CanvasSource` and an `AudioBufferSource`. `finish` finalizes, then calls `exportClose`. `cancel` calls `output.cancel()`, then `exportAbort`.

- [ ] **Step 1: Write the failing tests**

`exportSink.test.ts` (real temp dir):

| Test | Expected |
|---|---|
| writes chunks at their positions | Writes chunks out of order and checks the bytes. |
| abort deletes the file | The file no longer exists after `abort`. |
| abort after close is a no-op | No error. |
| write on an unknown id rejects | The call rejects. |

`audioRange.test.ts`, using a small `AudioBuffer` stand-in or the jsdom-free fake the project already uses:

| Test | Expected |
|---|---|
| cuts 1.0–2.5 s of a 4 s buffer at 48 kHz | 72000 frames, first sample = source sample 48000. |
| end beyond the buffer is clamped | |
| start ≥ end gives an empty range error | |

- [ ] **Step 2: Run them, they fail**

Run `npx vitest run` on those files. Expected: FAIL, the modules don't exist.

- [ ] **Step 3: Implement**

Write the sink with `fs/promises` `FileHandle.write(buffer, 0, len, position)`. Validate the IPC arguments: integer id, non-negative integer position, `Uint8Array` bytes.

- [ ] **Step 4: Run everything**

Run `npm test`, `npm run typecheck` and `npm run build`. Expected: all pass.

- [ ] **Step 5: Commit**

Commit message: `feat(export): écriture du fichier vidéo et encodeur MP4`.

### Task 2: Export scene, deterministic clock, « Réalisateur » shots

**Files:**
- Create:
  - `src/renderer/src/core/export/shots.ts`
  - `src/renderer/src/three/ExportStage.tsx`
  - `src/renderer/src/export/renderVideo.ts`
- Modify: `src/renderer/src/three/StageView.tsx` and the 3D components that read wall-clock time or `delta` (SceneLights' `HouseLights`, FixtureModel/`beamProps`, drei `Stars`), so the export clock drives them.
- Test:
  - `tests/core/export/shots.test.ts`
  - `tests/export/renderVideo.test.ts`

**Interfaces:**
- Consumes: Task 1's encoder and its `audioRange` / `decodeSongAudio`.
- Produces:
  - `type ExportCamera = 'face' | 'cote' | 'plongee' | 'realisateur'`;
  - `interface Shot { start: number; end: number; from: CameraPreset; to: CameraPreset }`, with times in seconds;
  - `directorShots(song: Song, stage: Stage, range: { start: number; end: number }): Shot[]`;
  - `cameraAt(shots: Shot[], t: number): CameraPreset`, which eases (smoothstep) from `from` to `to` over the shot;
  - `fixedShot(stage, preset, range): Shot[]` (one static shot);
  - `<ExportStage width height camera={(t) => CameraPreset} onReady={(api) => void} />`, where `api = { canvas: HTMLCanvasElement; renderAt(t: number): void }`;
  - `renderVideo(opts: { width; height; fps; start; end; camera: ExportCamera; sinkId; onProgress(p: { frame; total; elapsedSec; remainingSec }): void; signal: AbortSignal }): Promise<'done' | 'cancelled'>`.

**Behaviour:**
- **The export canvas.** `ExportStage` renders the same scene as `StageView` with no editing tools (no selection, handles or drag layer), at « haute » settings with the full crowd.
  - Canvas setup: `frameloop="never"`, `dpr={1}`, `gl={{ preserveDrawingBuffer: true, antialias: true }}`, fov 45.
- **`renderAt(t)`.** Sets `uiStore.setPlayhead(secondsToBeat(grid, t))`, places the camera from `camera(t)`, then calls R3F's `advance` so that `clock.elapsedTime = t` and `delta = 1 / fps`. Check how R3F 9 sets the clock under `frameloop="never"` with Context7.
- **Wall-clock time.** While an export runs, no 3D component reads wall-clock time: `HouseLights` and `beamProps` take `delta` and `elapsedTime` from the R3F state the export drives. Outside export, behaviour is unchanged.
- **`directorShots`.**
  - One shot per section in range, clipped to the range; a section longer than 8 bars is split every 8 bars.
  - Each shot's pose comes from a deterministic sequence over at least five poses derived from `cameraPresets(stage)`: face wide, face close (×0.6 distance), side, high angle, three-quarter (45° between face and side). The sequence is seeded by `song.programSeed` and the shot index.
  - Sections whose energy class is `haute` (`sectionEnergyClasses`) favour close and three-quarter poses.
  - Two consecutive shots never use the same pose.
  - `to` is `from` moved toward the target by 10–20 % (a dolly) or shifted sideways by 1–2 m.
  - Shots tile the range with no gap.
  - Without sections, the range is split every 8 bars.
- **Fixed cameras.** « Face », « Côté » and « Plongée » are one static shot.
- **`renderVideo`.**
  1. Decodes and cuts the audio, then creates the encoder.
  2. For each frame `i < round((end − start) · fps)`, calls `renderAt(start + i / fps)`, then `addFrame(i)`, then reports progress. The remaining time is the mean time per frame so far × frames left.
  3. Stops the moment `signal` aborts, cancels the encoder and returns `'cancelled'`.
  4. Calls `finish()` and returns `'done'`.
  5. On any error, cancels the encoder and rethrows.
  6. In every case, restores the playhead, play state and quality (`try/finally`), and pauses the transport first.

- [ ] **Step 1: Write the failing tests**

`shots.test.ts`:

| Test | Asserts |
|---|---|
| shots tile the range with no gap and no overlap, cut on section starts | |
| no two consecutive shots share a pose | |
| a 20-bar section is split at 8 and 16 bars | |
| same inputs give the same shots | |
| a range inside one section gives shots clipped to it | |
| `cameraAt` returns `from` at the shot start and `to` at its end | |

`renderVideo.test.ts`, with a fake stage api and a fake encoder:

| Test | Asserts |
|---|---|
| 2 s at 30 fps renders 60 frames at t = start + i/30 | |
| abort after 10 frames returns `'cancelled'` and calls `cancel` | |
| an encoder error cancels, rethrows and restores the playhead | |
| progress reports increase and the last one is total | |

- [ ] **Step 2: Run them, they fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run everything**

Run `npm test`, `npm run typecheck`, `npm run build` and `npm run test:e2e`. Expected: all pass, and the editor 3D is unchanged.

- [ ] **Step 5: Commit**

Commit message: `feat(export): rendu image par image et caméra « Réalisateur »`.

### Task 3: The « Rendu » tab

**Files:**
- Create:
  - `src/renderer/src/ui/tabs/RenderTab.tsx`
  - `src/renderer/src/ui/tabs/render.css` (or extend the existing tab styles)
- Modify:
  - `src/renderer/src/ui/TopBar.tsx` (the Rendu tab is no longer « soon »; it is disabled without a song)
  - `src/renderer/src/App.tsx`, or wherever tabs are mounted
  - `src/renderer/src/store/uiStore.ts` (export settings for the session)
- Test:
  - `tests/ui/renderTab.test.tsx`
  - `tests/e2e/export.spec.ts`

**Interfaces:**
- Consumes `renderVideo`, `ExportStage`, `checkEncodable` and `window.api.export*`.
- Produces `uiStore.exportSettings: { format: 'horizontal' | 'vertical'; resolution: 720 | 1080 | 2160; fps: 30 | 60; camera: ExportCamera; range: 'song' | 'loop' }`. Defaults: horizontal, 1080, 30, realisateur, song.

**Behaviour, with exact copy:**
- **Settings form.** Uses the panel field components:

  | Setting | Options | Note |
  |---|---|---|
  | « Format » | « Horizontal 16:9 », « Vertical 9:16 » | |
  | « Résolution » | « 720p », « 1080p », « 4K » | |
  | « Images par seconde » | « 30 », « 60 » | |
  | « Caméra » | « Réalisateur », « Face », « Côté », « Plongée » | |
  | « Durée » | « Morceau entier », « Boucle sélectionnée » | The second is disabled without a loop. |

  - Below the form, the line « Vidéo de <m:ss>, <W>×<H>, <fps> images/s ».
- **Preview.** It shows `ExportStage` at the chosen aspect ratio, fitted in the tab, at the playhead. Use a smaller canvas size for the preview; the real size is only used during the export.
- **Export button.** « Exporter la vidéo… » first runs `checkEncodable`, and shows its message if it fails. It then asks for the file with the default name `<song title or project name>.mp4`; cancelling that dialog does nothing.
- **While exporting:**
  - the form is disabled;
  - a progress bar shows the line « Image <i> / <n> — <p> % — écoulé <m:ss> — reste environ <m:ss> »;
  - the « Annuler » button is shown;
  - switching tabs, the Ctrl shortcuts and play are blocked; the top bar tabs are disabled.
- **Done.** « Vidéo enregistrée : <fileName> » and the « Afficher dans le dossier » button.
- **Cancelled.** « Export annulé ».
- **Error.** « L'export a échoué : <message> ».
- **Closing the window during an export.** It asks the usual way. If the user closes anyway, main aborts the open handle (Task 1).

- [ ] **Step 1: Write the failing tests**

`renderTab.test.tsx`:

| Test | Asserts |
|---|---|
| tab disabled without a song | |
| « Boucle sélectionnée » disabled without a loop | |
| size line reads « 1080×1920 » for vertical 1080p | |
| export button disabled while exporting | |

`export.spec.ts`. Follow `tests/e2e/etape1.spec.ts` to import the click song. Stub the save dialog in main the way existing specs stub dialogs, or with `electronApp.evaluate`.
1. Set a 2-second loop, choose 720p / 30 / « Face » / « Boucle sélectionnée », and export. Wait for « Vidéo enregistrée ».
2. Read the file in Node. Its bytes 4–8 are `ftyp`, and parsing it with mediabunny `Input` gives a video track of 1280×720, an audio track, and a duration of 2 s ± 1/30.
3. Start an export of the whole song, click « Annuler » after the first progress line, and wait for « Export annulé »: the file does not exist.

- [ ] **Step 2: Run them, they fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run everything**

Run `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e` and `npm run build:win`. Then export a 10-second « Réalisateur » 1080p clip of a reference song in the real app, look at a few frames, and describe them in the report. The clip goes under the git-ignored `.superpowers/demo/`, never in the repo.

- [ ] **Step 5: Commit**

Commit message: `feat(export): onglet Rendu, export MP4 avec le son`.
