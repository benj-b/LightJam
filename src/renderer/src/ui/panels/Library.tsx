import { useMemo, useState } from 'react'
import type { Decor, FixtureTypeId, Instrument, Stage, VenueKind } from '@core/model/types'
import { VENUE_PRESETS } from '@core/model/defaults'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { buildKit, suggestKitLevel, type KitLevel } from '@core/fixtures/kits'
import { EFFECTS } from '@core/effects/registry'
import { isPyro } from '@core/effects/pyro'
import { newId } from '@core/model/ids'
import { randomLook } from '@core/model/memberLook'
import { mulberry32 } from '@core/anim/dance'
import { projectStore, useProjectStore } from '../../store/projectStore'
import { uiStore } from '../../store/uiStore'
import { KIT_LABELS } from '../dialogs/KitProposal'
import { PARAM_LABELS, PARAM_ORDER } from '../timeline/params'
import { writeEffectDrag } from '../effectDrag'
import { ConfirmDialog, NumberField, SelectField, SliderField } from './fields'
import { DECOR_LABELS, INSTRUMENT_LABELS, VENUE_LABELS, memberTag } from './labels'
import { fixtureDropPosition, hangs, memberSlot } from './placement'
import './panels.css'

export type LibraryTab = 'lieu' | 'groupe' | 'appareils' | 'effets'

const TABS: [LibraryTab, string][] = [
  ['lieu', 'Lieu'],
  ['groupe', 'Groupe'],
  ['appareils', 'Appareils'],
  ['effets', 'Effets']
]

interface Props {
  tab: LibraryTab
  onTabChange(tab: LibraryTab): void
}

