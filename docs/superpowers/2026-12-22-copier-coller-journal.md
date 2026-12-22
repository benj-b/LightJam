# Journal des décisions — copier-coller complet

Branche `copier-coller`, de 9bdbe95 à b1f79a6. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-22-copier-coller-design.md` ; plan : `docs/superpowers/plans/2026-12-22-copier-coller.md`.

## Décisions prises (Ruling)

- Task 2: Ruling: pasted points replace those already there over the pasted span — the lane then shows the copied curve; keeping both would garble it — cost if wrong: one filter
- Task 2: Ruling: duplicated points start on the next beat, or the next bar when the selection lasts a bar — right after would overwrite the last point — cost if wrong: duplicateShift
- Task 3: Ruling: the system clipboard is read when the window gets the focus, not at each paste — the menus must know at once whether « Coller » is possible — cost if wrong: bindSystemClipboard
- Task 3: Ruling: LightJam's own format only, no plain text — pasting into another program does nothing instead of pasting code — cost if wrong: one more type in the item
- Task 3: Ruling: a copied colour stays in its window — not asked — cost if wrong: same path as the blocks
- Final: Ruling: points pasted under a block do not show, without a notice — blocks win over points everywhere in LightJam — cost if wrong: a notice to add
- Final: Ruling: a group pasted on ungrouped lights drives each on its own, so a chase no longer runs from one to the next — all lit is closer to the source than one lit — cost if wrong: findAlike

## Corrigé après la relecture finale

- Final: fixed a light driven alone (solo, silence) pasted on a whole group or nowhere — tests/ui/clipboard.test.ts « a whole song part, solo and silence included » RED→GREEN, suite 1203/1203
- Final: fixed (minors) a group pasted on one ungrouped light only, an empty bar after duplicating a block and its curve, an older copy back after a failed write, a role match without the copied setting, a lint error, a read surviving the unbinding — RED→GREEN, suite 1203/1203

## Pas vérifié

- Final: not checked: a real Alt+Tab between the two windows (the test sends the focus event itself)
