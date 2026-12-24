import { autoSpotLook, SPOT_COLORS, SPOT_EFFECTS } from '@core/autoprog/spotLook'
import type { Section, Song, SpotColor, SpotEffect } from '@core/model/types'
import { projectStore } from '../../store/projectStore'
import { ColorField, SelectField } from './fields'

const OTHER = 'autre'

/** The light of the spots on a musician in a section: its colour and what it does. */
export function SpotLookFields({
  section,
  song,
  onChange
}: {
  section: Section
  song: Song
  onChange(): void
}): React.JSX.Element {
  const auto = autoSpotLook(song, section)
  const { spotColor: color, spotEffect: effect } = section
  const set = (look: { color?: SpotColor | null; effect?: SpotEffect | null }): void => {
    projectStore.getState().setSectionSpotLook(section.id, look)
    onChange()
  }
  const automatic = (list: { id: string; label: string }[], id: SpotColor): string =>
    `Automatique (${list.find((x) => x.id === id)?.label})`
  return (
    <>
      <SelectField
        label="Couleur des spots"
        value={typeof color === 'object' ? OTHER : (color ?? 'auto')}
        options={[
          ['auto', automatic(SPOT_COLORS, auto.color)],
          ...SPOT_COLORS.map((c): [string, string] => [c.id, c.label]),
          [OTHER, 'Une autre couleur']
        ]}
        onChange={(v) =>
          set({
            color:
              v === 'auto' ? null : v === OTHER ? song.mainColor : (v as Exclude<SpotColor, object>)
          })
        }
      />
      {typeof color === 'object' && (
        <ColorField label="Couleur choisie" value={color} onCommit={(rgb) => set({ color: rgb })} />
      )}
      {!section.free && (
        <SelectField<SpotEffect | 'auto'>
          label="Effet des spots"
          value={effect ?? 'auto'}
          options={[
            ['auto', `Automatique (${SPOT_EFFECTS.find((e) => e.id === auto.effect)?.label})`],
            ...SPOT_EFFECTS.map((e): [SpotEffect, string] => [e.id, e.label])
          ]}
          onChange={(v) => set({ effect: v === 'auto' ? null : v })}
        />
      )}
    </>
  )
}
