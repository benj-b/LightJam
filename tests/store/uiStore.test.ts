import { describe, expect, it } from 'vitest'
import { createUiStore } from '../../src/renderer/src/store/uiStore'

describe('uiStore', () => {
  it('has the expected defaults', () => {
    const s = createUiStore().getState()
    expect(s.activeTab).toBe('scene')
    expect(s.selection).toEqual([])
    expect(s.playheadBeat).toBe(0)
    expect(s.playing).toBe(false)
    expect(s.loop).toBeNull()
    expect(s.snap).toBe('beat')
    expect(s.timelineZoom).toBe(24)
  })

  it('select adds when additive and replaces otherwise', () => {
    const st = createUiStore()
    const a = { kind: 'fixture' as const, id: 'a' }
    const b = { kind: 'group' as const, id: 'b' }
    st.getState().select([a])
    st.getState().select([b], true)
    expect(st.getState().selection).toEqual([a, b])
    st.getState().select([b], true)
    expect(st.getState().selection).toHaveLength(2)
    st.getState().select([a])
    expect(st.getState().selection).toEqual([a])
    st.getState().clearSelection()
    expect(st.getState().selection).toEqual([])
  })

  it('keeps selection and playhead when switching tab', () => {
    const st = createUiStore()
    st.getState().select([{ kind: 'clip', id: 'c' }])
    st.getState().setPlayhead(12)
    st.getState().setTab('programmation')
    expect(st.getState().activeTab).toBe('programmation')
    expect(st.getState().selection).toHaveLength(1)
    expect(st.getState().playheadBeat).toBe(12)
  })
})
