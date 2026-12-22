# Écran de test MIDI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An open « Live » tab that shows what a MIDI device really sends: tempo, its steadiness, and every message.

**Architecture:** Pure parsing and clock measuring in `core/midi/`, a monitor around Web MIDI in `renderer/src/midi/` (injected access and clock, no React), and a tab that polls the monitor's snapshot.

**Tech Stack:** TypeScript, React 19, Web MIDI (Electron grants it by default), vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-21-live-design.md

## Global Constraints

- French copy with straight apostrophes; decimal comma. Channels shown 1–16, programs and controllers 0–127 as sent.
- `requestMIDIAccess({ sysex: false })`; nothing is ever sent to a device.
- Nothing goes in the `.show` file; no network.
- 24 clock messages per beat; signal lost after 500 ms; at most 500 log lines.
- The clock never causes one render per message.

## Review Focus

1. Jittery or bunched USB timestamps → a steady BPM, the irregularity shown, no flood of tempo lines.
2. Tempo tapped to a new value, or the clock stopped then restarted → the new tempo quickly, no absurd value from the gap.
3. Device unplugged and plugged back, or two devices sending a clock → no double listening, tempos never mixed.
4. Leaving and reopening the tab, also while access is still being asked → one listener, log kept.
5. MIDI refused, missing or port busy → a clear sentence, never an empty screen.

---

### Task 1: Messages and clock

**Files:** Create `src/renderer/src/core/midi/messages.ts`, `src/renderer/src/core/midi/clockMeter.ts`; Test `tests/core/midi/messages.test.ts`, `tests/core/midi/clockMeter.test.ts`

**Interfaces — Produces:**
- `parseMidi(data: Uint8Array): MidiMessage | null` (null: empty, active sensing), `describeMidi(m): string`, `toHex(data): string`
- `createClockMeter(): { tick(ms): void; read(nowMs): ClockReading; reset(): void }`
- `ClockReading = { state: 'absent' | 'mesure' | 'ok' | 'coupe'; bpm: number | null; min: number | null; max: number | null; jitterMs: number | null; holes: number }`

- [ ] Failing tests: each message kind; 120 BPM exact and with ±3 ms noise (within 0.5 BPM); 120→90 settles within 2 beats of the change, min/max never outside; a stop of 3 s then restart; one missing message counts one hole and a slower tempo none
- [ ] Implement (least-squares line over the last 48 intervals), tests pass, commit

### Task 2: Monitor

**Files:** Create `src/renderer/src/midi/midiMonitor.ts`; Test `tests/midi/midiMonitor.test.ts`

**Interfaces — Produces:** `createMidiMonitor(deps: { request, timeOrigin })` → `{ start(): Promise<void>; stop(): void; clear(): void; snapshot(nowMs): MidiSnapshot; report(nowMs): string }`; `midiMonitor` (the app's instance)

- [ ] Failing tests with a fake access: listing, messages in order, sweep merged but 0/127 kept, tempo lines, unplug/replug, two clocks, start/stop races, refusal, busy port, 500 lines, report text
- [ ] Implement, tests pass, commit

### Task 3: Tab

**Files:** Create `src/renderer/src/ui/tabs/LiveTab.tsx`, `live.css`; Modify `App.tsx`, `store/tabSync.ts`, `ui/TopBar.tsx`, `ui/panels/StepRail.tsx`; Test `tests/ui/liveTab.test.tsx`, `tests/e2e/live.spec.ts`, existing tab tests

- [ ] Failing tests: tab and step open without a song; devices, tempo and messages shown; copy and clear; empty and error sentences
- [ ] Implement; e2e with a fake device plus the real `requestMIDIAccess` answering
- [ ] `npm test`, `npm run build:win`, `npm run test:e2e`; look at the screen; commit
