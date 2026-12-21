# Journal des décisions — retours d'utilisation

Branche `retours-utilisation`, de fd6923d à f52ab5a. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-21-retours-utilisation-design.md` ; plan : `docs/superpowers/plans/2026-12-21-retours-utilisation.md`.

## Décisions prises (Ruling)

- Ruling: Flash decays over min(length, 1) beat — spec says « sur la durée de son bloc »; capping at 1 beat keeps every existing clip ≥ 1 beat (all autoprog flashes) identical — cost if wrong: a 4-beat Flash still lasts one beat
- Ruling: the autoprog uses none of the new effects in this chantier (spec leaves it to the plan) — keeps generated programs and the pyro snapshot unchanged — cost if wrong: less variety until a later chantier
- Ruling: the clipboard is in-app (uiStore), not the system clipboard, clips only (no keyframes) — cost if wrong: no paste between two app windows, keyframes not copyable
- Ruling: « Coller ici » on an empty lane spot pastes onto that lane (same param only) — goes beyond the spec's « même ligne » to allow copying between groups — cost if wrong: one extra menu entry
- Ruling: Éventail is a static fan (not animated) — cost if wrong: an opening/closing fan needs a later param
- Ruling: T1 e2e step 3 uses two Ctrl+Z (draw + paste + duplicate are three steps; the plan's « three Ctrl+Z leave one clip » was a plan error) — cost if wrong: none
- Ruling: T1 e2e step 4 focuses the clip inspector's slider (a clip inspector has no name field) — cost if wrong: none
- Ruling: Ctrl+V also pastes when the timeline is not shown (controller's dispatch decision) — the clips land in the program, one undo step — cost if wrong: an invisible edit on another tab
- Ruling: Respiration follows the plan's prose (full at t = 0, 1 − depth halfway): value = 1 − depth·(0.5 − 0.5·cos 2πt/P); the plan's formula had the cosine sign flipped — cost if wrong: none (prose and tests agree)
- Ruling: T3 colour keyframes get a « Couleur » field in the keyframe inspector (there was none) so they get the swatches too — cost if wrong: one extra field
- Ruling: T3 shell.css edited so a long file name cannot push the top bar controls — cost if wrong: none
- Ruling: T3 a 2-colour « Chenillard de couleurs » exposes only color/color2 for copy/paste (matches the Inspector) — cost if wrong: hidden color3 not copyable
- Ruling: the single fix wave takes I1, I2, M1–M5 (all user-visible or one-liners)
- Ruling: Flash cap in grid beats — a clip of ≥ 1 grid beat decays over 1 felt beat as before; a shorter one decays over its own (felt) length — keeps the « clips ≥ 1 beat unchanged » constraint in half-time — cost if wrong: none
- Ruling: clip-menu « Coller » pastes at the clicked clip's END (right after it) instead of its start: on the clicked lane when every copied clip has its param, else on their own lanes — the plan's « at its start » hid the paste under the clip — cost if wrong: none
- Ruling: narrow clips: handles shrink with the clip and disappear below 12 px wide (the clip body then always moves; resize a tiny clip by zooming in) — cost if wrong: a tiny clip needs zoom to resize

## Points mineurs reportés

- T1: minor (deferred): clipboard test « never below 0 » sorts numbers without a comparator
- T1: minor (deferred): no explicit « Nouveau projet then paste » test (the all-tracks-gone test covers the path)
- T1: minor (deferred): clip menu « Coller » stays enabled when none of the clipboard's tracks exist (click does nothing)
- T1: minor (deferred): clip menu « Supprimer » deletes only the clicked clip while « Copier »/« Dupliquer » act on the kept multi-selection
- T2: minor (deferred): no test of color3 hidden when nombre = '2'
- T2: minor (deferred): the finiteness test uses default params only
- T3: minor (deferred): isRGB guard exists in three versions (ClipView, KeyframeLane, colorKeys)
- T3: minor (deferred): no unit test of the ColorField swatch row nor of the keyframe colour menu / field

## Avancement

- Task 1: complete (commits fd6923d..745837d, review clean)
- Task 2: complete (commits 745837d..7d72784, review clean)
- Task 3: complete (commits 7d72784..99534e6, review clean)
- Final review: dispatched (fd6923d..99534e6, opus)
- Final review: ready with fixes — I1 copies keep the `auto` confetti marker (regeneration deletes them), I2 « Supprimer » acts on the clicked clip only in a kept multi-selection; M1 clips < ~12 px are all handle (cannot move / Alt-copy), M2 Flash cap measured in felt beats changes 1-beat flashes in half-time, M3 stale Flash comment, M4 clip-menu « Coller » lands on top of the clicked clip, M5 no keyframe colour tests
- Final fix wave: dispatched (base 99534e6, opus)
- Final fix wave: DONE (f52ab5a) — 883 tests, e2e 18/18, build:win OK
- Final re-review: 7/7 addressed, no new C/I
