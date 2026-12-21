# Journal des décisions — étape 2, chantier 2 (apparence des musiciens, « Chante aussi », second instrument)

Branche `etape2-musiciens`, de fd70c38 (tête de `etape2-placement`) à ce00344. Copie du registre de travail (en anglais). Conception : `docs/superpowers/specs/2026-12-20-etape2-musiciens-design.md` ; plan : `docs/superpowers/plans/2026-12-20-etape2-musiciens.md`.

## Décisions prises (Ruling)

- Ruling: chantier 2 branches from etape2-placement (PR #3 open) because both change MemberFigure/Inspector — cost if wrong: rebase onto main after PR #3 merges
- Ruling: T1 lookFromId uses constant defaults (homme, court, brun, aucune, strat/precision sunburst) besides top/bottom/skin — reviewer accepted; keeps migrated bands looking like today plus short hair — cost if wrong: migrated bands all look alike until edited (« Tirer au hasard »)
- Ruling: T2 placement helpers gained optional params (second at 1.3 m for a drummer to clear cymbals; boom mic on the side away from the second instrument) — backwards compatible with the brief's signatures — cost if wrong: none user-visible
- Ruling: Review Focus 4 (second instrument / mic select and drag the member) moves to the Task 3 e2e — no R3F test renderer in the project; the e2e must press and drag through the second instrument in Scène — cost if wrong: none, coverage just lands one task later
- Ruling: I1 — random draws give « Femme » no beard (beard 'aucune'); the user can still pick one by hand — matches the spec's intent of plausible random bands — cost if wrong: no bearded women from the dice, only by hand
- Ruling: fix wave also folds in cheap user-visible minors: ♪ mark hidden when instrument is Chant; clicking the selected swatch / selecting the current value writes nothing; douche aims at a seated singer's head height (drummer who sings); Prettier warnings; the no-op test assertion — cost if wrong: none

## Points mineurs reportés

- T1: minor (deferred): top/bottom palette match is case-sensitive (hand-edited uppercase hex falls back)
- T1: minor (deferred): core/model imports hashString from core/anim (cycle risk)
- T1: minor (deferred): addMember does not enforce second !== instrument (only update and load do)
- T2: minor (deferred): memberProps `main?` optional — a caller omitting it for a drummer would put the second instrument in the cymbals
- T2: minor (deferred): `Side` re-declares 'gauche'|'droite' instead of deriving from types.ts
- T2: minor (deferred): torso depth 0.68 duplicated in FigureLook.tsx and MemberFigure.tsx
- T2: minor (deferred): long beard may touch the stand mic grille by ~2 mm at full nod (estimate)
- T3: minor (deferred): debug hook guitar-on-stand height 0.6 is a guess, duplicates memberProps geometry; no guitar-second e2e case
- T3: minor (deferred): Prettier line-wrap warnings in MemberLookFields.tsx, labels.ts, musiciens.spec.ts
- T3: minor (deferred): no-op assertion in memberLook UI test (HAIR_COLORS.blond truthy)
- Final: minor (deferred): a second instrument can stand past the stage edge (club, side Gauche, ~0.2 m) — user moves the member
- Final: minor (deferred): about twice the draw calls per figure (not measured)
- Final: minor (deferred): drummer 1.3 m reach and boom-side rule not written in the spec
- Final: minor (deferred): two inspector labels start with « Côté »

## Avancement

- Task 1: complete (commits 91fb030..679285c, review clean)
- Task 2: complete (commits 679285c..abcc1fe, review clean)
- Task 3: complete (commits abcc1fe..707d509, review clean)
- Final review (opus): With fixes — 0 C / 1 I / 7 minor. I1: randomLook draws beard independently of body → 75 % of random « Femme » get a beard/moustache
- Final: minor (deferred): a second instrument can stand past the stage edge (club, side Gauche, ~0.2 m) — user moves the member
- Final: minor (deferred): about twice the draw calls per figure (not measured)
- Final: minor (deferred): drummer 1.3 m reach and boom-side rule not written in the spec
- Final: minor (deferred): two inspector labels start with « Côté »
- Final fix wave dispatched (one sonnet fixer)
- Final fix wave: DONE (ce00344) — 657 tests, e2e 10/10, build:win OK → scoped re-review
- Final re-review: 6/6 addressed, no new C/I
