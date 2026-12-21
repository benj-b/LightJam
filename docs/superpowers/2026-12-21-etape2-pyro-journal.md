# Journal des décisions — étape 2, chantier 4 (effets spéciaux)

Branche `etape2-pyro`, de a0d1fc1 (tête de `etape2-animations`) à 89f2927. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-21-etape2-pyro-design.md` ; plan : `docs/superpowers/plans/2026-12-21-etape2-pyro.md`.

## Décisions prises (Ruling)

- Ruling: Review Focus 2 compares against a normalised snapshot built from the generator as it is before T3 (captured in the test as an inline expectation or by running the regular rules with the pyro pass disabled) — the old generator no longer exists after the change — cost if wrong: a weaker test
- Ruling: Kit placement « nez-de-scene » row is shared with the pro blinders; batchXs interleaves them — cost if wrong: crowded front row in a small club (no flames there)
- Ruling: T1 FixtureState gains `tir` (0/1); rendering uses pyroShotsAt — cost if wrong: one unused state field
- Ruling: T1 confetti in alternance fires one salvo at its first slot (FixtureState.tir still 1 on later slots; rendering follows pyroShotsAt) — cost if wrong: confetti cannons can't fire several times in one alternance clip
- Ruling: T1 keyframes on a « Tir » lane are ignored by pyroShotsAt (shots are clips) — cost if wrong: a keyframe drawn there does nothing
- Ruling: fix round 1 also takes Minor 3 (tests for hauteur clamp and confetti alternance) and Minor 5 (Rôle select: no « Effet spécial » for lights, no light roles for pyro) — same files, user-visible — cost if wrong: none
- Ruling: T2 at most 2 flame lights (shader recompile once when a flame unit is added); only the 3 newest shots per unit drawn — keeps the light pool and frame cost bounded — cost if wrong: a 3rd flame casts no light; a 4th overlapping shot on one unit is not drawn
- Ruling: T2 measured with 9 firing units instead of 12 (1.41 ms/frame leaves ample headroom) — cost if wrong: none expected
- Ruling: fix round 1 also takes Minor 1 (addUpdateRange allocates per frame — breaks the no-allocation constraint), Minor 3 (vacuous spark test), Minor 5 + controller's visual check (CO₂ reads as a bright ball instead of a jet widening into a cloud — spec « jet blanc vertical qui s'élargit en nuage »), and a reproduction attempt of the timeline-click crash — cost if wrong: a larger fix round
- Ruling: T3 pyro pass uses ranked energy classes without the intro/outro→basse override (otherwise « outro haute » sparks and outro confettis could never fire); regular lights unchanged — cost if wrong: a loud intro counts as non-basse for pyro (no rule targets intros)
- Ruling: T3 flames in pop/électro/autre also need a high-energy last refrain; CO₂ « la dernière fois » = last refrain after a build-up, dropped if basse; last refrain basse → no salvo (no fallback to the outro); several outros → salvo on the last — cost if wrong: fewer shots than the user expects in those edge cases
- Ruling: T3 a mixed group whose first member is a pyro unit is a pyro track (its lights get no regular rules, as before) — cost if wrong: such a hand-made group's lights stay dark
- Ruling: T3 a shot crossing a cut inside a refrain run is split in two clips (alternance count restarts in the 2nd) — cost if wrong: a beat of alternance offset after a cut
- Ruling: T3 Review Focus 2 uses a normalised snapshot captured before the change — cost if wrong: none
- Ruling: generated confetti clips carry a marker param `auto: 1`; when a partial generation (generateSection / addSectionWithLights) writes a salvo, it removes the `auto` confetti salvos outside its range, in the same undo step; hand-placed confetti clips (no marker) are never touched — cost if wrong: a user who moved a generated salvo by hand loses it when the last refrain is regenerated elsewhere
- Ruling: fix round 1 also takes Minor 1 (prettier warnings) and Minor 2 (pyroEnergyClasses alias) — trivial — cost if wrong: none
- Ruling: the single fix wave fixes I1 + M1 + M3 + M5 + the CRLF snapshot (.gitattributes) — user-visible or one-liners — cost if wrong: a slightly larger fix diff

## Points mineurs reportés

- T1: minor (deferred): alternance path in pyroShotsAt allocates (feelMarkers filter+sort) and walks every past slot — tighten in T2's frame loop
- T1: minor (deferred): beatAtFelt (exact) next to gridBeatAtFelt (approximate) in generate.ts — two ways to answer the same question
- T1: minor (deferred): pyro units still run per-frame beamProps and sit on the generic yoke until T2
- T1: minor (deferred): on a group mixing flammes and étincelles the Hauteur slider runs 1–4 m; below 2 m the flames fire at 2 m
- T2: minor (deferred): ~1 ms of pyro work per frame even when paused
- T2: minor (deferred): CO₂ tint approximate; reads as a bright ball under a low club rig
- T2: minor (deferred): a buffer going from count>0 to 0 uploads its whole array once (gaps in alternance)
- T2: minor (deferred): SELECTION_COLOR / noRaycast copied from FixtureModel into PyroUnit
- T2: minor (deferred): confetti rx nearest-flat rounding can flip by π inside the 0.25 s settle window (one-frame pop, barely visible)
- T2: minor (deferred): CO₂ no longer additive — beams tint it but don't brighten it
- T2: minor (deferred): renderer crash on a timeline click after two AudioContext device errors, seen once, not reproducible, nothing in this branch touches audio
- T3: minor (deferred): Vitest rewrites the CRLF snapshot to LF on each run (git shows it modified with no content change)
- T3: minor (deferred): the e2e only regenerates a single `moyenne` section, so no e2e checks flames or CO₂ (unit tests do)
- T3: minor (deferred): a partial regeneration whose range gets no salvo leaves an old auto salvo in place; a dragged auto salvo stays removable by a later partial regeneration
- T3: minor (deferred): older prettier warnings in generate.ts (pre-existing lines)
- T4: minor (deferred): a pyro unit in a hand-made group whose first member is a light gets no automatic shots
- T4: minor (deferred): GPU fill cost of large overlapping CO₂/flame/spark sprites at « haute » not measured (check on an integrated GPU)
- Final: minor (deferred): a group track mixing confetti and other pyro units also skips carving the other units' Tir clips on partial regeneration
- Final: minor (deferred): Beam, Crowd, MemberFigure, RotationHandle, Venue keep their own noRaycast copies

## Avancement

- Task 1: complete (commits 4c71c16..58cb938, review clean)
- Task 2: complete (commits 58cb938..174eace, review clean)
- Task 3: complete (commits 174eace..5c7232b, review clean)
- Final review: dispatched (a0d1fc1..5c7232b, opus)
- Final review: ready with fixes — 1 Important (« Accroche » still shown for pyro; « Au pont » draws a truss on the floor), minors M1 (carve splits a hand-placed confetti clip → extra salvo), M2 (pyro in a group led by a light gets no shots), M3 (no « Tir » colour), M4 (GPU fill cost unmeasured), M5 (noRaycast ×3)
- Final fix wave: dispatched (base 5c7232b, sonnet)
- Final fix wave: DONE (89f2927) — 820 tests, e2e 13/13, build:win OK
- Final re-review: 5/5 addressed, no new C/I
