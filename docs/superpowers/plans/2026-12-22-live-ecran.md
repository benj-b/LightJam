# Écran Live Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Play a song's light show live, at the tempo received from the floor unit.

**Architecture:** A pure engine (`core/live/`) turns time, a received tempo and two actions into a position; a runner feeds it from the MIDI monitor each frame and writes `uiStore.playheadBeat`, which the 3D view already follows; the Live tab shows it.

**Tech Stack:** TypeScript, React 19, zustand, Web MIDI, vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-22-live-ecran-design.md

## Global Constraints

- French copy, straight apostrophes, decimal comma. Offline. Nothing is sent to MIDI devices.
- Tempo accepted within 20 % of the planned one, after bringing double or half back.
- Footswitches are stored in `localStorage`, never in the `.show`.
- The song's audio never plays in live.

## Review Focus

1. A bad tap (240 BPM), a lost signal, a preset with its own tempo → the position never runs away nor jumps.
2. A momentary pedal, a toggling one, a double press, the same pedal for both actions → one press, one action.
3. Song with a free intro, only free sections, one section, a leading silence, no section → starts, waits, ends sensibly.
4. The window hidden or slow for some seconds, a MIDI time slightly before the last frame → right position afterwards, never backwards.
5. Leaving the tab, opening another song, undo, export → no two things moving the playhead, nothing left locked.

---

### Task 1: Engine and triggers

**Files:** Create `src/renderer/src/core/live/liveShow.ts`, `src/renderer/src/core/live/trigger.ts`; Test `tests/core/live/*.test.ts`

**Produces:** `matchTempo(received, planned): number | null`; `createLiveShow(song): { start(ms); realign(ms); stop(); advance(ms, received: number | null); state(): LiveState }`; `triggerOf(m: MidiMessage): Trigger | null`, `createTriggerFilter(): (t: Trigger, ms) => boolean`

- [ ] Failing tests (spec behaviour, Review Focus 1–4), implement, commit

### Task 2: Runner

**Files:** Create `src/renderer/src/live/liveRunner.ts`, `src/renderer/src/live/triggers.ts`; Modify `midi/midiMonitor.ts` (`subscribe`, `clock`), `store/uiStore.ts` (`live`), `ui/TopBar.tsx`, `App.tsx`; Test `tests/live/liveRunner.test.ts`

- [ ] Failing tests (follows a fake device, learning, locks, song change, close), implement, commit

### Task 3: Screen

**Files:** Create `ui/tabs/LiveConcert.tsx`, `ui/tabs/MidiTest.tsx`; Modify `ui/tabs/LiveTab.tsx`, `live.css`; Test `tests/ui/liveTab.test.tsx`, `tests/ui/liveConcert.test.tsx`, `tests/e2e/live.spec.ts`

- [ ] Failing tests, implement, look at the screen, `npm test`, `npm run build:win`, `npm run test:e2e`, commit
