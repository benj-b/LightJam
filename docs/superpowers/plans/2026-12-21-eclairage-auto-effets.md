# Éclairage automatique : signatures par genre — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline, one final reviewer).

**Goal:** the automatic lighting uses the 12 new effects, with a signature per genre and choruses that build up.

**Architecture:** a new pure table `core/autoprog/signatures.ts` gives, per genre and mood, partial « looks » per fixture role; `signedCell` merges them into the existing `KindCell` before the phrase draw in `generateProgram`. Existing rules stay as the base.

**Spec:** docs/superpowers/specs/2026-12-21-eclairage-auto-effets-design.md

## Global Constraints
- The random draws keep their order and number: one per phrase per regular track.
- One section regenerated = the same clips as the full generation.
- Never two clips overlapping on a lane; parameters within the limits of the inspector.
- The face role never gets a new effect. Untouched kinds: autre, silence, pre-refrain, solo, and every free section.
- French copy, commits by path, trailer Opus 5.6. No reference song in the repo.

## Review Focus
1. Songs with one chorus, two choruses, or choruses only → a sensible build-up, no crash.
2. Small rigs (beginner kit, a group of one or two fixtures, a fixture outside any group) → the stage never goes dark because of a signature.
3. Fast tempo (200 BPM) and half-time → no flicker faster than the existing strobes, no frantic movement.
4. Regenerating one section, « Variante », undo → same result as the full generation, nothing else changed.
5. A grey or white main colour → the two-colour effects still show something, never a black fixture.

### Task 1: signatures and chorus build-up
Files: create `core/autoprog/signatures.ts`, test `tests/core/autoprog/signatures.test.ts`; modify `generate.ts`, `styles.ts`, `analysis/mood.ts` (shared `CALM_MOODS`), `anim/crowdScenes.ts`; snapshots of `pyro.test.ts`.
Interfaces: `chorusRank(sections) → Map<Id, 'premier' | 'suivant' | 'dernier'>`; `signedCell(cell, role, kind, rank, song) → KindCell`; `KindCell.lead?: number` (the first phrase draws among the first `lead` motifs).
- [ ] Failing tests, implementation, `npm test`, commit.

### Task 2: look at it, measure, finish
- [ ] Before/after measure per genre (choruses repeated, effects used); screenshots of each genre; tune.
- [ ] `docs/idees-plus-tard.md`; `npm test`, `build:win`, e2e; commit.
