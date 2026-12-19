// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { isEditableTarget, isModalOpen } from '../../../src/renderer/src/ui/timeline/actions'
import { summaryBlocks } from '../../../src/renderer/src/ui/timeline/params'
import type { Track } from '@core/model/types'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('shortcut guards', () => {
  it('isEditableTarget: plain fields and contenteditable, not buttons or window', () => {
    document.body.innerHTML = `
      <input id="i" /><textarea id="t"></textarea><select id="s"></select>
      <div contenteditable="true"><span id="ce">x</span></div>
      <button id="b">ok</button>`
    for (const id of ['i', 't', 's', 'ce']) expect(isEditableTarget(document.getElementById(id))).toBe(true)
    expect(isEditableTarget(document.getElementById('b'))).toBe(false)
    expect(isEditableTarget(window)).toBe(false)
    expect(isEditableTarget(null)).toBe(false)
  })

  it('isModalOpen only counts aria-modal dialogs', () => {
    document.body.innerHTML = '<div role="dialog"></div>'
    expect(isModalOpen()).toBe(false)
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>'
    expect(isModalOpen()).toBe(true)
  })
})

describe('summaryBlocks', () => {
  it('merges clips of different lanes sharing a span, labels in param order', () => {
    const track: Track = {
      id: 'T', target: { kind: 'group', id: 'G' }, expanded: false,
      lanes: [
        { param: 'color', keyframes: [], clips: [{ id: 'c2', effectId: 'couleur-fixe', start: 0, length: 16, params: {} }] },
        { param: 'intensity', keyframes: [], clips: [
          { id: 'c1', effectId: 'niveau', start: 0, length: 16, params: {} },
          { id: 'c3', effectId: 'flash', start: 16, length: 1, params: {} }
        ] }
      ]
    }
    expect(summaryBlocks(track)).toEqual([
      { start: 0, length: 16, params: ['intensity', 'color'], label: 'Niveau · Couleur fixe', clipIds: ['c1', 'c2'] },
      { start: 16, length: 1, params: ['intensity'], label: 'Flash', clipIds: ['c3'] }
    ])
  })
})
