import type { Finish, Member, MemberLook } from '@core/model/types'
import {
  BASS_SHAPES,
  BEARDS,
  BODIES,
  BOTTOM_COLORS,
  FINISHES,
  FINISH_COLORS,
  GUITAR_SHAPES,
  HAIR_COLORS,
  HAIR_COLOR_IDS,
  HAIR_STYLES,
  SKIN_COLORS,
  SKIN_TONES,
  TOP_COLORS,
  hasBass,
  hasGuitar,
  randomLook
} from '@core/model/memberLook'
import { mulberry32 } from '@core/anim/dance'
import { projectStore } from '../../store/projectStore'
import { SelectField } from './fields'
import {
  BASS_SHAPE_LABELS,
  BEARD_LABELS,
  BODY_LABELS,
  FINISH_LABELS,
  GUITAR_SHAPE_LABELS,
  HAIR_COLOR_LABELS,
  HAIR_LABELS
} from './labels'

const options = <K extends string>(ids: readonly K[], labels: Record<K, string>): [K, string][] =>
  ids.map((id) => [id, labels[id]])

interface Swatch<T> {
  value: T
  color: string
  name: string
}

/** A row of colour buttons (keyboard reachable); the current one is `aria-pressed`. */
function Swatches<T extends string | number>({
  label,
  items,
  current,
  onPick
}: {
  label: string
  items: Swatch<T>[]
  current: T
  onPick(value: T): void
}): React.JSX.Element {
  return (
    <div className="pn-field">
      <span className="pn-label">{label}</span>
      <div className="pn-swatches" role="group" aria-label={label}>
        {items.map((it) => (
          <button
            key={it.value}
            type="button"
            className="pn-swatch"
            style={{ background: it.color }}
            aria-label={it.name}
            title={it.name}
            aria-pressed={it.value === current}
            onClick={() => onPick(it.value)}
          />
        ))}
      </div>
    </div>
  )
}

const numbered = (colors: readonly string[]): Swatch<string>[] =>
  colors.map((color, i) => ({ value: color, color, name: `Couleur ${i + 1}` }))

function FinishSwatches({
  current,
  onPick
}: {
  current: Finish
  onPick(f: Finish): void
}): React.JSX.Element {
  return (
    <Swatches<Finish>
      label="Finition"
      items={FINISHES.map((f) => ({
        value: f,
        color: FINISH_COLORS[f].body,
        name: FINISH_LABELS[f]
      }))}
      current={current}
      onPick={onPick}
    />
  )
}

/** « Apparence » section of a member's inspector: every change is one undo entry. */
export function MemberLookFields({ member }: { member: Member }): React.JSX.Element {
  const { look } = member
  const set = (patch: Partial<MemberLook>): void => {
    if (JSON.stringify({ ...look, ...patch }) === JSON.stringify(look)) return // nothing changes: no undo entry
    projectStore.getState().updateMember(member.id, { look: { ...look, ...patch } })
  }
  const randomise = (): void => {
    const genre = projectStore.getState().project.song?.genre ?? null
    projectStore.getState().updateMember(member.id, {
      look: randomLook(mulberry32(Math.floor(Math.random() * 0x100000000)), genre)
    })
  }
  return (
    <>
      <h3 className="pn-heading">Apparence</h3>
      <SelectField
        label="Silhouette"
        value={look.body}
        options={options(BODIES, BODY_LABELS)}
        onChange={(body) => set({ body })}
      />
      <SelectField
        label="Cheveux"
        value={look.hair}
        options={options(HAIR_STYLES, HAIR_LABELS)}
        onChange={(hair) => set({ hair })}
      />
      <Swatches
        label="Couleur des cheveux"
        items={HAIR_COLOR_IDS.map((id) => ({
          value: id,
          color: HAIR_COLORS[id],
          name: HAIR_COLOR_LABELS[id]
        }))}
        current={look.hairColor}
        onPick={(hairColor) => set({ hairColor })}
      />
      <SelectField
        label="Barbe"
        value={look.beard}
        options={options(BEARDS, BEARD_LABELS)}
        onChange={(beard) => set({ beard })}
      />
      <Swatches
        label="Peau"
        items={SKIN_TONES.map((t) => ({ value: t, color: SKIN_COLORS[t], name: `Couleur ${t}` }))}
        current={look.skin}
        onPick={(skin) => set({ skin })}
      />
      <Swatches
        label="Haut"
        items={numbered(TOP_COLORS)}
        current={look.top}
        onPick={(top) => set({ top })}
      />
      <Swatches
        label="Bas"
        items={numbered(BOTTOM_COLORS)}
        current={look.bottom}
        onPick={(bottom) => set({ bottom })}
      />
      {hasGuitar(member) && (
        <div role="group" aria-label="Guitare" className="pn-form">
          <h4 className="pn-heading">Guitare</h4>
          <SelectField
            label="Modèle"
            value={look.guitar.shape}
            options={options(GUITAR_SHAPES, GUITAR_SHAPE_LABELS)}
            onChange={(shape) => set({ guitar: { ...look.guitar, shape } })}
          />
          <FinishSwatches
            current={look.guitar.finish}
            onPick={(finish) => set({ guitar: { ...look.guitar, finish } })}
          />
        </div>
      )}
      {hasBass(member) && (
        <div role="group" aria-label="Basse" className="pn-form">
          <h4 className="pn-heading">Basse</h4>
          <SelectField
            label="Modèle"
            value={look.bass.shape}
            options={options(BASS_SHAPES, BASS_SHAPE_LABELS)}
            onChange={(shape) => set({ bass: { ...look.bass, shape } })}
          />
          <FinishSwatches
            current={look.bass.finish}
            onPick={(finish) => set({ bass: { ...look.bass, finish } })}
          />
        </div>
      )}
      <button type="button" className="pn-button" onClick={randomise}>
        Tirer au hasard
      </button>
    </>
  )
}
