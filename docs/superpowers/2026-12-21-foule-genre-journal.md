# Journal des décisions — foule et musiciens selon le genre

Branche `foule-headbang`, de 1ec82eb à c20bb8a. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-21-foule-genre-design.md` ; plan : `docs/superpowers/plans/2026-12-21-foule-genre.md`.

## Décisions prises (Ruling)

- Ruling: executed inline with one fresh final reviewer instead of one agent per task — cheaper, the usage credits ran out twice today — cost if wrong: mistakes found later, at the final review
- Ruling: Section.crowd is optional, schema stays 3 — cost if wrong: an older LightJam opening the file ignores the setting
- Ruling: the « Foule » setting changes only the crowd; the band follows the genre — cost if wrong: one more setting
- Task 2: Ruling: bandLean(ctx, instrument, atMic, nod) returns pitch/bend/lift instead of the plan's bandHeadbang drop/amount — the whole rule is then testable without 3D — cost if wrong: none
- Task 2: Ruling: head pitch 0.9 rad (plan 0.75) — the light rock headbang was hardly bigger than the usual nod — cost if wrong: one constant
- Task 3: Ruling: the pit takes the people nearest to its centre up to a wanted number (club 11, salle 24, plein air 44, at most 40 % of the crowd), not only those already standing in the circle — a random layout leaves a 40-person club without a pit — cost if wrong: a few people walk up to 1-2 m to join
- Task 3: Ruling: light halo 0.55 m — 0.3 m was one or two pixels from the front camera — cost if wrong: one constant
- Final: Ruling: people within 1.8 m close in under a carried person — a 24-person club has no path with people all along — cost if wrong: one constant
- Final: Ruling: the reviewer's « declined » list stands (people touching in a mosh pit, running speed of a wall at fast tempos, « chante aussi » never headbangs, the editor showing fewer people than the export) — expected in a real pit, set by the spec, or existing behaviour — cost if wrong: small tuning

## Relecture finale : corrigé

- Final: fixed crowd (and band) teleporting after a section shorter than the fade — « stays continuous… », sceneMix test RED→GREEN
- Final: fixed runners snapping by half a turn at circle pit start/end — « stays continuous… » RED→GREEN
- Final: fixed carried people over empty floor (and during the wall split) — « are held by people underneath… » RED→GREEN
- Final: fixed (re-graded up from minor) carried people changing clothes in mid-air: each keeps its own instance — no test of its own (drawing code), looked at in the app
- Final: fixed (re-graded up from minor) a chosen wall of death silently played as a mosh pit: a hint says why — « Foule » hint test RED→GREEN
- Final: suite 1018/1018, e2e 22/22, build:win OK

## Points mineurs reportés

- Final: minor (deferred): headbang speed uses the section's average felt tempo; a half-time marker in the middle of a section can double or halve it there
- Final: minor (deferred): above 150 BPM, after a shortened bar of 1 or 3 beats, the head stroke can fall off the downbeat
- Final: minor (deferred): a musician changing instrument between two loud sections changes lean in one frame
- Final: minor (deferred): in « Basse » quality, or on a very wide stage, people come from far away to join a pit (3.7 m, 12 m on a 40 m stage)
- Final: minor (deferred): in a club in « Basse » quality (10 people) pit choices give a headbang, with no hint
