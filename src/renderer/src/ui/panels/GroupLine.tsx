import type { FixtureGroup } from '@core/model/types'
import { hasAutoLine } from '@core/project/soloTracks'
import { projectStore, useProjectStore } from '../../store/projectStore'

/** The line of a group in the timeline: added without touching the others, or lit again. */
export function GroupLine({ group }: { group: FixtureGroup }): React.JSX.Element | null {
  const song = useProjectStore((s) => s.project.song !== null)
  const line = useProjectStore((s) =>
    s.project.program.tracks.some((t) => t.target.kind === 'group' && t.target.id === group.id)
  )
  const auto = useProjectStore((s) => hasAutoLine(s.project.groups, group.id))
  const solo = useProjectStore((s) =>
    s.project.program.tracks.some((t) => t.solo && t.target.id === group.id)
  )
  if (!song || group.fixtureIds.length === 0) return null
  const target = { kind: 'group', id: group.id } as const
  const st = projectStore.getState()
  if (line) {
    // Lights of other groups: their automatic lighting is in the lines of those.
    if (!auto || solo) return null
    return (
      <button
        type="button"
        className="pn-button"
        title="Refait l'éclairage automatique de ce groupe, sans toucher aux autres"
        onClick={() => st.regenerateLine(target)}
      >
        Régénérer cette ligne
      </button>
    )
  }
  return (
    <>
      <p className="pn-hint">Ce groupe n&apos;a pas encore de ligne dans la timeline.</p>
      {auto && (
        <button
          type="button"
          className="pn-button"
          title="Avec l'éclairage automatique. Remplace les lignes de ses projecteurs, sauf en solo"
          onClick={() => st.regenerateLine(target)}
        >
          Ajouter sa ligne éclairée
        </button>
      )}
      <button
        type="button"
        className="pn-button"
        title="Pour tout programmer à la main"
        onClick={() => st.addTrackFor(target)}
      >
        Ajouter une ligne vide
      </button>
    </>
  )
}
