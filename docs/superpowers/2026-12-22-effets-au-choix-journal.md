# Journal des décisions — effets au choix

Branche `effets-au-choix`, de 00d0123 à 8c92bec. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-22-effets-au-choix-design.md` ; plan : `docs/superpowers/plans/2026-12-22-effets-au-choix.md`.

## Décisions prises (Ruling)

- Task 1: Ruling: without « Strobe sur les kicks » the strobe lights are not used at all, even for the end-of-part flashes — who unticks it wants no strobe — cost if wrong: two lines in the generator
- Task 1: Ruling: without « Flash », a rise replaces the end-of-part flashes only before a chorus or a breakdown — elsewhere the music does not go up — cost if wrong: one line
- Task 1: Ruling: a genre look with a refused effect and no moving stand-in is dropped for the usual lights, not made still — cost if wrong: one line
- Task 2: Ruling: the list is in the song panel only (Studio), not in the import dialog — cost if wrong: the component can be shown there too
- Final: Ruling: replacements are matched on the average light, not on the floor level as first written — a pulse gives far less light than a wave of the same floor — cost if wrong: the SHARE table
- Final: Ruling: strobe lights in an « autre » or free part stay as before this work — not touched by the refusals — cost if wrong: a separate fix
- Final: Ruling: special effects added on stage after unticking that family do fire — only those on stage are listed, and a new one starts ticked — cost if wrong: one line

## Corrigé après la relecture finale

- Final: fixed strobe lights lit without a break when « Pulsation » or the « Intensité » family is refused — tests/core/autoprog/allowed.test.ts RED→GREEN, suite 1141/1141
- Final: fixed (minors) other lights changed by an unrelated refusal in white, a refused fan replaced by snapping heads, a calm sparkle replaced by a fast wave, flat LED bars in a chorus, a last chorus darker than the first with one effect left, shortcuts dead after a click on a box, focus lost after « Tout cocher », Space on the title — RED→GREEN, suite 1141/1141
