# Journal des décisions — étape 1 (analyse et programmation)

Branche `etape1-analyse`, de 680e3cb à 738b44f. Copie du registre de travail (en anglais), pour que les décisions prises pendant le développement restent consultables. Conception : `docs/superpowers/specs/2026-12-19-etape1-analyse-programmation-design.md` ; plan : `docs/superpowers/plans/2026-12-19-etape1-analyse-programmation.md`.

## Décisions prises (Ruling)

- Ruling: T1 decodedMono signature becomes decodedMono(audio, decode = decodeAudioFile) so tests can inject — plan tests require injection — cost if wrong: none.
- Ruling: T6 builds halfTimeBars from T5's 'feel' segments (bar covered ≥ half by a ratio-0.5 segment) — plan names the input but not its source — cost if wrong: breakdown typing weaker, caught by synthetic test.
- Ruling: T8 douche = first mobile-spot, else mobile-wash, aimed with aimAt at the first member whose instrument is chant; every other fixture at 0; no moving head → full blackout — plan leaves the fixture unspecified — cost if wrong: different silence look.
- Ruling: pushes go to origin etape1-analyse only; no merge to main or phase1-simulateur without the user — cost if wrong: a visible branch on the user's private repo.
- Ruling: ⚠️ ±25 ms MP3/M4A alignment resolved as structural — player and analysis both decode via Chromium decodeAudioData, which trims encoder delay identically; the context rate difference is time-neutral — if wrong, clicks drift by encoder delay (~26 ms) on MP3 only; recheck by ear in the T9 smoke test
- Ruling: T3 feltBeat(b)=b before the first feel marker (ratio 1 there, also for negative beats); energyPerBeat resampled by linear interpolation in seconds; positions outside the new grid use beatToSeconds/secondsToBeat extrapolation as-is — plan silent — cost if wrong: small edge-of-song drift, visible in tests
- Ruling: ⚠️ legacy marker without kind — resolved, fileFormat.ts:95 (migration) and :149 (normalize) always set kind — not a gap
- Ruling: T4 "tempo mesuré de la section" = 60 / mean beat interval of grid.beatTimes inside the section (grid only, felt ratio excluded) — plan silent — cost if wrong: ×½/×2 detection off by the feel ratio
- Ruling: T4 after a retrack, bpmAt must read the new tempo inside the section and the previous tempo right after it; if bpmAt segments need it, also place a 'tempo' marker at the section end with the following span's measured ratio (dropped when ≈ the preceding segment) — plan silent on the end boundary — cost if wrong: wrong BPM shown after the section
- Ruling: T4 free sections (free: true) hide the Tempo row — spec §9 free sections have no tempo — cost if wrong: one more row to add later
- Ruling: commit trailers of T3 (5fc795e) and T4 (4cff45a) said Sonnet; reworded locally (unpushed) to Opus 5.5 per session attribution — trees identical. New hashes: T3 = 31eb265, T4 = cfd678a. Task 3 range is now 9e98696..31eb265.
- Ruling: T5 markers follow Task 4 semantics — a 'feel' 0.5 segment emits a feel marker at its start and a feel ratio-1 marker at its end; a 'tempo' segment emits a tempo marker (local bpm / baseBpm) at start and one back to the surrounding ratio at its end; baseBpm = the existing global estimate — plan gives segment starts only — cost if wrong: felt ratio leaks past the breakdown
- Ruling: T5 implementer on opus — heuristic signal design with calibration on real songs is judgment work
- Ruling: T5 concern 1 (bars one beat off after a re-tracked segment whose beat count isn't a multiple of the meter) is correctness and load-bearing for T6/T8 bar phrasing — fix before review: after the final grid is built, re-estimate the downbeat phase on the span following each 'tempo' segment (existing findDownbeatPhase) and, when it differs, insert a short bar via MeterChange at the segment end (r beats, then the original meter back) — stays in the model, no new type — cost if wrong: a spurious odd bar in the grid, visible on the timeline and correctable by the user with setMeter
- Ruling: T5 concern 2 (periodicity at 1/2/4 beats instead of literal peak counting) accepted — the brief's goal is "≈ ½ density", the method is a means; calibration and synthetic tests decide — reviewer may still judge
- Ruling: T5 concern 3 (correctTempo sets baseBpm) accepted — spec §9 says « Corriger le tempo » re-analyses the base tempo
- Ruling: T6 bar features are computed per grid bar (the grid's meters, incl. T5 short bars), not per felt bar; halfTimeBars[i] = grid bar i covered ≥ half by a feel-0.5 span; section startBar indexes grid bars — keeps one bar index everywhere (T5 made bars meter-aware) — cost if wrong: breakdown repetitions compared at double length, mitigated by halfTime flag in naming
- Ruling: T6 implementer on opus (MIR heuristic design + calibration loop)
- Ruling: T6 "13" in the Choke target counted the 13 sections (12 internal boundaries); 11/12 meets ≥10 under either reading — no change
- Ruling: T6 implementer choices accepted for review (kernel widths 4/8, edge sections ≥ 2 bars, per-segment pré-refrain, whole bars prepended at grid start, no-structure → one « Autre ») — reviewer judges on merits
- Ruling: ⚠️ calibration scores verified by controller run of npm run calibrate: Choke 11/12, 2 false, kinds 10/11; Hellfire 15/18, 6 false, kinds 7/14 — matches report
- Ruling: T6 minor 3 (pré-refrain typed per segment) and minor 4 (intro/outro = calm or played once) accepted as controller calls — both raised Choke scores and stay musically sensible; mention to the user at the end, user can retype any section — cost if wrong: a few mistyped edge sections, fixable in the UI
- Ruling: ⚠️ 8-bit rounding verified (ui/panels/format.ts:19 Math.round(clamp01(v)*255)); App answers→Song mapping covered by the T9 e2e import scenario
- Ruling: stale « importe un fichier WAV » texts (Inspector.tsx:549, Timeline.tsx:67) contradict T1 → carried into the T9 dispatch as « importe un fichier audio » — cost if wrong: none
- Ruling: T10 requires the T8 generator to draw per-section RNG from (programSeed, section id); T10 owns that refactor — T8's own determinism tests must still pass
- Ruling: Step-4 visual check by controller done on the textual Choke summary (task-8-report §Choke): couplet / pré-refrain / refrain / pont differ clearly in intensity, motion, strobes and colour; phrases alternate motifs; purple base + white accents in metal — accepted; screenshots come in T11
- Ruling: T10 a breakdown owns its pre-blackout beat (when the genre style asks for it): generateSection's write range for a breakdown starts one grid beat earlier — the effect belongs to the breakdown and must match full generation — cost if wrong: one beat of the previous section overwritten
- Ruling: T10 inserting a section does not regenerate neighbours (the previous section's end accent may no longer match the new next kind) — spec §11.3 « hors de sa plage reste intact » — cost if wrong: a stale accent the user can fix with « Régénérer cette section »
- Ruling: T10 length is in grid bars; placement clamps the end to the song end and refuses (status text) if under 1 bar remains; a BPM that differs from the measured tempo re-tracks first (async), then insert + retrack + lights apply in one batch
- Ruling: T10 pre-blackout ownership extended to every section preceded by a blackout beat (breakdown when styled, silence, outro) — accepted, consistent with the generator
- Ruling: T10 the one-beat early write range applies to intensity lanes only (colour/movement keep the section range) — avoids 1-beat fragments on colour/move lanes; full-generation equality still holds — to fix after review
- Ruling: T10 after inserting a section, renumber same-kind sections whose names still match the automatic « <Label> n » pattern; custom names untouched — avoids duplicate « Refrain 2 » — to fix after review
- Ruling: controller visual check of e1-*.png — couplet / refrain / breakdown look distinct (breakdown: white beams on purple, TopBar 55 BPM felt). DEFECT: « + Section » and « + Changement de tempo » render as blank white boxes (unstyled native buttons, text invisible) — the exact « bouton blanc » the user complained about → fix before review (style like timeline toolbar buttons), re-run screenshots
- Ruling: T11 I1 fix = move « + Section » and « + Changement de tempo » into the lane header column (next to « Sections » / « nnn BPM » labels), not floating over content — the header column has room and never covers blocks — cost if wrong: narrower labels
- Ruling: I1 — a re-track keeps the old beats at the range start and end as anchors; new beats are kept strictly between them with ≥ ½ new period clearance from each anchor; then if the beat count in the range is not a multiple of the meter, realign with one short bar ending on the range end (reuse Task 5's helper) — cost if wrong: a short odd bar visible on the timeline
- Ruling: I2 — « + Changement de tempo » (and the context-menu « Marqueur de tempo… » for new markers) opens the Task 9 marker dialog in "new" mode: one BPM field prefilled with the felt tempo at the playhead, plus ×½ / ×1 / ×2 shortcuts; applying runs setRangeTempo(playhead, next 'tempo' marker or song end) — ×½/×2 → felt, ×1 of measured → feel reset, other → re-track; the old free-ratio dialog is no longer reachable for new markers — plan said « dialogue existant », superseded by Task 9 semantics — cost if wrong: the old ratio dialog behaviour is gone
- Ruling: stale selection — after a marker BPM edit, the selection moves to the replacing marker
- Ruling: residual Important is real and load-bearing (bar lines inside the section wrong after a second re-track) — smallest change: in applyRangeRetrack drop MeterChanges strictly inside (rangeStart, newEnd] before withBarLineAt; no second fix wave per process → surfaced to the user at finishing with a recommendation to apply it before merge — cost if not applied: odd short bars inside a section after repeated tempo edits, fixable by hand with the meter control

## Points mineurs reportés

- Task 4: minor (deferred): ×2/÷2 clamp before felt test (200 BPM ×2 → retrack at 300 instead of feel)
- Task 4: minor (deferred): only field/buttons disabled during retrack; project editable meanwhile
- Task 4: minor (deferred): "+ Changement de tempo" button may overlap markers at right edge; lane pointer handlers unchecked
- Task 4: minor (deferred): end-marker tempo measured over next 8 beats, undocumented
- Task 4: minor (deferred): projectStore.ts ~680 lines (trailer remark is wrong: session attribution is Opus 5.5)
- Task 4: minor (deferred): user section retrack (T4) has the same bar-phase issue when the new beat count isn't a multiple of the meter — user can fix with the meter control; final review to triage
- Task 5: minor (deferred): realignedMeters silently skips realignment in two rare cases
- Task 5: minor (deferred): retimeProject may collapse a 1-beat short bar and its restoring meter onto the same atBeat (duplicate entry)
- Task 5: minor (deferred): feel markers kept when a tempo segment is dropped
- Task 5: minor (deferred): thin coverage (one half-time pattern, click-only tempo change, 3/4 only on detectTempoSegments)
- Task 5: minor (deferred): tempoChanges.ts large, long main function
- Task 6: minor (deferred): boundary spacing / 2-bar edge rule without direct test
- Task 6: minor (deferred): startAtZero 50 ms tolerance may leave bar 0 nearly empty (junk features)
- Task 6: minor (deferred): calibrate matching is many-to-one, may inflate "found"
- Task 6: minor (deferred): no analyzeSong-level nearly-silent test
- Task 7: minor (deferred): tabs.test.tsx section fixtures lack kind
- Task 7: minor (deferred): App.tsx answers→Song colour mapping has no unit test (T9 e2e covers)
- Task 8: minor (deferred): manual edit on a group track invisible on fixtures overridden by per-fixture douche/solo tracks
- Task 8: minor (deferred): aimAt pan/tilt not clamped to fixture range
- Task 8: minor (deferred): jazz style has no slow fades
- Task 8: minor (deferred): aim.ts duplicates floor pivot heights from FixtureModel.tsx (share via library.ts)
- Task 8: minor (deferred): formatting
- Task 9: minor (deferred): stale marker selection id after BPM edit → Suppr shows « Marqueur introuvable » error (user-visible; final review should triage)
- Task 9: minor (deferred): drag has no upper clamp / same-beat guard (two tempo markers at one beat)
- Task 9: minor (deferred): edit dialog falls back to add-marker dialog if its marker disappears
- Task 9: minor (deferred): Suppr delete path may not paint « Recalage… » before decode
- Task 9: minor (deferred): test gaps (Suppr in input, delete below beat 1, ×2 via marker dialog, span < 1 beat)
- Task 9: minor (deferred): store tests after code; Task 4 message wording « plage »
- Task 10: minor (deferred): generateSection matches tracks by target (two tracks on one target → first only)
- Task 10: minor (deferred): window-level Escape listener without stopPropagation
- Task 10: minor (deferred): tempo marker exactly at range end may collide with the restore feel marker
- Task 10: minor (deferred): neighbour-boundary snap may move an already-fractional boundary within 0.5 beat; moveSectionBoundary clamps by 1 beat not 1 bar
- Task 11: minor (deferred): Timeline.test class-name check cannot catch CSS regressions (smoke only)
- Task 11: minor (deferred): compact timeline head (124 px) may clip « Sections » + « + Section » (overflow hidden)
- Task 11: minor (deferred): .tl-section-status right: 90px offset stale after moving the button
- Final: minor (deferred): ×0,5/×2 from the new marker dialog places a ×1 reset on the next tempo marker, may cut a later felt zone (undoable)

## Avancement des tâches

- Task 1: complete (commits 8c257ab..0179fa2, review clean)
- Task 2: complete (commits 0179fa2..9e98696, review clean)
- Task 3: complete (commits 9e98696..5fc795e, review clean)
- Task 4: complete (commits 31eb265..abaaeaf, review clean after 1 fix round)
- Task 5: complete (commits abaaeaf..5e616a0, review clean)
- Task 6: complete (commits 5e616a0..136d41d, review clean)
- Task 7: complete (commits 136d41d..3e27279, review clean)
- Task 8: complete (commits 53cb70b..267f618, review clean)
- Task 9: complete (commits 267f618..0e96978, review clean)
- Task 10: complete (commits 0e96978..6038dea, review clean after follow-up)
- Task 11: complete (commits 6038dea..d45b563, review clean after 1 fix round)
- Final review (opus): With fixes — 0 C / 2 I / 7 minor. I1 user re-track breaks beats at range edges (1.10 s / 0.006 s beats, fractional marker); I2 « + Changement de tempo » opens old ratio dialog (default ×2, no ×1, free ratio makes tempo marker without re-track). Must-fix minors: T9 stale marker selection; T4 bar phase after section re-track; T3 first tracked beat before startSec; T3 trackBeatsInRange edge test.
- Final fix wave dispatched (one opus fixer, all findings)
- Final fix wave: DONE_WITH_CONCERNS (738b44f) — 559 tests, e2e 8/8, calibrate unchanged; concerns: trackBeatChain split for analysis, withBarLineAt shared helper, no-op within 2 % → scoped re-review
- Final re-review: 6/6 addressed; NEW Important: earlier short-bar meters left inside a range on the next re-track (120→100 then « Même tempo » ends B in two 2-beat bars; 120→100→90 gives 1+2 instead of one 3-beat bar)
- Final: minor (deferred): ×0,5/×2 from the new marker dialog places a ×1 reset on the next tempo marker, may cut a later felt zone (undoable)
