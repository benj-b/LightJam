# Journal des décisions — étape 2, chantier 3 (animation des instruments, « Joue » par partie)

Branche `etape2-animations`, de 3f86f5e (tête de `etape2-musiciens`) à c5aa6bc. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-20-etape2-animations-design.md` ; plan : `docs/superpowers/plans/2026-12-20-etape2-animations.md`.

## Décisions prises (Ruling)

- Ruling: secondInstrumentPlacement (and anything playing.ts needs from memberProps) moves to core/ (e.g. core/stage/memberSpots.ts), three/figure re-exports or imports it — core must not depend on three — cost if wrong: one moved module
- Ruling: second.sections is added without a schema bump (v3 is not released yet: PR #4 unmerged); missing → [] on load — cost if wrong: none for users, v3 files from the PR branch load fine
- Ruling: T1 DanceContext also gets sectionFeltEnd and prevSectionId — needed for continuity at section boundaries (crash, singer return, second-instrument glide) — cost if wrong: two extra fields
- Ruling: T1 roam clamp uses the member bounds without the 5 cm snap — a snapped glide would jitter — cost if wrong: none
- Ruling: T1 changing the second instrument's type keeps its sections list (the user's per-section choice survives a type change); clearing the second clears it — cost if wrong: one line to reset
- Ruling: T2 drum pieces (snare, crash, ride, toms) nudged so stick tips land on surfaces — visual correctness — cost if wrong: none
- Ruling: T2 drummer stands up at mid-glide to a second instrument (one state flip) — acceptable for a 1-beat move — cost if wrong: a visible pop on that beat
- Ruling: T2 engine gains atSecond, DRUM_GRIPS export, memberBodyName(id) for the T3 hook — additive — cost if wrong: none
- Ruling: T2 review Minor 7 (no committed e2e for drag-while-playing / body-only offset) is folded into the T3 e2e, since T3 brings the hook — cost if wrong: none, coverage lands one task later
- Ruling: T3 setMemberPlaysSecond(…, true) refuses a section id not in the song; « Joue » rows grouped under a « Musiciens » heading — small additive guards — cost if wrong: none
- Ruling: the single fix wave fixes the Important plus all 5 final-review minors (all visible to a user, each small) — cost if wrong: a slightly larger fix diff
- Ruling: a drummer returning from his second instrument leaves over the last beat of the previous part (not the first beat of the next), so he is back for the opening crash — deliberate exception to spec « au début d'une partie » — cost if wrong: half a beat of seated miming without the instrument
- Ruling: an inserted section keeps the « Joue » choices shared by every part it covers — cost if wrong: the user re-sets « Joue » on an inserted part

## Points mineurs reportés

- T1: minor (deferred): second-instrument offset jumps home at a gap / song end (no glide back over the last felt beat)
- T1: minor (deferred): a meter change inside a section re-indexes bars and roam blocks from the section start (fret/keys shift, roam target jumps)
- T1: minor (deferred): clampOffset also clamps the second-instrument glide — near the edge the player stops short of the keyboard
- T1: minor (deferred): INSTRUMENTS list copied by hand from the Instrument union (REST[...] undefined if one is added)
- T2: minor (deferred): during the glide to a second guitar the hands reach the strap pose before the guitar arrives
- T2: minor (deferred): MemberFigure useFrame ~130 lines mixing arms/drummer/mic/guitars — extract helpers
- T2: minor (deferred): KEYBOARD_Z duplicated between MemberFigure and core/anim/playing
- T2: minor (deferred): `atSecond >= 0.5 !== standing` reads ambiguously (parenthesise)
- T2: minor (deferred): STICK_TIPS copied by hand from KIT
- T2: minor (deferred): `sections ?? []` fallback in three places
- T2: minor (deferred): drumSticks halfway strike check covers hi-hat/snare only
- T2: minor (deferred): no RED recorded for drumSticks.test.ts; frame time vsync-bound (no CPU headroom measure)
- T3: minor (deferred): e2e « < 0.4 m » is in projected scale; real body–keyboard distance ≈ 0.45 m
- T3: minor (deferred): « Joue » group has aria-label and visible span with the same name (use aria-labelledby)
- T3: minor (deferred): animations e2e test 2 depends on test 1 (serial)
- Final: minor (deferred): two consecutive high refrains show a one-beat arm dip (fade applied per section)
- Final: minor (deferred): at a gap or song end the drummer's hand and the singer's return to the stand still snap
- Final: minor (deferred): the previous section's last roam target uses the meter at its last beat (differs only with a meter change inside a roaming section)

## Avancement

- Task 1: complete (commits 886b14e..bac759d, review clean)
- Task 2: complete (commits bac759d..52da903, review clean)
- Task 3: complete (commits 52da903..33f4c14, review clean)
- Final review: ready with fixes — 1 Important (splitSection / insertSection don't propagate second.sections to the new « (suite) » id), 5 minors (singer arm snap, singer walks back at every section end, drummer hidden sticks on return, last eighth heads for a crash with no next section, REST[...] undefined fallback)
- Final fix wave: dispatched (base 33f4c14, opus)
- Final fix wave: DONE (c5aa6bc) — 725 tests, e2e 12/12, build:win OK
- Final re-review: 6/6 addressed, no new C/I
