# Journal de développement — phase 1 (décisions et points différés)

Copie du registre de travail utilisé pendant le développement de la phase 1 (tâches 1 à 16, relectures, relecture finale). Les lignes `Ruling:` sont les décisions prises en route, les lignes `minor (deferred)` les petits points laissés pour plus tard.

# SDD ledger — plan: D:/Utilisateurs/Ben/Documents/Projets/test_lumiere_musique/docs/superpowers/plans/2026-12-18-phase1-simulateur.md

Spec: docs/superpowers/specs/2026-12-18-simulateur-lumiere-design.md
Branch: phase1-simulateur (from main 832a31c). Remote origin = github.com/benj-b/LightJam (private, created by user).

## Pre-flight scan

| Pair / task | Produces vs consumes | Finding |
|---|---|---|
| T1 | git init / .gitignore | Already done by controller (repo + .gitignore exist). Ruling below. |
| T2 → T3,T5,T7,T8,T9,T10,T12b | types, VENUE_PRESETS (+crowdSize, audienceDepth), createEmptyProject | consistent |
| T3 → T9,T10,T12b | FIXTURE_TYPES, buildKit, roles | role names match T9 table |
| T4 → T6/T7,T8,T12b,T13 | constantGrid, barAt, barStartBeat, secondsToBeat | T13 test reuses T4 6/8 example: consistent |
| T5 ← T2 | newSongProjectFromRig keeps member/fixture/group ids | consistent with spec §9 |
| T6 → T7 | MonoAudio, spectra, estimateTempo null on silence | consistent with T7 fallback |
| T7 → T9,T11,T12b,T14 | MOODS (+crowdEnergy), suggestMood, analyzeSong | consistent |
| T8 → T9,T12,T14 | EFFECTS, evaluateFixtureState | consistent |
| T9 → T10,T12b | generateProgram, energy.ts sectionEnergyClasses | T12b consumes from T9: ok |
| T10 → T11..T15 | stores/actions | consistent |
| T12 → T12b | MemberFigure/StageView modified by T12b, QUALITY_SETTINGS | consistent |
| T11,T15 → T16 | File menu in-app, dialogs stubbed | consistent |
| Each task self-consistency | tests vs code | T7 expected names ['Intro','Refrain 1','Couplet','Refrain 2'] consistent with naming rule; T9 tertile rule leaves Couplet/Refrain split to implementer (Refrain must be haute) |

