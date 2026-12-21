# Étape 3 — Export vidéo : conception

**Origin.** The approach and the user-facing design were approved in the 2026-12-19 conversation (« tes propositions pour le rendering sont nickel »). This document writes them down, adds the technical choices, and covers spec §10 (`2026-12-18-simulateur-lumiere-design.md`).

## Intention

Turn a song's lighting program into a video file the band can watch and share: 3D render plus the song's audio, smooth (rendered frame by frame, slower than real time), 100 % offline, with nothing to install.

## What the user sees (approved)

The « 🎬 Rendu » tab, until now marked « bientôt », becomes active once a song is loaded. Settings:
- **Format:** « Horizontal 16:9 » or « Vertical 9:16 ».
- **Résolution:** 720p, 1080p (default) or 4K. The number names the short side, so 1080p is 1920×1080 in horizontal and 1080×1920 in vertical.
- **Images par seconde:** 30 (default) or 60.
- **Caméra:** « Face », « Côté », « Plongée » or « Réalisateur » (default). In « Réalisateur » mode the shot changes at each section and the camera makes slow tracking moves.
- **Durée:** « Morceau entier » or « Boucle sélectionnée ». The second is disabled when there is no loop in the timeline.

Below the settings, a live preview of the framing shows the frame at the playhead, at the chosen aspect ratio. Then the button « Exporter la vidéo… ».

The export flow:
1. The save dialog appears, suggesting `<song title>.mp4`.
2. While rendering, the preview shows the frame being rendered. A progress bar shows the percentage, the time already spent and the time remaining, and an « Annuler » button.
3. **Cancelling** deletes the partial file.
4. **At the end:** « Vidéo enregistrée », with the button « Afficher dans le dossier ».
5. **On error:** a message, and the partial file is deleted.

The video is always rendered at « haute » quality with the full crowd, whatever the editor setting. The editor is not touched: its quality, its camera and the playhead come back as they were.

## Technical choices (Claude's calls)

- **Encoding:** WebCodecs, built into Chromium/Electron, with H.264 (`avc`) video and AAC audio, in MP4. The MP4 muxing uses the **mediabunny** library (MPL-2.0, pure TypeScript, bundled; the `licenses` script lists it). There is no ffmpeg and no external tool.
  - Before rendering, `canEncode('avc')` and `canEncode('aac')` are checked at the requested resolution. If either fails, a clear message appears and nothing starts.
  - The bitrate uses mediabunny's `Quality('high')`.
- **Writing:** the file is written as it goes, with no whole-file buffer: a 4K video can weigh several GB.
  - Main opens the file chosen in its own dialog and returns an opaque handle id.
  - The renderer sends `(id, position, bytes)` chunks.
  - Main deletes the file on cancel or error.
  - The renderer never sees or chooses a path, following the existing `pathGuard`.
- **Rendering:**
  - A dedicated R3F `<Canvas>` at the target size (dpr 1), `frameloop="never"`, `preserveDrawingBuffer`. It is hidden during the render and shown scaled down as the preview.
  - For each frame `i`, with `t = start + i / fps` seconds: `playheadBeat = secondsToBeat(grid, t)`, then `advance(t)` with a deterministic clock (`elapsedTime = t`, `delta = 1/fps`), so animations, strobes, pyro and crowd depend only on `t`, then the frame is added to the encoder.
  - The scene is the same as the editor's (`StageView` without editing tools), built from shared components.
- **Audio:** the song (`AudioData.bytes`) is decoded with an `OfflineAudioContext` at 48 kHz stereo, cut to `[start, end)`, then sent to the encoder.
- **Shots in « Réalisateur » mode:**
  - A pure, deterministic function `directorShots(song, stage, range)` gives one shot per section, or one every 8 bars in a section longer than 8 bars.
  - Shots cycle through a list of camera positions derived from the presets: face wide, face close, side, high angle, three-quarter.
  - The shot follows the section's energy: high-energy sections favour close and three-quarter shots.
  - Each shot moves slowly from a starting position to an ending position (dolly or lateral move), with smoothing.
  - There is never the same shot twice in a row. Cuts fall exactly on the section start.
- **Vertical:** same presets and same vertical field of view. The frame is narrower, so the shot is tighter, as approved. In « Réalisateur » mode the camera aims at the stage centre.

## Goals, non-goals

- **Goal:** a 3-minute song at 1080p30 rendered without a stutter on the band's computers. Slow is fine, as long as the progress bar says how long.
- **Not now:**
  - a user-defined camera path;
  - other formats (WebM, GIF);
  - titles or overlays;
  - rendering in the background while the user keeps editing. The Rendu tab stays on screen during the render, and switching tabs is blocked.
- **Anti-goals:**
  - a video that differs from what the editor shows at the same instant;
  - an export that leaves a corrupted file behind it.

## Left to the builder

- The exact list of « Réalisateur » shots and their moves, within the frame above.
- The layout of the Rendu tab, following the panels' style.
- Remembering the export settings for the session. They are not saved in the `.show`, since the schema is unchanged.
