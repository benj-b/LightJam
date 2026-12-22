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

# Copie d'une partie entière (ajout du même jour, après 4dbdf26)

## Décisions prises (Ruling)

- Part: Ruling: pasting a section's lighting replaces what is there instead of adding to it — two lightings on top of each other are neither — cost if wrong: one call to carve
- Part: Ruling: a shorter part is repeated to fill the destination — half a chorus with the old lighting would look broken — cost if wrong: the shifts list
- Part: Ruling: the blackout beat before the next section is neither copied nor erased — same rule as « Régénérer cette partie » — cost if wrong: intensityEnd
- Part: Ruling: in another project, lights without a copied counterpart keep their own lighting — they would go dark otherwise — cost if wrong: the lit set
- Final: Ruling: a new kind of curve point, « Fin de la courbe », saved in the project — a curve held its last value to the end of the song, so no pasted curve could stop with its part — cost if wrong: one curve kind; an older LightJam reads it as a straight line
- Final: Ruling: a soft curve cut in the middle becomes up to 8 straight pieces — half a soft segment has no exact equivalent — cost if wrong: EASE_PIECES
- Final: Ruling: a group is cleared only when all its lights receive the copy — clearing it otherwise would put out lights that have no counterpart — cost if wrong: a light shared with such a group may keep that group's lighting

## Corrigé après la relecture

Tests RED→GREEN dans `tests/core/project/partLighting.test.ts`, `tests/core/effects/curve.test.ts` et `tests/ui/clipboard.test.ts`, suite 1258/1258.

- Final: fixed a pasted curve changing the light between sections, or staying on after its part
- Final: fixed an earlier curve showing through a dark pasted part
- Final: fixed a group mixing confetti and lights: copying shortened its blocks in the open project, pasting erased other sections
- Final: fixed soft curves losing their shape when cut
- Final: fixed groups made only of pasted lights keeping their old lighting on top
- Final: fixed (minors) Ctrl+V erasing the blackout of the next section, a paste going past the end of the song, items outside the copied part accepted from the clipboard

## Laissé de côté

- Final: minor (deferred): a block whose look depends on its length (« Montée »…) starts again where it is cut, as with « Régénérer cette partie »
- Final: minor (deferred): a one-beat section before a blackout copies no intensity
- Final: minor (deferred): copying a part of a song without any track, then pasting it, says that no light is alike
- Final: minor (deferred): a short part with a confetti shot, repeated, fires it at each repetition