Ruling: T1 skips `git init` and .gitignore creation (already present, contents match plan) — repo created by controller to link user's GitHub remote — costs nothing if wrong.
Ruling: pushes to origin happen on branch phase1-simulateur only (user's own private repo, created for this work); no merge to main without user — cost if wrong: a visible branch on their repo.

## Progress
Task 1: dispatched (base 832a31c, implementer sonnet)
Task 1: implementer DONE_WITH_CONCERNS (d38fdc5) — concerns are observations (playwright browsers not installed → T16; template appId/author; npm audit). Review dispatched (sonnet).
Task 1: review → Approved but 2 Important (IPC ping demo left; electron-builder.yml publish example.com + template ids). Entering fix round 1.
Task 1: minor (deferred): package.json author/homepage/description template values; README template; setAppUserModelId('com.electron'); base.css template vars; tsconfig.web.json redundant includes; smoke test formatting.
Task 1: fix round 1/5 (2 addressed, 0 open; commits d38fdc5..dc29bc2)
Task 1: minor (deferred): double blank line src/main/index.ts; mac.extendInfo NSDocuments/NSDownloads usage strings.
Ruling: re-reviewer suggested a different Co-Authored-By model name — ignored; plan Global Constraint (Claude Opus 5.5) stands.
Task 1: complete (commits 832a31c..dc29bc2, review clean)
Task 2: dispatched (base dc29bc2, implementer haiku)
Task 2: implementer DONE_WITH_CONCERNS (dd0dc00). Concerns: tests/ not type-checked (minor, deferred); attribution line used the subagent's own model.
Ruling: Co-Authored-By line follows each committing agent's own harness attribution (honest model name) rather than the plan's hard-coded Opus line — reviewers must not flag it — cost if wrong: cosmetic commit trailers.
Task 2: minor (deferred): tests/ not covered by any tsconfig typecheck.
Task 2: minor (deferred): French comments in types.ts (plan-mandated verbatim); presets salle/plein-air + crowdSize not asserted; long single-line interfaces.
Task 2: complete (commits dc29bc2..dd0dc00, review clean)
Task 3: dispatched (base dd0dc00, implementer sonnet)
Task 3: implementer DONE (e1166c1). Interface fact: aim convention pan 0 → −z, tilt −90 = straight down (kits.ts) — carry to Tasks 8/12. Floor fixtures y=0.2.
Task 3: minor (deferred): coincident x positions between batches sharing anchor (PAR/lyre-spot front truss; wash/barres/beams rear floor) — visible overlap in 3D, final review should decide; 80% span not asserted; ALL_PARAMS shared by reference; nested ternary in suggestKitLevel.
Task 3: complete (commits dd0dc00..e1166c1, review clean)
Task 4: dispatched (base e1166c1, implementer sonnet)
Ruling (T4): setMeterFrom inserts/replaces at atBeat, keeps later changes; off-boundary change closes the previous bar early; constantGrid default meter 4/4; snap 'bar' ties → earlier; grid needs ≥2 beats — cost if wrong: timeline bar numbering differs from user expectation.
Task 4: implementer DONE (da2d9a2)
Task 4: review → Needs fixes: 1 Important (French comments in beatGrid.ts). Fix round 1 started.
Task 4: minor (deferred): snapBeat may return -0; constantGrid no bpm>0/finite validation + last-beat ulp; setMeterFrom no beatsPerBar validation; check() doesn't verify strictly increasing beatTimes; test gaps (barCount w/ meters, barAt/barStartBeat inverse, snap bar in shortened bar).
Task 4: fix round 1/5 (1 addressed, 0 open; commits da2d9a2..21c4672)
Task 4: complete (commits e1166c1..21c4672, review clean)
Task 5: dispatched (base 21c4672, implementer sonnet)
Ruling (T5): zip layout project.json + audio/<name>; corrompu covers unzip/JSON/shape failures; schemaVersion absent→1; newSongProjectFromRig deep-copies, keeps quality, lastTab 'scene'.
Task 5: implementer DONE (4f66633)
Task 5: minor (deferred): message test asserts only 'corrompu' text; 'musique' as never tab in test; reuseRig schemaVersion from source; MIGRATIONS missing-step guard; audio name not sanitised (consumer writing to disk must sanitise — relevant T11).
Task 5: complete (commits 21c4672..4f66633, review clean)
Task 6: dispatched (base 4f66633, implementer opus — DSP judgment)
Ruling (T6): resample 22050 linear, hop 512, flux log(1+100·mag) half-wave normalised; downbeat test = clickTrack shifted so kick at tracked beat 1; clickTrack defaults sr 44100, kicks on 1&3 in 4/4, seeded noise; decodeWav supports PCM16/24, float32, EXTENSIBLE; unreachable thresholds → report, not weaken.
Task 6: implementer DONE_WITH_CONCERNS (6a84205): octave errors >170 BPM (prior), hat-level sensitivity, flux[0] deviation, linear decimation aliasing (synth hat band-limited as workaround), mags ~85MB/8min.
Ruling (T6): flux[0] deviation accepted — keeps first beat on files starting on a hit — cost if wrong: none observed.
Ruling (T6): octave errors are a correctness issue for real rock tempos (up to ~190 BPM): add octave resolution among bpm×{½,1,2} in [60,200] via comb-sum of autocorrelation at lag multiples with milder prior; tests 172/176/180/190 → ±1.5 — cost if wrong: some songs detected double/half (UI ×2/÷2 control to be added in T13, see below).
Ruling (T6): real recordings need anti-alias low-pass before decimation to 22050 (not only the synth) — required fix pre-review.
Carry to T13: TempoLane must offer "Tempo ×2" / "Tempo ÷2" actions (regrid beatTimes by inserting midpoints / dropping every other beat) — user-correctable octave errors.
Task 6: minor (deferred): Spectra.mags ~85MB for 8-min file (consider streaming features later).
Task 6: pre-review fixes done (29f7a9d): octave comb + off-beat penalty 0.75 (all sweep tempos 60–190 correct; 120 quiet-hat → 120); 31-tap sinc anti-alias; synth hat full-band.
Ruling (T6): accept off-beat penalty trade-off (90 BPM w/ strong off-beats → 180; 110 w/ strong off-beats → 73.3) — user-correctable. Carry to T7: analyzeSong(audio, opts?: { forcedBpm?: number }) skips estimateTempo and tracks beats at forcedBpm. Carry to T13 (replaces earlier ×2/÷2 note): TempoLane action « Corriger le tempo… » with numeric BPM + ×2 / ÷2 shortcuts → re-runs analysis in worker with forcedBpm, after confirm « La grille et les sections seront recalculées et l'éclairage régénéré. » — cost if wrong: user must redo edits after re-gridding.
Task 6: review dispatched (base 4f66633, head 29f7a9d, reviewer opus)
Task 6: minor (deferred): wav channel stride bits/8 vs blockAlign/ch; data size 0 → empty; FIR weak at 96 kHz; synth hat not rate-invariant (96k → 60 BPM); tests lean on tuned defaults (no pin of 90→180 trade-off; reduced-hat test accepts 60|120; downbeat test relies on accentDownbeat default); FRAME_LEAD calibrated on sharp attacks; negative comb × prior reversal.
Task 6: Ruling: load-bearing minors carried into T7 — (a) phantom beat on silence (trackBeats returns [9.497] on zero onset) must return [] — needed for forcedBpm on silent files; (b) quiet intro (−30 dB) gets no beats → analyzeSong must extend the grid backwards at the local period to t ≤ 0 before downbeat selection so intros have Beat positions; (c) decodeWav replace non-finite float samples with 0.
Task 6: complete (commits 4f66633..29f7a9d, review clean)
Task 7: dispatched (base 29f7a9d, implementer opus)
Ruling (T7): analyzeSong opts.forcedBpm; extend beats back/forward at local period before downbeat; sections in 4-beat bars, ids newId, free false, contiguous from 0; kicks clipped to [0,last]; energyPerBeat length n-1; fallback Partie n/majeur/planant.
Task 7: implementer DONE (0d4c615) with notes: mood energy = mean of self-normalised energy (measures variation, not loudness); extension period median of frame-quantised intervals drifts ~23 ms/32 beats; detectMode 'mineur' on click tracks.
Ruling (T7): suggestMood input must reflect absolute level: meanEnergy = clamp((rmsDbFS + 30) / 22, 0, 1) from global RMS of the input; extension period = 60 / bpm (refined estimate or forcedBpm) instead of frame-quantised median — pre-review fix round — cost if wrong: mood suggestion off for very quiet/loud masters (user picks mood anyway).
Task 7: pre-review fixes done (56edb36): loudnessEnergy dBFS mapping; extension at 60/bpm (intro error ≤1.5 ms). Review dispatched (opus).
Task 7: review → Needs fixes: 1 Important (forcedBpm NaN/0/negative not validated → invalid grid). Fix round 1.
Task 7: minor (deferred): sampleRate 0 throws RangeError; section threshold relative only (no absolute novelty floor → spurious sections on steady songs) — real-music tuning item for final review; chroma dominates novelty distance; vacuous 11-bar test; suggestedMood wiring not asserted; loud-first-segment rule untested; median duplicated.
Task 7: fix round 1/5 (1 addressed, 0 open; commits 56edb36..ffc94f2)
Task 7: minor (deferred): no upper/lower sane bound on forcedBpm (1e9 → huge array). Carry to T13: « Corriger le tempo… » input clamps to [30, 300] BPM.
Task 7: complete (commits 29f7a9d..ffc94f2, review clean)
Task 8: dispatched (base ffc94f2, implementer sonnet)
Ruling (T8): param value types (movement absolute = aim + offset); last clip in lane wins; index/count rules; kicksInClip relative; bpb from grid at clip start or 4; effect shapes implementer's (documented); params merged over defaults; unknown targets ignored.
Task 8: implementer DONE (64ad3fe)
Task 8: review → Approved with 2 Important (test gaps: color/PanTilt/ease keyframe interp, per-param precedence, group fall-through; rhythmic/movement effects only asserted toBeDefined). Fix round 1.
Task 8: minor (deferred): strobe-kicks filters all kicks per call; per-call lookups/allocations O(F×T); RGB lerp duplicated registry/evaluate; num()/rgb() unvalidated params; unknown typeId throws; kicksInClip only for strobe-kicks; pointless base project in test.
Task 8: fix round 1/5 (2 addressed, 0 open; commits 64ad3fe..efebdff)
Task 8: minor (deferred): pulsation test range not exact; NaN sweep doesn't cover count=1.
Task 8: complete (commits ffc94f2..efebdff, review clean)
Task 9: dispatched (base efebdff, implementer sonnet)
Ruling (T9): energy class rank-based floor(3·rank/n) over section mean energies (ties share the lower rank), n=1 or all equal → moyenne, Intro*/Outro* forced basse; group role/params = first member's type (union of params for lanes); free sections substitute non-rhythmic equivalents (movement → position-fixe, chenillard/pulsation → niveau at that class level, strobe/flash → none); clips span the whole section; flash clip spans section too.
Task 9: implementer DONE_WITH_CONCERNS (20038e9): no RED evidence (impl before test); decor freeLevel 0.5/0.8; flash clip 1 beat (deviates from my ruling "spans section") — Ruling: accepted, equivalent output since flash decays within 1 beat; empty groups → no track; fixture in several groups → first group.
Task 9: ⚠️ decor free levels 0.5/0.8 — Ruling: accepted (table gives no level for decor moyenne/haute; values sit between face levels) — cost if wrong: slightly different free-section brightness.
Task 9: minor (deferred): clips share RGB objects with MOODS (mitigated: T10 store must clone on every action); tests don't assert exact [start,end) coverage, haute free path, sectionEnergyClasses ties/n=1/'Intro 2', flash 1-beat & table levels; Record<string> vs Record<Id>.
Task 9: complete (commits efebdff..20038e9, review clean)
Task 10: dispatched (base 20038e9, implementer sonnet)
Ruling (T10): every project action operates on structuredClone(project) (never mutates prior state or constants like MOODS); addFixture name "<label> n", role = type default, mount by y, next free DMX address; applyKit uses current stage and prunes orphan tracks; regenerateProgram no-op when song null; moveSectionBoundary moves start of section and end of previous, clamped to ≥1 beat each, no-op on first section; splitSection at nearest integer beat inside a section, new right part named "<name> (suite)"; addTrackFor returns existing track id if present; addClip creates lane if missing.
Task 10: implementer DONE_WITH_CONCERNS (7c73acb): no RED evidence; no-op actions still return fresh ids; cancel() sentinel pattern.
Task 10: review → Approved, 0 Critical/Important.
Task 10: minor (deferred): addTempoMarker returns id on no-op (→ Id|null); setSong mutate+set non-atomic and audio outside history (undo setSong keeps new audio) — final-review item; splitSection near end silently no-op; test gaps (members/groups/setProgram/updateSong/undo of structural actions); nextFreeAddress no 512 bound.
Task 10: complete (commits 20038e9..7c73acb, review clean)
Task 11: dispatched (base 7c73acb, implementer sonnet)
Ruling (T11): temporary bar in App (moved to top bar in T15); audio name = basename only, .wav only; kit suggestion club→débutant, salle→intermédiaire, plein-air→pro; worker {ok,result|message}; save disabled without song, Save As default = title or « Sans titre »; open via askUnsaved, invalid → « Fichier .show invalide », project untouched; native close dialog via added preload askSaveChanges(); IPC Uint8Array; manual GUI check left to controller (implementer runs npm run build). Audio basename also closes the T5 deferred « audio name unsanitized ».
Task 11: implementer DONE_WITH_CONCERNS (c0bddd0): preload d.ts renamed api.d.ts (TS ignores index.d.ts beside index.ts) — accepted; askSaveChanges + saveShow defaultName added; no jest-dom; open clears pending import. GUI check pending (controller).
Task 11: review → spec ❌ + Needs fixes: 4 Important (cancelled Open clears pending import; close listener duplicated under StrictMode; show:save writes any renderer path; save/open I/O errors unhandled). Fix round 1.
Ruling (T11): import without askUnsaved is intended — setSong keeps stage/fixtures and regenerates program (undo available) — cost if wrong: user loses manual edits on a re-import; revisit in T15 top bar.
Task 11: minor (deferred): closeConfirmed never reset (macOS re-create); second close click stacks dialogs; usedFallback banner persists; drop during KitProposal; title raw in defaultPath; markSaved after async save even if edited meanwhile; empty artist '' vs null; worker not terminated on sync postMessage throw; long test lines. Worker loading in built app + GUI unverified → T16 E2E.
Task 11: fix round 1/5 (4 addressed, 0 open; commits c0bddd0..3a6fef1)
Task 11: minor (deferred): askSaveChanges rejection in openProject unhandled; read error shown as « Fichier .show invalide »; main wiring untested.
Task 11: complete (commits 7c73acb..3a6fef1, review clean)
Task 12: dispatched (base 3a6fef1, implementer opus — design-heavy visual task)
Ruling (T12): direction formula (sin p cos t, sin t, −cos p cos t); strobe visible iff frac(time·Hz)<0.5; kelvinToRgb when colorTemp set; cone opacity × (0.1+0.9·haze), floor spot ignores haze; per-frame getState() no React updates, no hot allocations; setQuality store action if missing (no history, dirty); cameraPresets(stage) fn allowed; selection highlight; StageView mounted in App now; visual check deferred to controller/T16 screenshots.
Task 12: implementer DONE_WITH_CONCERNS (5fe6733): visual unchecked; brightness guesses; 26 real SpotLights (perf on iGPU); angleDeg clamped to beam range — accepted; rotationY radians facing +z — Ruling: accepted, document in types.ts later; venueLayout.ts + eslint override for three/**; temp quality selector; setQuality not undoable.
Task 12: review → Needs fixes: 1 Important (26 real SpotLights, no quality cap; recompile on fixture-count change). Controller visual check (Playwright _electron screenshots, .superpowers/demo/): Pro kit renders well in Face/Côté/Plongée, quality switch OK, no console errors; empty stage (no fixtures lit) is nearly black → added to fix round.
Ruling (T12): fixed light pool LIGHT_POOL = {basse 0, moyenne 6, haute 12 (≤4 shadow casters)}, separate constant (QUALITY_SETTINGS table unchanged), pool mounted once, assigned per frame to strongest visible beams — why: laptop constraint + no recompiles on kit edits — cost if wrong: fewer real lit surfaces in moyenne.
Task 12: minor (deferred): frameloop always (battery) — revisit with T13 playback; damping drift after preset jump; stuck pointer cursor; angleDeg clamp untested; exhaustive-deps disable; evaluate allocations; StrictMode dispose; SELECTION_COLOR coupling; CRLF prettier noise.
Task 12: fix round 1/5 (5 addressed; commits 5fe6733..b481b2a). Controller re-screenshot: Pro kit moyenne/basse good; empty stage still black (mean lum 1.5 %, deck 5/255) → round 2.
Task 12: fix round 2/5 (2654b3b). Controller re-screenshot: empty stage readable (mean 11 %, deck 46/255), Pro kit look preserved (deck 4/255 in dark areas). Visual ⚠️ resolved.
Task 12: re-review rounds 1-2: all addressed, no new Critical/Important.
Task 12: minor (deferred): Libre threshold 0.05 sensitive; pool membership pop when scores cross; HOUSE_LIGHT exact-equality test.
Task 12: complete (commits 3a6fef1..2654b3b, review clean)
Task 12b: dispatched (base 2654b3b, implementer opus)
Ruling (T12b): optional sec in pose options for free-section sway; energy classes memoised per song, section lookup cached/binary; paused = hold pose; seeded PRNG; crowdLayout returns fewer rather than violate 0.45 m; crowd = 4 InstancedMeshes (body/head/2 arms), no raycast, facing −z; Face preset raised if crowd blocks deck; audience floor to audienceDepth; agressif > planant test.
Task 12b: implementer DONE_WITH_CONCERNS (1b36432): Face camera raised to ~6.4-7.5 m (crowd sightline) — Ruling: accepted, screenshot shows stage well framed; musicians bounce in unison (brief's exact values) — accepted; armsUp snaps at section change — minor. venueWidth moved to core/model/defaults.ts. Controller screenshot: crowd renders, no errors, but crowd reads as bright pastel box pillars, not people → fix round.
Task 12b: review → Approved, 0 Critical/Important. Fix round 1 for controller visual finding (crowd look) + cheap minors (keyboard/singer lift attenuation, sway pivot, comment, colour space).
Task 12b: minor (deferred): one DanceContextTracker per StageView; tracker keyed by song identity (comment); Face preset raised with crowd off (accepted).
Task 12b: fix round 1/5 (3893859). Controller re-screenshot: crowd now reads as dark human silhouettes from behind, stage remains focal. Visual finding resolved.
Task 12b: re-review: all addressed, no new Critical/Important.
Task 12b: complete (commits 2654b3b..3893859, review clean)
Task 13: dispatched (base 3893859, implementer opus — large DAW-like UI)
Ruling (T13): Web Audio player reloads on store audio change, seek on ruler click while playing; « Corriger le tempo… » (clamp 30–300, ×2/÷2, confirmation text, worker forcedBpm, updateSong + regenerateProgram) — closes T7 deferred bound; waveform peaks memoised per audio; new clip = 1 bar at snapped beat, effect defaults; keyframe curve menu Linéaire/Palier/Adouci; shortcuts ignored in inputs; one store action per drag (one undo step); playhead updates without full re-render; Timeline mounted under StageView in App.
Task 13: implementer cut off by rate limit after committing 4d9ba68 + report written. Controller verified: npm test 240/240, npm run build OK.
User ideas (2026-12-19) recorded in docs/idees-plus-tard.md (commit after 4d9ba68, docs only — not part of T13 review range): genre question, headbang/slam, breakdown → pits/wall of death, slow song light waves. Out of phase-1 scope.
Task 13: controller visual check (Playwright, Space play 2.6 s): playhead advances (2.2 / 0:02.6), 3D animates in sync, no errors (only THREE.Clock deprecation warning). Findings: BPM label 117 for a 120 BPM track — estimateBpm uses median interval but analysed beat times are frame-quantised (0.511/0.487 alternation) → use least-squares slope / (last−first)/(n−1); collapsed tracks show clips as thin 6 px stripes without labels.
Task 13: review → Needs fixes: 2 Important (decode failure silently kills Play; playhead/loop not reset on audio change / tempo correction). Fix round 1 also carries controller visual findings (BPM label, collapsed clip lanes) + cheap minors (modal-aware shortcuts, Space repeat, loop at song end, scrub vs playback, output latency, Ctrl+wheel page zoom, isEditableTarget test, tempoFix failure test, report test counts).
Task 13: minor (deferred): singleton teardown on HMR; multi-section Delete = several undo steps; rename lost if section scrolls out; correctTempo staleness check; duplicated colour helpers; large files.
Task 13: fix round 1/5 (a440b4d). Controller verified: npm test 30 files/284 pass, build OK; screenshot: 120 BPM label, collapsed tracks show labelled blocks, playback in sync.
Task 13: re-review: all 11 addressed, no new Critical/Important.
Task 13: minor (deferred): audio-less project open with null→null no reset; no test that updateSong doesn't reset playhead; stale buffer on audio→null (harmless); collapsed blocks select-only.
Task 13: complete (commits 3893859..a440b4d, review clean)
Task 14: dispatched (base a440b4d, implementer opus)
Ruling (T14): temporary App layout (StepRail+Library left, 3D/Plan toggle centre, Timeline bottom, Inspector right); one store action per gesture (sliders on release, inputs on blur/Enter); venue change applies presets; member slots; kit replace confirmation; effect drag type application/x-lightjam-effect, lanes accept matching param only; inspector param controls by key ranges, colour input sRGB↔RGB; DMX editable with « Utilisé plus tard… » hint; PlanView colours ≤10 Hz; StepRail Rendu/Live disabled « Bientôt disponible ».
Task 14: implementer DONE_WITH_CONCERNS (b97d8c6): metre denominators 2/4/8 (type) — accepted; hanging types copied from kit placements — accepted; window drop only for file drags — accepted; Inspector delete buttons added — accepted; plan drag moves grabbed item only — minor.
Task 14: controller screenshot: layout OK (StepRail ✓×5, Library Lieu tab, Inspector Morceau, Plan view to scale with PUBLIC, member icons), no errors. Visible: Pro-kit front-edge fixtures overlap in Plan (T3 deferred 'kit x positions coincide') → final-review item.
Task 14: review → Needs fixes: 3 Important (field drafts not resynced on store change/undo; slider mid-drag lost on unmount; test gaps incl. colour round-trip). Fix round 1 also folds cheap minors (unknown effectId guard, PlanView clamp to stage, hexToRgb invalid, Morceau step when song exists → ask before replacing).
Task 14: minor (deferred): venue shrink leaves fixtures outside stage; tabs aria-controls; Inspector size; plan drag single item; PlanView pointerdown preventDefault vs Inspector blur (unverified).
Task 14: fix round 1/5 (16b5d9f): fixtures clamp allows 0.5 m in front of stage edge (front truss) — accepted.
Task 14: re-review: all 7 addressed, no new Critical/Important.
Task 14: minor (deferred): loadFrom doesn't clear UI selection (T15: clear selection on project open); no pending-draft+loadFrom test; text field double-commit guarded by state only (theoretical).
Task 14: complete (commits a440b4d..16b5d9f, review clean)
Task 15: dispatched (base 16b5d9f, implementer opus)
Ruling (T15): single persistent StageView moved between tab slots (one WebGL context, no remount); lastTab stored without history/dirty; clear selection on loadFrom/new; File menu via unsaved prompt; Ctrl+S/Shift+S/O/N; TopBar transport drives the same singleton; bpmAt least-squares ±4 beats (jitter test); ref-based position readout; temp FileBar, 3D/Plan toggle and StageView quality select removed; import dialogs app-level; drawer collapsible/resizable; 1366×768 + 1920×1080.
Task 15: implementer DONE_WITH_CONCERNS (31fa385). Controller screenshots 1366×768 + 1920×1080, 3 tabs, opened via Ctrl+O: layouts match mockups, nothing clipped at 1366, single 3D view follows tabs, no errors. Notes: compact 3D in Programmation frames the stage small (wide aspect); Scène tool palette icons unlabeled.
Task 15: review → Approved with 1 Important (Ctrl+Z/Y only in Timeline, dead without a song). Fix round 1 (+ Ctrl+Z-once test, A→B→A switch test, hidden drawer zero-width check).
Task 15: minor (deferred): Timeline scroll / library tab reset on tab switch; File menu keyboard nav + tabpanel aria-labelledby; Ctrl+S during analysis.
Task 15: fix round 1/5 (eb65164). Ruling: Ctrl+Z allowed while timeline context menu open — accepted (stale menu actions no-op via unknown-id cancel).
Task 15: re-review: all addressed, no new Critical/Important.
Task 15: minor (deferred): A→B→A StrictMode test batched in one act; Ctrl+Z during analysis (busy).
Task 15: complete (commits 16b5d9f..eb65164, review clean)
Task 16: dispatched (base eb65164, implementer sonnet)
Ruling (T16): temp-dir WAV, dialogs re-stubbed per step incl. showMessageBox; 120 s timeout, auto-waits; build:win NSIS to dist/, no signing/publish, installer not run; manual install with a real recording left to the user.
Task 16: implementer DONE_WITH_CONCERNS (333ce64): e2e 1 passed; installer dist/lightjam-1.0.0-setup.exe 142 MB; signAndEditExecutable false → default Electron icon on exe (minor, final review).
Task 16: review → Needs fixes: Important: asar ships .superpowers/, tests/, docs/, test-results/, *.map + renderer deps duplicated in node_modules; exe icon/metadata lost (signAndEditExecutable false). Fix round 1.
Ruling (T16 fix): whitelist files (out/**, resources/**, package.json); move renderer-only deps to devDependencies after checking main/preload don't require them at runtime — cost if wrong: app fails at launch, caught by e2e on the packaged build; icon: try rcedit (drop the flag) and keep the flag only if winCodeSign fails, then set BrowserWindow icon on Windows and document.
Task 16: fix round 1/5 (a6f37c2): asar 129→3.2 MB, installer 121 MB, rcedit works, packaged.spec passes.
Plan closing section 'Couverture de la spec' is a coverage table — no checks to run.
Task 16: re-review: all addressed, no new Critical/Important (asar contents verified by controller).
Task 16: minor (deferred): packaged.spec skips silently when exe missing/stale; winCodeSign needs symlink rights (Developer Mode) on other machines.
Task 16: complete (commits eb65164..a6f37c2, review clean)
Final review: dispatched (832a31c..a6f37c2, opus)
Final review: With fixes — C1 (import replaces song silently, audio outside undo, Ctrl+S overwrites), I1 kit overlap, I2 song-less save, I3 default window size, I4 default app menu, I5 error boundary/close/migrate validation, I6 dialog parent + markSaved check, I7 undo transactions; M1–M7. Triage: T3 overlap, T10 setSong atomicity, T11 markSaved → MUST-FIX; rest LATER. Findings: final-review-findings.md
Ruling: fold M1–M7 into the single fix wave — all cheap and user-visible or security hygiene — cost if wrong: a larger fix diff to re-review.
Ruling: C1 import over an existing song = new project with same rig (filePath null, history cleared) after the unsaved prompt — matches spec "Projet = un morceau" and the existing « Nouveau morceau avec la même scène » — cost if wrong: user wanting to swap only the audio must re-apply edits (rare).
Final review fix wave: dispatched (base a6f37c2, opus)
Final fix wave: DONE_WITH_CONCERNS (dc766d5..85864be): 375 unit, 6 e2e, build:win OK. Concerns: show:open-path adds dropped .show paths to the writable set; edits during analysis dropped on import-over-song; lint pre-existing failures.
Final fix wave: controller screenshots at default window (content 1350×729, clamped to work area): nothing clipped, no console errors. demo.show keeps its saved (old) kit positions — kit fix applies to new kits only.
Final fix wave re-review: all C1/I1–I7/M1–M7 addressed, no new Critical/Important.
Final: minor (deferred): show:open-path whitelists existing dropped .show without main-side validation; normalizeSong rejects non-finite energy/kicks → "corrompu"; unknown effect/type ids still crash UI paths outside evaluate (boundary catches); replaceAsk resolver orphan; real file drop untested e2e; npm run lint pre-existing errors.

## Constats de la relecture finale

# Final review findings — phase 1 (832a31c..a6f37c2)

Verdict: "With fixes". Fix ALL items below in one wave. File:line references are from the reviewer and may have drifted by a few lines.

## Critical

### C1 — Importing a WAV into an open project silently replaces its song
- **Where:**
  - `App.tsx:85-101`: the drop and import path.
  - `TopBar.tsx:93`: the « Importer un morceau… » item.
  - `projectStore.ts:254-257`: `setSong`.
- **What happens:**
  - Only the StepRail asks « Remplacer le morceau actuel ? ». « Importer un morceau… » and drag-and-drop ask nothing.
  - `SongQuestions` has no cancel button.
  - `setSong` puts the song in the undo history, but sets `audio` outside it.
  - `filePath` is kept, so Ctrl+S overwrites the original `.show` with the new song.
  - Ctrl+Z restores the old grid and program but keeps the new audio. That mixed state can be saved.
- **Required:**
  - When a song already exists, every import path (menu, drop, StepRail) goes through `confirmDiscardChanges` and then the « Nouveau morceau avec la même scène » behaviour: `loadFrom(newSongProjectFromRig(current), null, null)` before `setSong`. This clears `filePath` and the history. Keep the StepRail confirmation, or fold it into this one, so the user sees exactly one prompt.
  - Undo can never mismatch song and audio. Either undo entries carry `{project, audio}`, or `setSong` clears the history. Pick one.
  - Add a cancel button « Annuler » to SongQuestions. It aborts the import and leaves the project untouched.
- **Tests:**
  - a store test: undo after `setSong` never leaves the song and audio mismatched;
  - a UI test: menu import with an existing song asks first, cancel keeps everything, and confirm gives a fresh project with the same rig and `filePath` null;
  - a SongQuestions cancel test.

## Important

### I1 — Kits stack fixtures at identical coordinates
- **Where:** `core/fixtures/kits.ts:33-38, 70-75, 87`. Every batch on a shared anchor uses the same `spreadX`.
- **What happens:**
  - Intermédiaire stacks a rear-truss lyre wash on a strobe, and a rear-floor wash on an LED bar.
  - Pro has front-truss PAR / lyre spot pairs, and three fixtures stacked on the rear floor.
- **Required:** give each batch on an anchor its own x pattern (interleave) or a small z offset of about ±0.3 m.
- **Test:** no two fixtures in any kit are closer than 0.3 m, for every venue preset.

### I2 — A project with no song can't be saved
- **Where:** `ui/fileActions.ts:291` returns false when there is no song; `TopBar.tsx:90-91` disables the save items.
- **What happens:** « Enregistrer » in the close prompt silently does nothing, and the window stays open.
- **Required:** allow saving a project without a song. `serializeShow` and `parseShow` already support it; check `parseShow` accepts it with no « audio-manquant » error. Enable the menu items.
- **Test:** save a song-less project, reopen it, get the same rig.

### I3 — The default window (900×670) is too small for the layout
- **Where:** `main/index.ts:76-87`.
- **What happens:** the Quality select is cut off, the Undo/Redo buttons are off-screen, and on Scène the step rail covers the camera buttons.
- **Required:** open at 1366×768 (clamped to the work area), with `minWidth: 1280` and `minHeight: 720`.

### I4 — Electron's default application menu is active
- **What happens:** Alt shows Reload, Force Reload, Toggle DevTools and Learn More. Reload loses unsaved work.
- **Required:** call `Menu.setApplicationMenu(null)`, keeping DevTools (F12) available in dev only through the existing toolkit shortcut.

### I5 — No error boundary; the close handler lives inside React
- **What happens:** a render crash while the project is dirty unmounts the tree and removes the close listener. Main keeps cancelling `close`, and the window can't be closed.
- **Required:**
  - Add a top-level error boundary: a French message, a « Enregistrer une copie de secours… » button (Save As through the existing IPC) and « Recharger ».
  - Make close robust. Register `onCloseRequested` outside the React tree (module level in `main.tsx` or the store), or have main fall back to its own native dialog if the renderer does not answer within about 2 s.
  - In `migrate` (`core/project/fileFormat.ts:58-66`), validate the rest of the shape and fill defaults: `members`, `groups`, `ui`, `song.grid` if a song exists, the section list and the clips. Invalid input gives a `ShowFileError`, never a crash.
  - `core/effects/evaluate.ts:46`: an unknown `effectId` or `typeId` is skipped, not thrown.
- **Tests:** a file missing `members` or `ui` loads with defaults; an unknown effect doesn't throw; the boundary renders its message on a thrown render.

### I6 — File dialogs have no parent; the dirty flag is cleared without checking
- **Where:** `main/index.ts:36, 50, 63`; `ui/fileActions.ts:290-296`.
- **Required:**
  - Pass `BrowserWindow.fromWebContents(e.sender)` as the parent of every dialog, so they are modal.
  - Call `markSaved` only if `projectStore.getState().project === savedProject`.
- **Test:** an edit made between serialise and resolve leaves the project dirty.

### I7 — Compound edits take several undo steps, with broken states in between
- **What happens:**
  - Import takes 2–3 steps: `setSong`, `applyKit`, `regenerateProgram`.
  - « Corriger le tempo » takes 2 steps (`ui/timeline/tempoFix.ts:70-77`).
  - Deleting several sections takes one step per section.
  - `toggleTrackExpanded` is an undo step and marks the project dirty.
- **Required:**
  - Add a single-entry transaction to the store, for example `batch(fn)` or `mutate` that accepts a compound. Use it for the cases above.
  - Make track folding display-only: no history and no dirty flag, like `lastTab` and `keepDisplay`.
- **Tests:** one Ctrl+Z fully undoes a tempo correction; folding a track neither marks the project dirty nor adds a history entry.

## Minor (fix in the same wave; all cheap)
- **M1:** `preload/index.ts:24-26` exposes the unused `window.electron` (raw ipcRenderer and `process.env`). Remove it and its typings. In `main/index.ts:100-103`, the `setWindowOpenHandler` should deny everything and never call `shell.openExternal` for arbitrary URLs. Keep `sandbox: false` only if the preload truly needs it; if `sandbox: true` works with the toolkit preload, use it.
- **M2:** `fileActions.ts:322-324` maps every `ShowFileError` to « Fichier .show invalide ». Show the real message: « version plus récente / mettez à jour », « audio manquant ». Report read errors separately: « Impossible de lire le fichier ».
- **M3:** `App.tsx:98-101`: `handleImportClick` has no catch. A locked or unreadable WAV or an IPC failure must show an error message.
- **M4:** `fileFormat.ts:34`: store the audio entry uncompressed (`level: 0`) so saving doesn't freeze the UI.
- **M5:** document `Member.rotationY` as radians (0 = facing the audience) in `core/model/types.ts`.
- **M6:** `package.json`:
  - description « Simulateur d'éclairage de scène pour groupes de musique »;
  - author `benj-b`;
  - remove the template homepage.
  Also add the third-party licence notices to the package: electron-builder `extraResources`, or a generated `THIRD_PARTY_LICENSES.txt`, at least for the runtime libs bundled in the renderer.
- **M7:** dropping a `.show` on the window opens it (through the same unsaved prompt as Ctrl+O), instead of « Format audio non reconnu ».
