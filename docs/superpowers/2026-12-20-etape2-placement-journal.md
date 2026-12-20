# Journal des décisions — étape 2, chantier 1 (placement à la souris dans la 3D)

Branche `etape2-placement`, de a8119a6 à 8b0014e. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-20-etape2-placement-3d-design.md` ; plan : `docs/superpowers/plans/2026-12-20-etape2-placement-3d.md`.

## Décisions prises (Ruling)

- Ruling: member « Orientation (°) » inspector field added to spec+plan (Task 3) — the e2e and the user need a readable value; spec otherwise has none — cost if wrong: one extra field to remove
- Ruling: T2 debug hook gains read-only ids(kind) — e2e needs ids; read-only like screenPosition — cost if wrong: one extra getter
- Ruling: T2 grab offset kept (item keeps its offset from the cursor) — standard drag feel, no jump on press — cost if wrong: trivial change
- Ruling: T2 consumeJustDragged guard only exercised when release lands within 2 px of press (R3F click rule) — observation; reviewer to judge coverage
- Ruling: T3 handle — ring centred like the member's selection ring, radius = selection ring outer radius + 0.15 m (clears the drum kit, no double-ring look); knob drawn on top (depthTest off, high renderOrder) and wins the press over the member when both are hit — spec says the knob is grabbable for any member; plan's 0.55 m was a guess — cost if wrong: a larger ring around the drummer
- Ruling: fix wave includes T3-3 (epsilon compare in release and inspector) plus final minors 3 (blur focused field on press so a typed value is saved first), 1 (knob rotation starts after the 4 px threshold, a plain click on it changes nothing — supersedes plan's « no threshold ») and 2 (wheel: one 15° step per notch — accumulate deltaY, 1 step per 100 px in pixel mode, 1 per line in line mode) — cheap, user-visible — cost if wrong: small behaviour changes in the handle and wheel

## Points mineurs reportés

- T1: minor (deferred): snap5cm may return -0 (serialises as 0, harmless)
- T1: minor (deferred): PlanView imports ./placement and @core/stage/placement — confusable names
- T1: minor (deferred): clampToStage tested only at the front bound
- T1: minor (deferred): wrapAngle untested for NaN/Infinity
- T2: minor (deferred): pressMember/pressFixture near-duplicates in StageView
- T2: minor (deferred): consumeJustDragged guard untested (reviewer: reasoning holds)
- T2: minor (deferred): cursor resets to '' instead of grab after release over the item
- T2: minor (deferred): Ctrl+Z pressed mid-drag reaches the store; release then overwrites the undone state
- T2: minor (deferred): any drag snaps/clamps an off-grid item (consistent with « arrondit comme le plan 2D »)
- T3: minor (deferred): `turning` flag can stay set if the layer ignores a press (not reachable with a mouse)
- T3: minor (deferred): e2e quarter-turn bound assumes the default window size
- T3: minor (deferred): "knob wins over member" has no behavioural test
- T3: minor (deferred): a fixture between camera and knob still takes the press
- Final: minor (deferred): a 120-px-per-notch mouse gives 6 steps per 5 notches (100 px rule)

(Le décalage d'angle de 1 ulp, noté en tâche 3, a été corrigé par la vague finale.)

## Avancement

- Task 1: complete (commits 2d90d0b..b8dfe63, review clean)
- Task 2: complete (commits b8dfe63..7c79683, review clean)
- Task 3: complete (commits 7c79683..9d13eb3, review clean)
- Final review (opus): ready with one fix — 0 C / 0 I / 7 new minor; must-fix: T3 1-ulp angle mismatch (no-op undo entries)
- Final fix wave dispatched (one sonnet fixer)
- Final fix wave: DONE (8b0014e) — 617 tests, e2e 9/9, build:win OK → scoped re-review
- Final re-review: 4/4 addressed, no new C/I
- Final: minor (deferred): a 120-px-per-notch mouse gives 6 steps per 5 notches (100 px rule)
