import type { Fixture, FixtureRole, Mount, Vec3 } from '@core/model/types'
import { alignDepth, spaceEvenly } from '@core/stage/arrange'
import { isPyro } from '@core/effects/pyro'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { projectStore } from '../../store/projectStore'
import { uiStore } from '../../store/uiStore'
import { NumberField, SelectField, MIXED } from './fields'
import { LIGHT_ROLES, MOUNT_LABELS } from './labels'
import { FollowBox } from './FollowBox'
import { MirrorButton } from './MirrorButton'
import { differ, duplicateFixtures } from './shared'

const AXES: { axis: keyof Vec3; label: string; min: number; max: number }[] = [
  { axis: 'x', label: 'Côté x (m)', min: -50, max: 50 },
  { axis: 'y', label: 'Hauteur y (m)', min: 0, max: 30 },
  { axis: 'z', label: 'Profondeur z (m)', min: -50, max: 50 }
]

/**
 * Settings of several lights at once, in the order they were chosen. A field shows the common
 * value, or « Différents »; what is typed goes to all of them, in one undo step.
 */
export function FixturesInspector({ fixtures }: { fixtures: Fixture[] }): React.JSX.Element {
  const st = projectStore.getState()
  const ids = fixtures.map((f) => f.id)
  const [first] = fixtures
  const types = fixtures.map((f) => f.typeId)
  const mixed = (read: (f: Fixture) => unknown): boolean => differ(fixtures.map(read))
  const place = (arrange: (positions: Vec3[]) => Vec3[]): void => {
    const at = arrange(fixtures.map((f) => f.position))
    st.moveItems(fixtures.map((f, i) => ({ kind: 'fixture', id: f.id, position: at[i] })))
  }

  return (
    <div className="pn-form">
      <h2 className="pn-title">{fixtures.length} appareils</h2>
      <p className="pn-hint">Ce que tu changes ici s&apos;applique à tous.</p>
      <div className="pn-field">
        <span className="pn-label">Type</span>
        <span>{differ(types) ? MIXED : FIXTURE_TYPES[first.typeId].label}</span>
      </div>
      <h3 className="pn-heading">Position</h3>
      {AXES.map(({ axis, label, min, max }) => (
        <NumberField
          key={axis}
          label={label}
          value={first.position[axis]}
          mixed={mixed((f) => f.position[axis])}
          min={min}
          max={max}
          onCommit={(v) =>
            st.updateFixtures(ids, (f) => ({ position: { ...f.position, [axis]: v } }))
          }
        />
      ))}
      <button
        type="button"
        className="pn-button"
        title="Tous à la même profondeur que le premier choisi"
        onClick={() => place(alignDepth)}
      >
        Aligner sur le premier choisi
      </button>
      <button
        type="button"
        className="pn-button"
        disabled={fixtures.length < 3}
        title={
          fixtures.length < 3
            ? 'Sélectionne au moins trois appareils'
            : 'Le même écart entre voisins ; les deux du bout ne bougent pas'
        }
        onClick={() => place(spaceEvenly)}
      >
        Espacer régulièrement
      </button>
      {/* Special effects stand on the floor and shoot straight up. */}
      {!types.some(isPyro) && (
        <>
          <h3 className="pn-heading">Orientation</h3>
          <FollowBox fixtures={fixtures} />
          <NumberField
            label="Rotation (°)"
            value={first.aim.pan}
            mixed={mixed((f) => f.aim.pan)}
            min={-360}
            max={360}
            decimals={0}
            onCommit={(pan) => st.updateFixtures(ids, (f) => ({ aim: { ...f.aim, pan } }))}
          />
          <NumberField
            label="Inclinaison (°)"
            value={first.aim.tilt}
            mixed={mixed((f) => f.aim.tilt)}
            min={-90}
            max={90}
            decimals={0}
            onCommit={(tilt) => st.updateFixtures(ids, (f) => ({ aim: { ...f.aim, tilt } }))}
          />
          <SelectField<Mount>
            label="Accroche"
            value={first.mount}
            mixed={mixed((f) => f.mount)}
            options={Object.entries(MOUNT_LABELS) as [Mount, string][]}
            onChange={(mount) => st.updateFixtures(ids, () => ({ mount }))}
          />
          <SelectField<FixtureRole>
            label="Rôle"
            value={first.role}
            mixed={mixed((f) => f.role)}
            options={LIGHT_ROLES}
            onChange={(role) => st.updateFixtures(ids, () => ({ role }))}
          />
        </>
      )}
      <button type="button" className="pn-button" onClick={() => duplicateFixtures(ids)}>
        Dupliquer les {fixtures.length} appareils
      </button>
      <MirrorButton fixtures={fixtures} />
      <button
        type="button"
        className="pn-button pn-danger"
        onClick={() => {
          st.removeFixtures(ids)
          uiStore.getState().clearSelection()
        }}
      >
        Supprimer les {fixtures.length} appareils
      </button>
    </div>
  )
}
