# Journal des décisions — effets de l'éclairage automatique

Branche `eclairage-auto-effets`, de 74a29f5 à ab60fdc. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-21-eclairage-auto-effets-design.md` ; plan : `docs/superpowers/plans/2026-12-21-eclairage-auto-effets.md`.

## Décisions prises (Ruling)

- Ruling: a single chorus is treated as a second one (signature on part of the rig) — otherwise such a song would never show its signature — cost if wrong: one line
- Ruling: the rainbow never appears when the main colour was chosen by hand — the user asked for that colour — cost if wrong: one condition
- Ruling: free sections, pre-chorus and solo keep today's rules — not in the approved table — cost if wrong: a few table lines
- Task 1: Ruling: two versions of each loud signature (speed or colour) — with one, « Variante » no longer changed the last chorus — cost if wrong: a longer table
- Task 1: Ruling: the generator snapshot of pyro.test.ts was captured again — the rules changed on purpose; first choruses are identical in it — cost if wrong: none
- Final: Ruling: « le dernier l'a partout » softened in the spec: some moving heads keep their usual chorus moves — signing every light would leave nothing recognisable of the chorus — cost if wrong: a few table lines
- Final: Ruling: the reviewer's « declined » list stands: 3D look (six genres looked at in the app), half-time (same felt-beat clock as the older effects), black main colour (dark before too) — cost if wrong: small tuning

## Relecture finale : corrigé

- Final: fixed choruses of calm moods getting darker and stiller (sparkle without a floor, verse moves in the last one) — « choruses build up in light too » tests RED→GREEN; new « Niveau de fond » setting on Scintillement and Pair / impair, 0 by default and in saved files
- Final: fixed fixtures outside any group going dark together — « fixtures outside any group… » RED→GREEN
- Final: fixed (re-graded up from minor) white main colour freezing the LED bars — « a white main colour… » RED→GREEN
- Final: fixed (re-graded up from minor) beginner kit: no signature on an only chorus, dimmer last chorus — « an only chorus… », « so are the LED bars… » RED→GREEN
- Final: fixed (re-graded up from minor) a chorus without tempo took the rank of the last one — « an only chorus… » RED→GREEN
- Final: fixed jazz/folk last chorus standing still (wash heads keep their moves), hip-hop, jazz and folk verses cutting their « Huit » in half — table values, no test of their own
- Final: suite 1037/1037, e2e 22/22, build:win OK

## Points mineurs reportés

- Final: minor (deferred): with the beginner kit in metal, rock and hip-hop, the last chorus has no look the second one lacks (only two back lights carry it)
