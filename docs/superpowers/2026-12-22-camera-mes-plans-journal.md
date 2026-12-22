# Journal des décisions — caméra « Mes plans »

Branche `camera-mes-plans`, posée sur `copier-coller`. Conception : `docs/superpowers/specs/2026-12-22-camera-mes-plans-design.md` ; plan : `docs/superpowers/plans/2026-12-22-camera-mes-plans.md`.

## Décisions prises (Ruling)

- Task 2: Ruling: the user's shot moves over its section only, held in a gap joined to it, and a loop does not restart it — the loop then shows what the whole song shows — cost if wrong: Shot.move
- Task 2: Ruling: the « Auto » parts keep the very shots « Réalisateur » gives them, even next to a user's shot of the same viewpoint — framing one part must not change another — cost if wrong: directorShots
- Task 2: Ruling: a project with shots opens on « Mes plans » — its export would leave them out otherwise — cost if wrong: followShots in tabSync
- Task 3: Ruling: framing writes at the end of each gesture, without « Valider » — Ctrl+Z is there, and the preview is the result — cost if wrong: a button to add
- Task 3: Ruling: framing the end of an « Auto » part keeps its automatic framing as the start — the alternative is a disabled button to explain — cost if wrong: saveFraming
- Final: Ruling: Ctrl+Z during a gesture, or just after a wheel turn, cancels that gesture; any other key or click keeps it first — the undo would otherwise revert an older edit — cost if wrong: the window listeners of FramingLayer
- Final: Ruling: playing while the end of a part is framed starts from the beginning of the part — the glide would otherwise never be seen — cost if wrong: one effect in RenderTab

## Corrigé après la relecture finale

Chaque point a son test RED→GREEN, suite 1304/1304.

- Final: fixed the first part could not be framed when the first beat is before 0 s (most analysed songs), and its glide had already begun on the first image
- Final: fixed a drag right after the wheel lost the zoom
- Final: fixed Ctrl+Z during a gesture undoing an older edit; « Remettre en auto » right after the wheel undone by the zoom
- Final: fixed the image spinning when leaving or reaching a view from above
- Final: fixed (minors) a framed part shorter than a second never filmed; playing after « Cadrer la fin » not showing the glide

## Pas vérifié

- Final: not checked: the mouse released outside the window, or Alt+Tab during a drag, in the real app
- Final: not checked: the exported video compared with the preview pixel by pixel (both use the same camera function)
- Final: not checked: on a real song
