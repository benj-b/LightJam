import type { Fixture } from '@core/model/types'
import { mirrorPlaces } from '@core/stage/arrange'
import { projectStore, useProjectStore } from '../../store/projectStore'
import { uiStore } from '../../store/uiStore'

/** « Dupliquer en miroir »: the copies, across the stage, become the selection. */
export function MirrorButton({ fixtures }: { fixtures: Fixture[] }): React.JSX.Element {
  const all = useProjectStore((s) => s.project.fixtures)
  const free = mirrorPlaces(fixtures, all).size
  const some = free > 0 && free < fixtures.length
  return (
    <button
      type="button"
      className="pn-button"
      disabled={free === 0}
      title={
        free === 0
          ? 'Rien à ajouter : il est au milieu de la scène, ou un appareil est déjà en face à la même place'
          : "La même chose de l'autre côté de la scène, à la même distance du milieu"
      }
      onClick={() => {
        const copies = projectStore.getState().mirrorFixtures(fixtures.map((f) => f.id))
        uiStore.getState().select(copies.map((id) => ({ kind: 'fixture', id })))
      }}
    >
      Dupliquer en miroir{some && ` (${free} sur ${fixtures.length})`}
    </button>
  )
}
