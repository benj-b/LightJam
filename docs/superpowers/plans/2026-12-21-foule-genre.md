# Foule et musiciens selon le genre — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The crowd and the band react to the genre and the section: headbang, pits, wall of death, crowd surfing, phone lights, with a « Foule » override per section.

**Architecture:** `core/anim/crowdScenes.ts` turns a song into one scene per section (pure). `DanceContextTracker` exposes the current / previous / next scene. `core/anim/headbang.ts` and `core/anim/crowdMoves.ts` turn a scene and a felt beat into poses and floor offsets (pure, no allocation). `Crowd.tsx` and `MemberFigure.tsx` only draw them.

**Tech Stack:** existing (React, three, zustand, vitest, Playwright). No new dependency.

**Spec:** docs/superpowers/specs/2026-12-21-foule-genre-design.md

## Global Constraints
- UI copy in French, exactly as in the spec; straight apostrophes.
- `core/` never imports `three/`.
- Movement is a pure function of (song, beat, layout); nothing is allocated per frame.
- A section whose scene and previous scene are both `danse` gives exactly the poses of `crowdPose` today, at the layout's positions.
- `Section.crowd` is optional and absent means automatic; the schema version stays 3; an unknown value is dropped on load.
- Commit trailer: `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus
1. Very small crowd (club, « basse »): no half-empty pit, no crash with 0 people → headbang.
2. Breakdown as the very first section, or right after a section shorter than 4 beats → mosh pit, no jump in position.
3. Fast metal (180 BPM) and half-time breakdown → plausible headbang speed, no change of speed mid-section.
4. Seeking, pausing and exporting give the same picture for the same beat.
5. A guitarist on a stand microphone or a keyboardist headbanging → head not through the mic, hands still on the instrument.

---

### Task 1: Scenes per section and « Foule » setting
**Files:** create `core/anim/crowdScenes.ts`; modify `core/model/types.ts`, `core/anim/dance.ts` (tracker), `core/project/fileFormat.ts`, `store/projectStore.ts`, `ui/panels/Inspector.tsx`; tests `tests/core/anim/crowdScenes.test.ts`, `tests/core/anim/dance.test.ts`, `tests/core/project/fileFormat.test.ts`, `tests/store/projectStore.test.ts`, `tests/ui/panels.test.tsx`.

**Interfaces — Produces:**
- `type CrowdMode = 'danse' | 'headbang' | 'mosh-pit' | 'circle-pit' | 'wall-of-death' | 'lumieres' | 'calme'`; `Section.crowd?: CrowdMode`.
- `CROWD_MODES: { id: CrowdMode; label: string }[]`, `isCrowdMode(v): v is CrowdMode`.
- `interface SectionScene { crowd: CrowdMode; auto: CrowdMode; slams: boolean; band: number; nodBeats: 1 | 2; wallLead: number }` and `sectionScenes(song): Record<Id, SectionScene>`; `DEFAULT_SCENE`. `band`: 0, 0.45, 0.75 or 1.
- `DanceContext.scene`, `.prevScene`, `.nextScene: SectionScene | null` (`scene` is `DEFAULT_SCENE` outside sections, neighbours null as for the ids).
- Store `setSectionCrowd(id, mode: CrowdMode | null)`; one undo step; `splitSection` copies `crowd`.

- [ ] Failing tests: every row of the spec table; manual choice wins and keeps `auto`; second and third metal breakdowns; `wallLead` 8, 6 after a 6-beat section, breakdown first or after 3 beats → `mosh-pit`; `nodBeats` 1 at 120, 2 at 180, 1 at 180 with a 0.5 feel marker; load drops `crowd: 'x'`, keeps `'calme'`; undo; the select shows « Automatique (Mosh pit) ».
- [ ] Implement, run `npm test`, `npm run typecheck`, commit `feat(foule): choix de la foule par partie`.

### Task 2: Headbang of the band
**Files:** create `core/anim/headbang.ts`; modify `three/MemberFigure.tsx`; create `three/figure/lean.ts`; tests `tests/core/anim/headbang.test.ts`, `tests/three/lean.test.ts`.

**Interfaces — Produces:**
- `headbangDrop(felt: number, nodBeats: 1 | 2): number` (1 at the lowest point, on the beat; 0 halfway).
- `sceneMix(ctx): number` 0→1 over the first 2 felt beats of a section (1 without a previous scene).
- `bandHeadbang(ctx, out: { drop: number; amount: number })`.
- `leaned(out, x, y, z, hip, cs, ss, cb, sb)`: sway about z then bend about x, at hip height.

- [ ] Failing tests: drop on and between beats, period 2, continuity across a section boundary (step < 0.1 for 1/50 beat), `leaned` equals the three.js Euler `(bend, 0, sway)` of the upper group.
- [ ] Implement: head pitch up to 0.75 rad, bend up to 0.35 rad (keyboard 0.2); bend 0 and head pitch 0.45 for drummer and `autre` seated, pitch unchanged (0.28) for the singer and anyone with a mic. Commit `feat(foule): headbang des musiciens`.

### Task 3: Crowd moves
**Files:** create `core/anim/crowdMoves.ts`; modify `three/Crowd.tsx`; create `three/crowdGlow.ts`; tests `tests/core/anim/crowdMoves.test.ts`.

**Interfaces — Produces:**
- `crowdField(stage, audienceDepth, xs, zs, seeds): CrowdField` (pit centre, radius, slot per participant, `pit` false under 6 participants).
- `crowdMove(field, i, ctx, beat, out: CrowdMove): CrowdMove` with `dx, dz, turn, lift, sway, bend, nod, headBob, armL, armR, phone`.
- `surferCount(venue)`; `surferAt(field, k, ctx, count, out): boolean` with `x, y, z, tilt`.

- [ ] Failing tests: `danse` identical to `crowdPose` with no offset; circle pit keeps participants in the ring and others still; mosh pit stays inside the radius; wall gap > 1.5 m half-width before and < 0.6 m on the beat; everyone back at base 4 beats after a pit; no step above 0.6 m for 1/20 beat at 120 BPM over a whole song; everyone stays inside the room; phones only in `lumieres`; surfers only where `slams`, ending at the front, never crossing a section end; deterministic after a seek.
- [ ] Implement, draw phones as one `THREE.Points` and surfers as extra instances. Commit `feat(foule): pits, wall of death, slams et lumières`.

### Task 4: In the app
- [ ] e2e `tests/e2e/foule.spec.ts`: choose « Circle pit », save, reopen, value kept; Ctrl+Z restores Automatique; no console error while playing.
- [ ] Demo images (git-ignored) of each mode, looked at; tune. Update `docs/idees-plus-tard.md`.
- [ ] `npm test`, `npm run build`, `npm run test:e2e`, `npm run build:win`. Commit.
