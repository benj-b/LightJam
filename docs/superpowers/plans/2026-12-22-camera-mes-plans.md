# Caméra « Mes plans » Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user frame the video part by part, with a fixed or a slowly moving shot, the « Réalisateur » filming the rest.

**Architecture:** The shot lives on the section. A pure module moves and blends poses; `exportShots('plans')` overlays the user's shots on the director's. The Rendu tab lists the parts and a layer over the preview turns mouse gestures into poses.

**Tech Stack:** React 19, zustand, three, vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-22-camera-mes-plans-design.md

## Global Constraints
- 100 % offline. French UI copy, straight apostrophes. One undo step per action.
- « Réalisateur », « Face », « Côté », « Plongée » film exactly as before.

## Review Focus
1. Customising one part never changes the shots of the « Auto » parts, whatever the lengths and gaps.
2. The preview while framing, the preview at the playhead and the exported frame show the same pose, loop or whole song.
3. Damaged shots in a file, camera under the floor or on its target, opposite viewpoints: no NaN, no jump, no crossing of the stage.
4. Undo, another project, a removed or cut section, playback or an export while framing: nothing lost or written to the wrong part.
5. A click without a drag, a wheel burst, a gesture leaving the window: no stray undo step.

## Task 1: poses and data
**Files:** create `core/camera/pose.ts`; modify `core/model/types.ts`, `core/model/insertSection.ts`, `core/project/fileFormat.ts`, `store/projectStore.ts`.
**Produces:** `CameraPose {position, target}`, `SectionShot {from, to?}`, `Section.shot?`; `orbitPose(p, dx, dy, height)`, `panPose(p, dx, dy, height)`, `zoomPose(p, deltaY)`, `blendPoses(a, b, k)`, `sanitizeShot(raw): SectionShot | null`, `restOfShot(shot)`; `setSectionShots(ids, shot | null)`.
- [x] Tests, fail, implement, pass, commit.

## Task 2: the shots
**Files:** modify `export/shots.ts`, `store/tabSync.ts`.
**Produces:** `ExportCamera` gains `'plans'`; a project with shots opens on it.
- [x] Tests, fail, implement, pass, commit.

## Task 3: framing in the Rendu tab
**Files:** create `ui/tabs/ShotPanel.tsx`, `ui/tabs/FramingLayer.tsx`; modify `RenderTab.tsx`, `render.css`; e2e in `tests/e2e/export.spec.ts`.
- [x] Tests, fail, implement, pass, e2e and screenshot, commit.
