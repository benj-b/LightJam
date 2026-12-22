import { useEffect, useRef } from 'react'
import { AUTO_EFFECT_GROUPS } from '@core/autoprog/allowed'
import type { AutoEffectId } from '@core/model/types'
import { projectStore, useProjectStore } from '../../store/projectStore'

const PYRO: ReadonlySet<string> = new Set(['flammes', 'etincelles', 'co2', 'confettis'])
const NONE: readonly AutoEffectId[] = []

/** Which effects the automatic lighting may use in this song. */
export function AutoEffects(): React.JSX.Element {
  const excluded = useProjectStore((s) => s.project.song?.autoExcluded) ?? NONE
  const fixtures = useProjectStore((s) => s.project.fixtures)
  const allow = (ids: AutoEffectId[], allowed: boolean): void =>
    projectStore.getState().setAutoEffects(ids, allowed)
  // A special effect absent from the stage has nothing to choose, unless it was refused before.
  const shown = (id: AutoEffectId): boolean =>
    !PYRO.has(id) || excluded.includes(id) || fixtures.some((f) => f.typeId === id)
  const count = excluded.length

  return (
    <details className="pn-details">
      <summary>
        Effets automatiques : {count === 0 ? 'tous' : `${count} écarté${count > 1 ? 's' : ''}`}
      </summary>
      <p className="pn-hint">
        Décoche ceux que tu ne veux pas dans ce morceau, puis régénère l&apos;éclairage : ils sont
        remplacés par les plus proches. À la main, tous restent disponibles.
      </p>
      {AUTO_EFFECT_GROUPS.map(({ label, effects }) => {
        const list = effects.filter((e) => shown(e.id))
        if (list.length === 0) return null
        const on = list.filter((e) => !excluded.includes(e.id)).length
        return (
          <fieldset key={label} className="pn-family" aria-label={`Famille ${label}`}>
            <FamilyBox
              label={label}
              state={on === list.length ? 'all' : on === 0 ? 'none' : 'some'}
              onChange={(allowed) =>
                allow(
                  list.map((e) => e.id),
                  allowed
                )
              }
            />
            {list.map((e) => (
              <label key={e.id} className="pn-check">
                <input
                  type="checkbox"
                  checked={!excluded.includes(e.id)}
                  onChange={(ev) => allow([e.id], ev.target.checked)}
                />
                {e.label}
              </label>
            ))}
          </fieldset>
        )
      })}
      {count > 0 && (
        <button type="button" className="pn-button" onClick={() => allow([...excluded], true)}>
          Tout cocher
        </button>
      )}
    </details>
  )
}

function FamilyBox({
  label,
  state,
  onChange
}: {
  label: string
  state: 'all' | 'some' | 'none'
  onChange(allowed: boolean): void
}): React.JSX.Element {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'some'
  }, [state])
  return (
    <label className="pn-check pn-heading">
      <input
        ref={ref}
        type="checkbox"
        checked={state === 'all'}
        onChange={() => onChange(state !== 'all')}
      />
      {label}
    </label>
  )
}
