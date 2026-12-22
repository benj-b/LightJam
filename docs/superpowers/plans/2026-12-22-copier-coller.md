# Copier-coller complet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Copy, paste and duplicate curve points, and paste blocks and points between two LightJam windows.

**Architecture:** One clipboard value (`TimelineClipboard`) in the ui store holds clips, keyframes and a description of their tracks. A core module reads/writes it as text and finds the destination tracks. The renderer mirrors it to the system clipboard through two IPC calls and reads it back when the window gets the focus.

**Tech Stack:** Electron 44 (`clipboard.write([new ClipboardItem({...})])`, async, `web application/x.lightjam-timeline`), React 19, zustand, vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-22-copier-coller-design.md

## Global Constraints
- 100 % offline. French UI copy, straight apostrophes. One undo step per action.
- Same project, same tracks: the block paste of today keeps its behaviour.
- The clipboard text comes from outside: checked before use, never trusted.

## Review Focus
1. A paste into a project with other lights: nothing lands on a light that cannot do it, two source tracks never merge, skipped ones are announced.
2. Pasting or duplicating points over existing ones, at beat 0, on their own originals: the pasted curve is the copied one, one undo restores all.
3. Clipboard text damaged, huge, from another version, or absent: ignored, no crash, the copied blocks stay.
4. Two windows copying in turn, a copy of text elsewhere, a paste right after the window switch: the latest LightJam copy is pasted.
5. Export or live running, no song, tracks missing in the destination: no crash, no surprise.

## Task 1: the clipboard value and the destination tracks
**Files:** create `core/project/timelineClipboard.ts`; test `tests/core/project/timelineClipboard.test.ts`.
**Produces:** `ClipboardClip`, `ClipboardKeyframe {trackId, param, keyframe}`, `ClipboardTrack {id, target, name, role, typeId}`, `TimelineClipboard {projectId, tracks, clips, keyframes}`, `describeTrack(project, track)`, `clipboardText(c): string`, `parseClipboard(text): TimelineClipboard | null`, `findTargets(project, c): Map<Id, Track['target']>`, `supportsParam(project, target, param)`.
- [x] Tests: round trip; damaged text, unknown effect, effect on the wrong param, non-finite numbers dropped; each matching rule in order, one to one, special effects by type only, same project never matched by likeness.
- [x] Run (fail), implement, run (pass), commit.

## Task 2: points in copy, paste, duplicate, and the menus
**Files:** `store/uiStore.ts` (`timelineClipboard`, `notice`), `ui/timeline/clipboard.ts` (`copySelection`, `pasteClipboard`, `duplicateSelection`, `duplicateClipAt`, `fitsLane`), `KeyframeLane.tsx`, `LaneView.tsx`, `ClipView.tsx`, `App.tsx`, `AnalysisStatus.tsx`; tests `tests/ui/clipboard.test.ts`, `tests/ui/timeline/Timeline.test.tsx`.
- [x] Tests: points alone and with clips; replaced span; duplicate at next beat / bar; paste into another project with the notice; menus; Shift + click range.
- [x] Run (fail), implement, run (pass), commit.

## Task 3: between two windows
**Files:** create `main/timelineClipboard.ts`, `renderer/src/store/systemClipboard.ts`; `main/index.ts`, `preload/index.ts`, `preload/api.d.ts`, `App.tsx`; tests `tests/main/…`, `tests/ui/systemClipboard.test.ts`, `tests/e2e/copier-coller.spec.ts` (two running apps).
**Produces:** `api.writeTimelineClipboard(text): Promise<void>`, `api.readTimelineClipboard(): Promise<string | null>`; `bindSystemClipboard(ui, api, window)`, `whenClipboardReady(fn)`.
- [x] Tests: local copy written once, read on focus and at start, what was read is not written back, a failure keeps the copied blocks, a paste waits for a read in progress.
- [x] Run (fail), implement, run (pass); e2e; screenshots; commit.

## Checks
`npm test` ‖ `npm run build:win`, then `npm run test:e2e`.
