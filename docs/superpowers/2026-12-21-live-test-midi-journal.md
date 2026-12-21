# Journal des décisions — écran de test MIDI

Branche `live-test-midi`, de 2570c0a à 08f8750. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-21-live-design.md` ; plan : `docs/superpowers/plans/2026-12-21-live-test-midi.md`.

## Décisions prises (Ruling)

- Task 1: Ruling: a missing clock message is put back in the measure (a late one is only counted) — otherwise one lost message shows as 116 instead of 120 BPM in « plus bas » — cost if wrong: a few lines in clockMeter
- Task 3: Ruling: listening stops when the tab closes — nothing uses MIDI elsewhere yet, and Windows may lock the port for other programs — cost if wrong: one line
- Final: Ruling: the Task 1 ruling is withdrawn (missing messages are no longer put back): with an uneven clock it showed 125 BPM for 120 — received times are never corrected now — cost if wrong: one lost message lowers the displayed tempo for two beats
- Final: Ruling: the task 3 ruling stands, and is now true: leaving the tab closes the ports for good — cost if wrong: one line
- Final: Ruling: declined by the reviewer: real jitter and tap following (the user's test is for that), menu names (from a summary of the CorOS 4.2.0 manual, not checked word for word), real unplugging (not tried), render cost (in-app test passes; not measured) — cost if wrong: wording, small tuning

## Relecture finale : corrigé

- Final: fixed wrong tempo with an uneven clock — « an unsteady clock never passes for another tempo », « a clock sent on a coarse timer… » RED→GREEN
- Final: fixed separate presses on one controller merged into one line — « presses far apart… » RED→GREEN
- Final: fixed late messages counted as missing, and false slowest tempo after a loss or a short pause — « counts lost signals… », « a short pause is a cut… » RED→GREEN
- Final: fixed (re-graded up from minor, each puts a wrong fact in the report): MIDI refusal missing from the report, ports left open, devices told apart by id alone, unevenness after a tempo change, cuts only seen by the screen refresh, tempo read aloud all the time; « port busy » removed since Chromium never says it — RED→GREEN
- Final: suite 1071/1071, e2e 24/24, build:win OK; the user's real Quad Cortex is listed in the built app, silent for 12 s
