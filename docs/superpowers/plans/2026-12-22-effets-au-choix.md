# Effets au choix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user choose, per song, which effects the automatic lighting may use.

**Architecture:** `Song.autoExcluded` lists the refused effects. `core/autoprog/allowed.ts` replaces a refused `ClipSpec` by the nearest allowed one; the generator applies it to the usual cells, the signature looks, the accents and the special effects. The song panel edits the list.

**Tech Stack:** TypeScript, React 19, zustand, vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-22-effets-au-choix-design.md

## Global Constraints

- French copy, straight apostrophes. Offline.
- Nothing excluded: the program is the same as before, clip for clip.
- Always allowed: niveau, montee, descente, couleur-fixe, fondu-couleur, position-fixe.

## Review Focus

1. Everything unticked, or everything but one → still lit, no hole in the colour, no overlap, nothing refused appears.
2. A lone fixture (outside any group), a white main colour → the replacement does not turn it off nor do nothing.
3. A chorus with its effects refused → no darker than a verse; the last one no darker than the first.
4. A file from another version (unknown or damaged list), undo, a new import → no crash, right boxes.
5. One section regenerated with other choices than the rest → only that section changes.

---

### Task 1: Generation without the refused effects

**Files:** Create `src/renderer/src/core/autoprog/allowed.ts`; Modify `core/model/types.ts`, `core/autoprog/{generate,signatures}.ts`, `core/project/fileFormat.ts`, `store/projectStore.ts`; Test `tests/core/autoprog/allowed.test.ts`, `tests/core/project/fileFormat.test.ts`

**Produces:** `type AutoEffectId`; `Song.autoExcluded?: AutoEffectId[]`; `AUTO_EFFECT_GROUPS: {label; effects: {id: AutoEffectId; label}[]}[]`; `isAutoEffectId(v)`; store `setAutoEffects(ids: AutoEffectId[], allowed: boolean): void`

- [x] Failing tests (spec behaviour, Review Focus 1–5), implement, commit

### Task 2: Song panel

**Files:** Create `ui/panels/AutoEffects.tsx`; Modify `ui/panels/Inspector.tsx`, `ui/panels/panels.css`; Test `tests/ui/autoEffects.test.tsx`, `tests/e2e/effets.spec.ts`

- [x] Failing tests, implement, look at the panel, `npm test`, `npm run build:win`, `npm run test:e2e`, commit