/** Venue, band, fixtures and effects, one tab each. */
export function Library({ tab, onTabChange }: Props): React.JSX.Element {
  return (
    <section className="pn pn-library" aria-label="Bibliothèque">
      <div className="pn-tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className="pn-tab"
            onClick={() => onTabChange(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="pn-body" role="tabpanel">
        {tab === 'lieu' && <VenueTab />}
        {tab === 'groupe' && <BandTab />}
        {tab === 'appareils' && <FixturesTab />}
        {tab === 'effets' && <EffectsTab />}
      </div>
    </section>
  )
}

const entries = <K extends string>(labels: Record<K, string>): [K, string][] =>
  Object.entries(labels) as [K, string][]

function VenueTab(): React.JSX.Element {
  const stage = useProjectStore((s) => s.project.stage)
  const set = (patch: Partial<Stage>): void => projectStore.getState().setStage(patch)
  return (
    <div className="pn-form">
      <SelectField<VenueKind>
        label="Type de lieu"
        value={stage.venue}
        options={entries(VENUE_LABELS)}
        onChange={(venue) => {
          const { width, depth, trussHeight } = VENUE_PRESETS[venue]
          set({ venue, width, depth, trussHeight })
        }}
      />
      <NumberField
        label="Largeur de scène (m)"
        value={stage.width}
        min={2}
        max={40}
        onCommit={(width) => set({ width })}
      />
      <NumberField
        label="Profondeur de scène (m)"
        value={stage.depth}
        min={2}
        max={25}
        onCommit={(depth) => set({ depth })}
      />
      <NumberField
        label="Hauteur du pont (m)"
        value={stage.trussHeight}
        min={2}
        max={15}
        onCommit={(trussHeight) => set({ trussHeight })}
      />
      <SelectField<Decor>
        label="Décor"
        value={stage.decor}
        options={entries(DECOR_LABELS)}
        onChange={(decor) => set({ decor })}
      />
      <SliderField
        label="Brume"
        value={Math.round(stage.haze * 100)}
        min={0}
        max={100}
        step={1}
        format={(v) => `${v} %`}
        onCommit={(v) => set({ haze: v / 100 })}
      />
      <label className="pn-check">
        <input
          type="checkbox"
          checked={stage.crowdEnabled}
          onChange={(e) => set({ crowdEnabled: e.target.checked })}
        />
        Afficher la foule
      </label>
    </div>
  )
}

function BandTab(): React.JSX.Element {
  const members = useProjectStore((s) => s.project.members)
  const [name, setName] = useState('')
  const [instrument, setInstrument] = useState<Instrument>('chant')

  const add = (e: React.FormEvent): void => {
    e.preventDefault()
    const st = projectStore.getState()
    const id = newId()
    st.addMember({
      id,
      name: name.trim() || INSTRUMENT_LABELS[instrument],
      instrument,
      position: memberSlot(st.project.stage, st.project.members, instrument),
      rotationY: 0,
      sings: false,
      second: null,
      look: randomLook(mulberry32(Math.floor(Math.random() * 0x100000000)), st.project.song?.genre ?? null)
    })
    setName('')
    uiStore.getState().select([{ kind: 'member', id }])
  }

  return (
    <div className="pn-form">
      <form className="pn-form" onSubmit={add}>
        <label className="pn-field">
          <span className="pn-label">Nom du membre</span>
          <input
            type="text"
            value={name}
            placeholder="Prénom"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <SelectField<Instrument>
          label="Instrument"
          value={instrument}
          options={entries(INSTRUMENT_LABELS)}
          onChange={setInstrument}
        />
        <button type="submit" className="pn-button">
          Ajouter
        </button>
      </form>
      {members.length === 0 ? (
        <p className="pn-hint">Personne sur scène pour l&apos;instant.</p>
      ) : (
        <ul className="pn-list">
          {members.map((m) => (
            <li key={m.id} className="pn-list-item">
              <button
                type="button"
                className="pn-list-main"
                onClick={() => uiStore.getState().select([{ kind: 'member', id: m.id }])}
              >
                <span className="pn-tag" aria-hidden="true">
                  {memberTag(m)}
                </span>
                {m.sings && m.instrument !== 'chant' && (
                  <span className="pn-sing" role="img" aria-label="chante">
                    ♪
                  </span>
                )}
                <span>{m.name}</span>
                <span className="pn-dim"> · {INSTRUMENT_LABELS[m.instrument]}</span>
              </button>
              <button
                type="button"
                className="pn-icon-button"
                aria-label={`Supprimer ${m.name}`}
                title="Supprimer"
                onClick={() => projectStore.getState().removeMember(m.id)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const KIT_LEVELS: KitLevel[] = ['debutant', 'intermediaire', 'pro']
const TYPE_IDS = Object.keys(FIXTURE_TYPES) as FixtureTypeId[]
const LIGHT_TYPE_IDS = TYPE_IDS.filter((id) => !isPyro(id))
const PYRO_TYPE_IDS = TYPE_IDS.filter(isPyro)

/** « 4 PAR LED · 2 Wash LED » */
function kitSummary(level: KitLevel, stage: Stage): string {
  const counts = new Map<FixtureTypeId, number>()
  for (const f of buildKit(level, stage).fixtures)
    counts.set(f.typeId, (counts.get(f.typeId) ?? 0) + 1)
  return [...counts].map(([type, n]) => `${n} ${FIXTURE_TYPES[type].label}`).join(' · ')
}

function FixturesTab(): React.JSX.Element {
  const stage = useProjectStore((s) => s.project.stage)
  const [confirmKit, setConfirmKit] = useState<KitLevel | null>(null)
  const suggested = suggestKitLevel(stage.venue)
  const summaries = useMemo(
    () => KIT_LEVELS.map((level) => [level, kitSummary(level, stage)] as const),
    [stage]
  )

  const install = (level: KitLevel): void => {
    if (projectStore.getState().project.fixtures.length > 0) setConfirmKit(level)
    else projectStore.getState().applyKit(level)
  }

  const addType = (typeId: FixtureTypeId): void => {
    const st = projectStore.getState()
    const id = st.addFixture(
      typeId,
      fixtureDropPosition(typeId, st.project.stage, st.project.fixtures)
    )
    uiStore.getState().select([{ kind: 'fixture', id }])
  }

  return (
    <div className="pn-form">
      <h3 className="pn-heading">Kits prêts à l&apos;emploi</h3>
      {summaries.map(([level, summary]) => (
        <div key={level} className="pn-card">
          <div className="pn-card-title">
            {KIT_LABELS[level]}
            {level === suggested && <span className="pn-badge">conseillé pour ce lieu</span>}
          </div>
          <div className="pn-dim">{summary}</div>
          <button type="button" className="pn-button" onClick={() => install(level)}>
            Installer ce kit
          </button>
        </div>
      ))}
      <h3 className="pn-heading">Appareils</h3>
      <p className="pn-hint">Clique sur un appareil pour l&apos;ajouter au centre de la scène.</p>
      <TypeList label="Appareils" ids={LIGHT_TYPE_IDS} onAdd={addType} />
      <h3 className="pn-heading">Effets spéciaux</h3>
      <TypeList label="Effets spéciaux" ids={PYRO_TYPE_IDS} onAdd={addType} />
      {confirmKit && (
        <ConfirmDialog
          message="Remplacer les appareils actuels ?"
          confirmLabel="Remplacer"
          onCancel={() => setConfirmKit(null)}
          onConfirm={() => {
            projectStore.getState().applyKit(confirmKit)
            uiStore.getState().clearSelection()
            setConfirmKit(null)
          }}
        />
      )}
    </div>
  )
}

function TypeList({
  label,
  ids,
  onAdd
}: {
  label: string
  ids: FixtureTypeId[]
  onAdd(id: FixtureTypeId): void
}): React.JSX.Element {
  return (
    <ul className="pn-list" aria-label={label}>
      {ids.map((id) => (
        <li key={id}>
          <button type="button" className="pn-list-main" onClick={() => onAdd(id)}>
            <span>{FIXTURE_TYPES[id].label}</span>
            <span className="pn-dim"> · {hangs(id) ? 'au pont' : 'au sol'}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

const EFFECT_LIST = Object.values(EFFECTS)

function EffectsTab(): React.JSX.Element {
  return (
    <div className="pn-form">
      <p className="pn-hint">
        Glisse un effet sur une ligne de la timeline du même type (Intensité, Couleur…).
      </p>
      {PARAM_ORDER.map((param) => {
        const effects = EFFECT_LIST.filter((fx) => fx.param === param)
        if (effects.length === 0) return null
        return (
          <div key={param}>
            <h3 className="pn-heading">{PARAM_LABELS[param]}</h3>
            <ul className="pn-list">
              {effects.map((fx) => (
                <li
                  key={fx.id}
                  className="pn-effect"
                  data-param={param}
                  draggable
                  title="Glisser sur la timeline"
                  onDragStart={(e) => writeEffectDrag(e.dataTransfer, fx.id)}
                >
                  <span>{fx.label}</span>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}
