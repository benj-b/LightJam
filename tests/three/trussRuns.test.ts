import { describe, expect, it } from 'vitest'
import type { Fixture } from '@core/model/types'
import { createEmptyProject } from '@core/model/defaults'
import { trussRuns } from '../../src/renderer/src/three/Venue'

const base = { aim: { pan: 0, tilt: 0 }, dmx: { universe: 1, address: 1, modeId: 'x' } }
const light: Fixture = { ...base, id: 'l', typeId: 'lyre-spot', name: 'L', role: 'mobile-spot', position: { x: 0, y: 6, z: 0 }, mount: 'pont' }
const pyro: Fixture = { ...base, id: 'p', typeId: 'flammes', name: 'F', role: 'pyro', position: { x: 0, y: 0.2, z: 0.3 }, mount: 'pont' }

describe('trussRuns', () => {
  const stage = createEmptyProject('t').stage
  it('draws a truss for a hung light', () => {
    expect(trussRuns(stage, [light]).trusses.length).toBeGreaterThan(0)
  })
  it('ignores special effects, even one wrongly marked as hung', () => {
    const rig = trussRuns(stage, [pyro])
    expect(rig.trusses).toHaveLength(0)
    expect(rig.pipes).toHaveLength(0)
    expect(trussRuns(stage, [light, pyro])).toEqual(trussRuns(stage, [light]))
  })
})
