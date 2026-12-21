# Journal des décisions — écran Live

Branche `live-ecran`, de bb2b4df à 580b9a1. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-22-live-ecran-design.md` ; plan : `docs/superpowers/plans/2026-12-22-live-ecran.md`.

## Décisions prises (Ruling)

- Task 1: Ruling: the position integrates the last tempo that held instead of counting clock messages — a bad tap or a lost signal cannot make it run — cost if wrong: a change of tempo takes effect about two beats late (measured: 0.4 beat of drift for a jump from 120 to 100 BPM, about 0.1 for 5 BPM)
- Task 1: Ruling: without a usable tempo the show keeps the ratio to the planned tempo, not the BPM — planned tempo changes still happen — cost if wrong: one line
- Task 2: Ruling: tabs, files and shortcuts are blocked during a song, like an export; closing the window is not — an accidental click must not stop a concert — cost if wrong: one selector
- Final: Ruling: a pedal is known as momentary when a zero follows within 2 s of the press that teaches it; its zeros are then ignored for 10 s after each press — cost if wrong: a toggling pedal pressed twice within 2 s when learned must be learned again
- Final: Ruling: the quality list is disabled in the Live tab — left focused, it would keep Espace — cost if wrong: one selector
- Final: Ruling: a preset whose tempo is within 20 % of the planned one is followed — the user chose to trust the unit — cost if wrong: the constant TOLERANCE

## Corrigé après la relecture finale

- Final: fixed a pedal held longer than 0.6 s counted as two presses — tests/core/live/trigger.test.ts, tests/live/liveRunner.test.ts RED→GREEN, suite 1115/1115
- Final: fixed the kept tempo could be one only passed through, was lost at the start, and drifted on a wobbling grid — tests/core/live/liveShow.test.ts RED→GREEN, suite 1115/1115
- Final: fixed (minors) Entrée dead after a keyboard start, quality list keeping Espace, learning still armed after the start, bars across a change of meter, dead button in a free last part, start during a tempo computation, small status text, tempo changes in a hidden window — RED→GREEN except the text size (looked at)

## Pas vérifié

- Un vrai message de footswitch du Quad Cortex (aucun reçu dans le relevé).
- Un morceau entier joué avec le groupe ; la mise en veille de l'écran sur une longue durée.
