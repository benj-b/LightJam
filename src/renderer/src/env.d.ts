/// <reference types="vite/client" />

interface Window {
  /** Read-only debug hook of the 3D view (end-to-end tests): client px of an item, or null. */
  __lightjamStage?: {
    /** Ids of the project's members or fixtures, in project order. */
    ids(kind: 'member' | 'fixture'): string[]
    /** Members: the base position (selection ring, stored position), 1 m above the floor. */
    screenPosition(kind: 'member' | 'fixture', id: string): { x: number; y: number } | null
    /**
     * Client px of a member's body as drawn now (base position plus the playing offset: singer
     * roam, move to the second instrument), 1 m above the floor; null when not drawn.
     */
    memberAnimatedPosition(memberId: string): { x: number; y: number } | null
    /** Client px of the knob of a member's ring handle, or null when the handle is not shown. */
    handlePosition(memberId: string): { x: number; y: number } | null
    /** Client px of a member's second instrument (keyboard top / guitar body), or null without one. */
    secondInstrumentPosition(memberId: string): { x: number; y: number } | null
    /** Client px of the foot of a member's « chante aussi » microphone stand, or null without one. */
    micPosition(memberId: string): { x: number; y: number } | null
  }
}
