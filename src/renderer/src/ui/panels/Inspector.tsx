import { soloFixtures } from '@core/project/soloTracks'
import { useState } from 'react'
import type {
  Clip,
  CrowdMode,
  Fixture,
  FixtureGroup,
  FixtureRole,
  GenreId,
  Instrument,
  Keyframe,
  Member,
  MoodId,
  ParamId,
  Project,
  SecondInstrument,
  Section,
  SectionKind,
  Song,
  Track,
  Vec3
} from '@core/model/types'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { EFFECTS } from '@core/effects/registry'
import { isPyro, pyroClipSettings, type PyroKind } from '@core/effects/pyro'
import { MOODS } from '@core/analysis/mood'
import { autoMoods, moodColor, songMoods } from '@core/autoprog/moods'
import { GENRES } from '@core/autoprog/genres'
import { SECOND_INSTRUMENTS } from '@core/model/memberLook'
import { playedInstrument } from '@core/anim/playing'
import { CROWD_MODES, sectionScenes } from '@core/anim/crowdScenes'
import { SECTION_KINDS } from '@core/model/sectionKinds'
import { beatsPerBarAt, bpmAt, feltRatioAt } from '@core/time/beatGrid'
import { angleChanged, wrapAngle } from '@core/stage/placement'
import { autoSpot, NOBODY, sectionSpot } from '@core/autoprog/spots'
import { projectStore, useProjectStore } from '../../store/projectStore'
import { uiStore, useUiStore, type SelectionItem } from '../../store/uiStore'
import { PARAM_LABELS, trackFixtureIds } from '../timeline/params'
import { setSectionTempo, setSectionTempoLikeSong, type SectionTempoDeps } from '../timeline/sectionTempo'
import { retrackInWorker } from '../../audio/analyzeInWorker'
import {
  ColorField,
  ConfirmDialog,
  NumberField,
  SelectField,
  SliderField,
  TextField
} from './fields'
import { AutoEffects } from './AutoEffects'
import { FollowBox } from './FollowBox'
import { GroupLine } from './GroupLine'
import { formatNumber } from './format'
import { INSTRUMENT_LABELS, LIGHT_ROLES, MOUNT_LABELS, ROLE_LABELS } from './labels'
import { FixturesInspector } from './FixturesInspector'
import { MoodPicker } from '../MoodPicker'
import { MirrorButton } from './MirrorButton'
import { SectionColor } from './SectionColor'
import { SectionMoves } from './SectionMoves'
import { SpotLookFields } from './SpotLookFields'
import { differ, duplicateFixtures } from './shared'
import { MemberLookFields } from './MemberLookFields'
import { COLOR_LABELS, isRGB, programColors } from '../colorKeys'
import './panels.css'

type SecondChoice = SecondInstrument | 'aucun'

const entries = <K extends string>(labels: Record<K, string>): [K, string][] =>
  Object.entries(labels) as [K, string][]

/** Settings of the current selection, or of the song when nothing is selected. */
export function Inspector(): React.JSX.Element {
  const selection = useUiStore((s) => s.selection)
  const project = useProjectStore((s) => s.project)
  return (
    <section className="pn pn-inspector" aria-label="Inspecteur">
      <div className="pn-body">
        <InspectorBody project={project} selection={selection} />
      </div>
    </section>
  )
}

function InspectorBody({
  project,
  selection
}: {
  project: Project
  selection: SelectionItem[]
}): React.JSX.Element {
  // What an undo or a deletion took away is no longer selected.
  const fixtures = selection.flatMap((s) =>
    s.kind === 'fixture' ? project.fixtures.filter((f) => f.id === s.id) : []
  )
  const clips = selection.flatMap((s) => (s.kind === 'clip' ? (findClip(project, s.id) ?? []) : []))
  const others = selection.filter((s) => s.kind !== 'fixture' && s.kind !== 'clip')
  const ids = selection.map((s) => s.id).join()
  if (fixtures.length > 1 && clips.length + others.length === 0)
    return <FixturesInspector key={ids} fixtures={fixtures} />
  // Curve points picked along with blocks (rectangle) have no setting of their own.
  const points = others.filter((s) => s.kind === 'keyframe').length
  if (clips.length > (points > 0 ? 1 : 0) && fixtures.length + others.length === points)
    return <ClipsInspector key={ids} hits={clips} project={project} />
  if (fixtures.length + clips.length + others.length > 1) {
    return (
      <>
        <h2 className="pn-title">Sélection</h2>
        <p className="pn-hint">{selection.length} éléments sélectionnés.</p>
        <p className="pn-hint">
          Pour les régler ensemble, choisis seulement des projecteurs, ou seulement des blocs
          d&apos;effet.
        </p>
      </>
    )
  }
  const item = others[0] ?? selection.find((s) => s.id === fixtures[0]?.id)
  if (item) {
    // `key`: fields being edited start fresh when the selection changes.
    switch (item.kind) {
      case 'fixture': {
        const f = project.fixtures.find((x) => x.id === item.id)
        if (f) return <FixtureInspector key={f.id} fixture={f} />
        break
      }
      case 'group': {
        const g = project.groups.find((x) => x.id === item.id)
        if (g) return <GroupInspector key={g.id} group={g} fixtures={project.fixtures} />
        break
      }
      case 'member': {
        const m = project.members.find((x) => x.id === item.id)
        if (m) return <MemberInspector key={m.id} member={m} />
        break
      }
      case 'section': {
        const s = project.song?.sections.find((x) => x.id === item.id)
        if (s && project.song)
          return (
            <SectionInspector
              key={s.id}
              section={s}
              song={project.song}
              members={project.members}
            />
          )
        break
      }
      case 'keyframe': {
        const kf = findKeyframe(project, item.id)
        return (
          <div className="pn-form">
            <h2 className="pn-title">Point de contrôle</h2>
            <p className="pn-hint">
              Glisse-le dans la timeline pour changer son moment ou sa valeur.
            </p>
            {kf && isRGB(kf.value) && (
              <ColorField
                key={kf.id}
                label={COLOR_LABELS.color}
                value={kf.value}
                swatches={programColors(project)}
                onCommit={(value) => projectStore.getState().updateKeyframe(kf.id, { value })}
              />
            )}
          </div>
        )
      }
    }
  }
  return <SongInspector song={project.song} />
}

interface ClipHit {
  clip: Clip
  param: ParamId
  track: Track
}

function findClip(project: Project, id: string): ClipHit | null {
  for (const t of project.program.tracks)
    for (const lane of t.lanes) {
      const clip = lane.clips.find((c) => c.id === id)
      if (clip) return { clip, param: lane.param, track: t }
    }
  return null
}

function findKeyframe(project: Project, id: string): Keyframe | null {
  for (const t of project.program.tracks)
    for (const lane of t.lanes) {
      const kf = lane.keyframes.find((k) => k.id === id)
      if (kf) return kf
    }
  return null
}

/** Special-effect kinds a track drives (its fixture, or the members of its group). */
function pyroKinds(project: Project, track: Track): PyroKind[] {
  const kinds: PyroKind[] = []
  for (const id of trackFixtureIds(project, track)) {
    const f = project.fixtures.find((x) => x.id === id)
    if (f && isPyro(f.typeId) && !kinds.includes(f.typeId)) kinds.push(f.typeId)
  }
  return kinds
}

function PositionFields({
  position,
  onCommit
}: {
  position: Vec3
  onCommit(p: Vec3): void
}): React.JSX.Element {
  return (
    <>
      <NumberField
        label="Côté x (m)"
        value={position.x}
        min={-50}
        max={50}
        onCommit={(x) => onCommit({ ...position, x })}
      />
      <NumberField
        label="Hauteur y (m)"
        value={position.y}
        min={0}
        max={30}
        onCommit={(y) => onCommit({ ...position, y })}
      />
      <NumberField
        label="Profondeur z (m)"
        value={position.z}
        min={-50}
        max={50}
        onCommit={(z) => onCommit({ ...position, z })}
      />
      <p className="pn-hint">
        x : de gauche à droite vu du public · z : 0 au bord de la scène, négatif vers le fond.
      </p>
    </>
  )
}

function FixtureInspector({ fixture }: { fixture: Fixture }): React.JSX.Element {
  const update = (patch: Partial<Fixture>): void =>
    projectStore.getState().updateFixture(fixture.id, patch)
  return (
    <div className="pn-form">
      <h2 className="pn-title">Appareil</h2>
      <TextField label="Nom" value={fixture.name} onCommit={(name) => update({ name })} />
      <div className="pn-field">
        <span className="pn-label">Type</span>
        <span>{FIXTURE_TYPES[fixture.typeId].label}</span>
      </div>
      {isPyro(fixture.typeId) ? (
        // A special effect is only ever a special effect.
        <div className="pn-field">
          <span className="pn-label">Rôle</span>
          <span>{ROLE_LABELS.pyro}</span>
        </div>
      ) : (
        <SelectField<FixtureRole>
          label="Rôle"
          value={fixture.role}
          options={LIGHT_ROLES}
          onChange={(role) => update({ role })}
        />
      )}
      <h3 className="pn-heading">Position</h3>
      <PositionFields position={fixture.position} onCommit={(position) => update({ position })} />
      {/* Special effects shoot straight up: nothing to aim. */}
      {!isPyro(fixture.typeId) && (
        <>
          <h3 className="pn-heading">Orientation</h3>
          <FollowBox fixtures={[fixture]} />
          <NumberField
            label="Rotation (°)"
            value={fixture.aim.pan}
            min={-360}
            max={360}
            decimals={0}
            onCommit={(pan) => update({ aim: { ...fixture.aim, pan } })}
          />
          <NumberField
            label="Inclinaison (°)"
            value={fixture.aim.tilt}
            min={-90}
            max={90}
            decimals={0}
            onCommit={(tilt) => update({ aim: { ...fixture.aim, tilt } })}
          />
        </>
      )}
      {isPyro(fixture.typeId) ? (
        // Special effects stand on the floor, never on a truss.
        <div className="pn-field">
          <span className="pn-label">Accroche</span>
          <span>{MOUNT_LABELS.sol}</span>
        </div>
      ) : (
        <SelectField
          label="Accroche"
          value={fixture.mount}
          options={entries(MOUNT_LABELS)}
          onChange={(mount) => update({ mount })}
        />
      )}
      <h3 className="pn-heading">Adresse DMX</h3>
      <NumberField
        label="Univers"
        value={fixture.dmx.universe}
        min={1}
        max={64}
        integer
        onCommit={(universe) => update({ dmx: { ...fixture.dmx, universe } })}
      />
      <NumberField
        label="Adresse"
        value={fixture.dmx.address}
        min={1}
        max={512}
        integer
        onCommit={(address) => update({ dmx: { ...fixture.dmx, address } })}
      />
      <p className="pn-hint">Utilisé plus tard pour piloter les vrais appareils</p>
      <button
        type="button"
        className="pn-button"
        onClick={() => duplicateFixtures([fixture.id])}
      >
        Dupliquer l&apos;appareil
      </button>
      <MirrorButton fixtures={[fixture]} />
      <button
        type="button"
        className="pn-button pn-danger"
        onClick={() => {
          projectStore.getState().removeFixture(fixture.id)
          uiStore.getState().clearSelection()
        }}
      >
        Supprimer l&apos;appareil
      </button>
    </div>
  )
}

function GroupInspector({
  group,
  fixtures
}: {
  group: FixtureGroup
  fixtures: Fixture[]
}): React.JSX.Element {
  const names = group.fixtureIds
    .map((id) => fixtures.find((f) => f.id === id)?.name)
    .filter(Boolean)
  return (
    <div className="pn-form">
      <h2 className="pn-title">Groupe d&apos;appareils</h2>
      <TextField
        label="Nom"
        value={group.name}
        onCommit={(name) => projectStore.getState().updateGroup(group.id, { name })}
      />
      <h3 className="pn-heading">Appareils ({names.length})</h3>
      {names.length === 0 ? (
        <p className="pn-hint">Aucun appareil dans ce groupe.</p>
      ) : (
        <ul className="pn-list pn-plain-list">
          {names.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
      <GroupLine group={group} />
      <button
        type="button"
        className="pn-button"
        disabled={names.length === 0}
        title="Pour les régler, les déplacer ou les dupliquer ensemble"
        onClick={() =>
          uiStore.getState().select(group.fixtureIds.map((id) => ({ kind: 'fixture', id })))
        }
      >
        Sélectionner ses appareils
      </button>
      <button
        type="button"
        className="pn-button pn-danger"
        title="Les appareils restent sur scène"
        onClick={() => {
          projectStore.getState().removeGroup(group.id)
          uiStore.getState().clearSelection()
        }}
      >
        Supprimer le groupe
      </button>
    </div>
  )
}

function MemberInspector({ member }: { member: Member }): React.JSX.Element {
  const update = (patch: Partial<Member>): void =>
    projectStore.getState().updateMember(member.id, patch)
  return (
    <div className="pn-form">
      <h2 className="pn-title">Membre du groupe</h2>
      <TextField label="Nom" value={member.name} onCommit={(name) => update({ name })} />
      <SelectField<Instrument>
        label="Instrument"
        value={member.instrument}
        options={entries(INSTRUMENT_LABELS)}
        onChange={(instrument) => update({ instrument })}
      />
      {member.instrument !== 'chant' && (
        <label className="pn-check">
          <input
            type="checkbox"
            checked={member.sings}
            onChange={(e) => update({ sings: e.target.checked })}
          />
          <span>Chante aussi</span>
        </label>
      )}
      <SelectField<SecondChoice>
        label="Second instrument"
        value={member.second?.instrument ?? 'aucun'}
        options={[
          ['aucun', 'Aucun'],
          ...SECOND_INSTRUMENTS.filter((i) => i !== member.instrument).map(
            (i): [SecondChoice, string] => [i, INSTRUMENT_LABELS[i]]
          )
        ]}
        onChange={(v) =>
          update({
            // A new second instrument is played in no section; changing it keeps the sections.
            second:
              v === 'aucun'
                ? null
                : {
                    instrument: v,
                    side: member.second?.side ?? 'gauche',
                    sections: member.second?.sections ?? []
                  }
          })
        }
      />
      {member.second && (
        <SelectField<'gauche' | 'droite'>
          label="Côté"
          value={member.second.side}
          options={[
            ['gauche', 'Gauche'],
            ['droite', 'Droite']
          ]}
          onChange={(side) => {
            if (side !== member.second!.side) update({ second: { ...member.second!, side } })
          }}
        />
      )}
      <MemberLookFields member={member} />
      <h3 className="pn-heading">Position</h3>
      <PositionFields position={member.position} onCommit={(position) => update({ position })} />
      <h3 className="pn-heading">Orientation</h3>
      <NumberField
        label="Orientation (°)"
        value={(member.rotationY * 180) / Math.PI}
        min={-180}
        max={180}
        decimals={0}
        onCommit={(deg) => {
          const next = wrapAngle((deg * Math.PI) / 180)
          // The knob and the wheel give angles 1 ulp off the typed ones: that is no change.
          if (!angleChanged(next, member.rotationY)) return
          update({ rotationY: next })
        }}
      />
      <p className="pn-hint">0 = face au public · 90 = regarde vers la droite vue du public.</p>
      <button
        type="button"
        className="pn-button pn-danger"
        onClick={() => {
          projectStore.getState().removeMember(member.id)
          uiStore.getState().clearSelection()
        }}
      >
        Retirer de la scène
      </button>
    </div>
  )
}

interface SliderSpec {
  label: string
  min: number
  max: number
  step: number
  format(v: number): string
}

const percent = (v: number): string => `${Math.round(v * 100)} %`
const degrees = (v: number): string => `${Math.round(v)}°`
const bars = (v: number): string => `${formatNumber(v)} mesure${v > 1 ? 's' : ''}`

/** Sliders for the numeric clip settings we know; other numbers get a plain number field. */
const SLIDERS: Record<string, SliderSpec> = {
  level: { label: 'Niveau', min: 0, max: 1, step: 0.01, format: percent },
  from: { label: 'Départ', min: 0, max: 1, step: 0.01, format: percent },
  to: { label: 'Arrivée', min: 0, max: 1, step: 0.01, format: percent },
  depth: { label: 'Profondeur', min: 0, max: 1, step: 0.01, format: percent },
  spread: { label: 'Décalage entre appareils', min: 0, max: 1, step: 0.01, format: percent },
  amplitude: { label: 'Amplitude', min: 0, max: 90, step: 1, format: degrees },
  pan: { label: 'Gauche / droite', min: -180, max: 180, step: 1, format: degrees },
  tilt: { label: 'Haut / bas', min: -90, max: 90, step: 1, format: degrees },
  barsPerTurn: { label: 'Mesures par tour', min: 0.25, max: 8, step: 0.25, format: bars },
  barsPerSweep: { label: 'Mesures par balayage', min: 0.25, max: 8, step: 0.25, format: bars },
  barsPerCycle: { label: 'Mesures par cycle', min: 0.25, max: 8, step: 0.25, format: bars },
  fond: { label: 'Niveau de fond', min: 0, max: 1, step: 0.01, format: percent },
  density: { label: 'Densité', min: 0, max: 1, step: 0.01, format: percent },
  bars: { label: 'Mesures par croisement', min: 0.25, max: 8, step: 0.25, format: bars },
  hz: { label: 'Fréquence', min: 0, max: 25, step: 0.5, format: (v) => `${formatNumber(v, 1)} Hz` },
  hauteur: { label: 'Hauteur', min: 1, max: 4, step: 0.5, format: (v) => `${formatNumber(v, 1)} m` },
  beatsPerStep: {
    label: 'Temps par pas',
    min: 0.25,
    max: 4,
    step: 0.25,
    format: (v) => `${formatNumber(v)} temps`
  }
}

const ENUMS: Record<string, { label: string; options: [string, string][] }> = {
  direction: {
    label: 'Sens',
    options: [
      ['g-d', 'Gauche → droite'],
      ['d-g', 'Droite → gauche']
    ]
  },
  couleurs: {
    label: 'Couleurs',
    options: [
      ['morceau', 'Couleur du morceau'],
      ['multi', 'Multicolore']
    ]
  },
  nombre: {
    label: 'Nombre de couleurs',
    options: [
      ['2', '2 couleurs'],
      ['3', '3 couleurs']
    ]
  },
  mode: {
    label: 'Tir',
    options: [
      ['ensemble', 'Ensemble'],
      ['alternance', 'En alternance']
    ]
  }
}

/**
 * Settings of the selected clips. Several clips: the settings their effects have in common, each
 * with the common value or « Différents »; a change goes to all of them, in one undo step.
 */
function ClipsInspector({
  hits,
  project
}: {
  hits: ClipHit[]
  project: Project
}): React.JSX.Element {
  const clips = hits.map((h) => h.clip)
  const single = clips.length === 1
  if (clips.some((c) => !Object.prototype.hasOwnProperty.call(EFFECTS, c.effectId))) {
    return (
      <div className="pn-form">
        <h2 className="pn-title">Effet inconnu</h2>
        <p className="pn-hint">
          {single ? 'Ce clip utilise' : 'Un de ces clips utilise'} un effet que cette version ne
          connaît pas.
        </p>
      </div>
    )
  }
  const effects = clips.map((c) => EFFECTS[c.effectId])
  const [fx] = effects
  const sameEffect = !differ(clips.map((c) => c.effectId))
  const swatches = programColors(project)
  // « Tir »: only the settings of the special effects its track drives, the height in their range.
  const tir =
    sameEffect && clips[0].effectId === 'tir'
      ? pyroClipSettings([...new Set(hits.flatMap((h) => pyroKinds(project, h.track)))])
      : null
  const keys = (tir ? tir.keys : Object.keys(fx.defaults)).filter((k) =>
    effects.every((e) => k in e.defaults && typeof e.defaults[k] === typeof fx.defaults[k])
  )
  const valuesOf = (key: string): Clip['params'][string][] =>
    clips.map((c, i) => c.params[key] ?? effects[i].defaults[key])
  // « Troisième couleur » is only used with three colours.
  const visible = keys.filter(
    (k) => !(k === 'color3' && valuesOf('nombre').every((nombre) => nombre === '2'))
  )
  const set = (key: string, value: Clip['params'][string]): void =>
    projectStore.getState().setClipsParam(
      clips.map((c) => c.id),
      key,
      value
    )

  return (
    <div className="pn-form">
      <h2 className="pn-title">
        {single
          ? `Effet : ${fx.label}`
          : sameEffect
            ? `${clips.length} blocs : ${fx.label}`
            : `${clips.length} blocs`}
      </h2>
      {!differ(hits.map((h) => h.param)) && (
        <p className="pn-dim">Ligne : {PARAM_LABELS[hits[0].param]}</p>
      )}
      {!single && keys.length > 0 && (
        <p className="pn-hint">
          {sameEffect
            ? "Ce que tu changes ici s'applique à tous."
            : "Voici les réglages que ces effets ont en commun. Ce que tu changes ici s'applique à tous."}
        </p>
      )}
      {keys.length === 0 && (
        <p className="pn-hint">
          {sameEffect
            ? "Cet effet n'a pas de réglage."
            : "Ces effets n'ont aucun réglage en commun."}
        </p>
      )}
      {visible.map((key) => {
        const def = fx.defaults[key]
        const values = valuesOf(key)
        const mixed = differ(values)
        const [value] = values
        if (typeof def === 'number') {
          let n = typeof value === 'number' ? value : def
          let spec: SliderSpec | undefined = SLIDERS[key]
          if (spec && key === 'hauteur' && tir?.height) {
            // Show the height the shot fires at (clamped to the kinds' range).
            spec = { ...spec, ...tir.height }
            n = Math.min(spec.max, Math.max(spec.min, n))
          }
          if (spec)
            return (
              <SliderField
                key={key}
                param={key}
                label={spec.label}
                value={n}
                mixed={mixed}
                min={spec.min}
                max={spec.max}
                step={spec.step}
                format={spec.format}
                onCommit={(v) => set(key, v)}
              />
            )
          return (
            <NumberField
              key={key}
              label={key}
              value={n}
              mixed={mixed}
              onCommit={(v) => set(key, v)}
            />
          )
        }
        if (isRGB(def)) {
          return (
            <ColorField
              key={key}
              param={key}
              label={COLOR_LABELS[key] ?? key}
              value={isRGB(value) ? value : def}
              mixed={mixed}
              swatches={swatches}
              onCommit={(v) => set(key, v)}
            />
          )
        }
        const text = typeof value === 'string' ? value : def
        const en =
          key === 'membre'
            ? {
                label: 'Musicien',
                options: [
                  ['', 'Le chant'],
                  ...project.members.map((m) => [m.id, m.name])
                ] as [string, string][]
              }
            : ENUMS[key]
        if (en)
          return (
            <SelectField
              key={key}
              param={key}
              label={en.label}
              value={text}
              mixed={mixed}
              options={en.options}
              onChange={(v) => set(key, v)}
            />
          )
        return <TextField key={key} label={key} value={text} onCommit={(v) => set(key, v)} />
      })}
    </div>
  )
}

const DENOMINATORS: [string, string][] = [
  ['2', '2 (blanche)'],
  ['4', '4 (noire)'],
  ['8', '8 (croche)']
]

function SectionInspector({
  section,
  song,
  members
}: {
  section: Section
  song: Song
  members: Member[]
}): React.JSX.Element {
  const st = (): ReturnType<typeof projectStore.getState> => projectStore.getState()
  /** What changed since this section was selected and its lights not regenerated. */
  const [changed, setChanged] = useState<
    'Type modifié' | 'Ambiance modifiée' | 'Spots modifiés' | 'Déplacement modifié' | null
  >(null)
  const auto = autoSpot(section, members)
  const at = Math.max(0, Math.round(section.start))
  const beats = beatsPerBarAt(song.grid, at)
  const meter = song.grid.meters.filter((m) => m.atBeat <= at).pop() ?? song.grid.meters[0]
  const denominator = meter?.denominator ?? 4
  return (
    <div className="pn-form">
      <h2 className="pn-title">Section</h2>
      <TextField
        label="Nom"
        value={section.name}
        onCommit={(name) => st().renameSection(section.id, name)}
      />
      <label className="pn-check">
        <input
          type="checkbox"
          checked={section.free}
          onChange={(e) => st().setSectionFree(section.id, e.target.checked)}
        />
        Sans tempo
      </label>
      <p className="pn-hint">
        Sans tempo : les effets ne suivent plus les temps dans cette section.
      </p>
      <SelectField<SectionKind>
        label="Type de partie"
        value={section.kind}
        options={SECTION_KINDS.map((k) => [k.id, k.label] as [SectionKind, string])}
        onChange={(kind) => {
          if (kind === section.kind) return
          st().setSectionKind(section.id, kind)
          setChanged('Type modifié')
        }}
      />
      <SelectField<MoodId | 'auto'>
        label="Ambiance"
        value={section.mood ?? 'auto'}
        options={[
          ['auto', `Automatique (${MOODS[autoMoods(song)[section.id]].label})`],
          ...Object.values(MOODS).map((m) => [m.id, m.label] as [MoodId, string])
        ]}
        onChange={(v) => {
          st().setSectionMood(section.id, v === 'auto' ? null : v)
          setChanged('Ambiance modifiée')
        }}
      />
      {members.length > 0 && (
        <SelectField
          label={section.kind === 'solo' ? 'Qui fait le solo ?' : 'Spots sur'}
          value={
            section.spot === NOBODY || members.some((m) => m.id === section.spot)
              ? section.spot!
              : 'auto'
          }
          options={[
            ['auto', `Automatique (${auto?.name ?? 'personne'})`],
            ...members.map((m): [string, string] => [m.id, m.name]),
            [NOBODY, 'Personne']
          ]}
          onChange={(v) => {
            st().setSectionSpot(section.id, v === 'auto' ? null : v)
            setChanged('Spots modifiés')
          }}
        />
      )}
      {sectionSpot(section, members) && (
        <SpotLookFields
          section={section}
          song={song}
          onChange={() => setChanged('Spots modifiés')}
        />
      )}
      {changed && (
        <p className="pn-hint">
          {changed} : régénérer l&apos;éclairage de cette section ?
        </p>
      )}
      <button
        type="button"
        className="pn-button"
        onClick={() => {
          st().regenerateSection(section.id)
          setChanged(null)
        }}
      >
        Régénérer cette section
      </button>
      <SectionColor section={section} sections={song.sections} />
      <SectionCrowdRow section={section} song={song} />
      <SectionMoves
        section={section}
        song={song}
        members={members}
        onLightsChange={() => setChanged('Déplacement modifié')}
      />
      <SectionPlaysRows section={section} members={members} />
      {!section.free && <SectionTempoRow section={section} song={song} />}
      <h3 className="pn-heading">Métrique</h3>
      <NumberField
        label="Temps par mesure"
        value={beats}
        min={1}
        max={15}
        integer
        onCommit={(n) => st().setMeter(at, n, denominator)}
      />
      <SelectField
        label="Unité de temps"
        value={String(denominator)}
        options={DENOMINATORS}
        onChange={(d) => st().setMeter(at, beats, Number(d) as 2 | 4 | 8)}
      />
      <p className="pn-hint">S&apos;applique à partir du début de cette section.</p>
    </div>
  )
}

/** « Foule » in a section: automatic (its result in brackets), or a chosen behaviour. */
function SectionCrowdRow({ section, song }: { section: Section; song: Song }): React.JSX.Element {
  const enabled = useProjectStore((s) => s.project.stage.crowdEnabled)
  const scene = sectionScenes(song)[section.id]
  const auto = scene?.auto ?? 'danse'
  const autoLabel = CROWD_MODES.find((m) => m.id === auto)?.label
  return (
    <>
      <SelectField<CrowdMode | 'auto'>
        label="Foule"
        value={section.crowd ?? 'auto'}
        options={[
          ['auto', `Automatique (${autoLabel})`],
          ...CROWD_MODES.map((m) => [m.id, m.label] as [CrowdMode, string])
        ]}
        onChange={(v) =>
          projectStore.getState().setSectionCrowd(section.id, v === 'auto' ? null : v)
        }
      />
      {section.crowd === 'wall-of-death' && scene?.crowd !== 'wall-of-death' && (
        <p className="pn-hint">
          Pas assez de temps avant cette partie pour ouvrir la foule : ce sera un mosh pit.
        </p>
      )}
      {!enabled && <p className="pn-hint">La foule est masquée (bibliothèque, onglet Lieu).</p>}
    </>
  )
}

/** « Joue » in a section: main or second instrument, for each member who has a second one. */
function SectionPlaysRows({
  section,
  members
}: {
  section: Section
  members: Member[]
}): React.JSX.Element | null {
  const players = members.filter((m) => m.second !== null)
  if (players.length === 0) return null
  return (
    <>
      <h3 className="pn-heading">Musiciens</h3>
      {players.map((m) => {
        const second = m.second!
        const plays = playedInstrument(m, section.id)
        return (
          <div key={m.id} role="group" aria-label={m.name} className="pn-form">
            <span className="pn-dim">{m.name}</span>
            <SelectField<Instrument>
              label="Joue"
              value={plays}
              options={[
                [m.instrument, INSTRUMENT_LABELS[m.instrument]],
                [second.instrument, INSTRUMENT_LABELS[second.instrument]]
              ]}
              onChange={(v) =>
                projectStore
                  .getState()
                  .setMemberPlaysSecond(m.id, section.id, v === second.instrument)
              }
            />
          </div>
        )
      })}
    </>
  )
}

const SECTION_TEMPO_DEPS: SectionTempoDeps = { store: projectStore, retrack: retrackInWorker }

/** Tempo of a section: editable, defaulting to the song's; x0.5 / x2 are felt tempos. */
function SectionTempoRow({ section, song }: { section: Section; song: Song }): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const at = Math.max(0, section.start)
  const shown = Math.round(bpmAt(song.grid, at))
  const felt = feltRatioAt(song.grid, at) !== 1
  const run = (job: Promise<void>): void => {
    setBusy(true)
    setError(null)
    job
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Recalage impossible'))
      .finally(() => setBusy(false))
  }
  const apply = (bpm: number): void => run(setSectionTempo(section.id, bpm, SECTION_TEMPO_DEPS))
  return (
    <>
      <h3 className="pn-heading">Tempo</h3>
      <NumberField
        label="Tempo (BPM)"
        value={shown}
        min={30}
        max={300}
        decimals={0}
        disabled={busy}
        onCommit={apply}
      />
      {busy && <p className="pn-hint">Recalage…</p>}
      {!busy && felt && <p className="pn-hint">ressenti</p>}
      {error && <p className="pn-hint" role="alert">{error}</p>}
      <div className="pn-actions">
        <button type="button" className="pn-button" disabled={busy} onClick={() => apply(shown * 2)}>×2</button>
        <button type="button" className="pn-button" disabled={busy} onClick={() => apply(shown / 2)}>÷2</button>
        <button
          type="button"
          className="pn-button"
          disabled={busy}
          onClick={() => run(setSectionTempoLikeSong(section.id, SECTION_TEMPO_DEPS))}
        >
          Même tempo que le morceau
        </button>
      </div>
    </>
  )
}

function SongInspector({ song }: { song: Song | null }): React.JSX.Element {
  const [confirming, setConfirming] = useState<'regenerate' | 'variant' | null>(null)
  if (!song) {
    return (
      <>
        <h2 className="pn-title">Morceau</h2>
        <p className="pn-hint">Aucun morceau : importe un fichier audio pour commencer.</p>
      </>
    )
  }
  const st = projectStore.getState
  return (
    <div className="pn-form">
      <h2 className="pn-title">Morceau</h2>
      <TextField
        label="Titre"
        value={song.title}
        onCommit={(title) => st().updateSong({ title })}
      />
      <TextField
        label="Artiste"
        value={song.artist ?? ''}
        allowEmpty
        onCommit={(artist) => st().updateSong({ artist: artist === '' ? null : artist })}
      />
      <MoodPicker
        moods={songMoods(song)}
        onChange={(moods) => st().setMoods(moods)}
        colorOf={(m) => moodColor(song, m)}
      />
      <p className="pn-hint">
        L&apos;ambiance choisit les couleurs et les effets quand on régénère l&apos;éclairage.
      </p>
      <SelectField<GenreId>
        label="Genre"
        value={song.genre}
        options={GENRES.map((g) => [g.id, g.label] as [GenreId, string])}
        onChange={(genre) => st().updateSong({ genre })}
      />
      <ColorField
        label="Couleur principale"
        value={song.mainColor}
        onCommit={(rgb) => st().setMainColor(rgb)}
      />
      {song.mainColorCustom && (
        <>
          <p className="pn-hint">personnalisée</p>
          <button type="button" className="pn-button" onClick={() => st().setMainColor(null)}>
            Revenir à la couleur proposée
          </button>
        </>
      )}
      <AutoEffects />
      <button type="button" className="pn-button" onClick={() => setConfirming('regenerate')}>
        Régénérer l&apos;éclairage
      </button>
      <button type="button" className="pn-button" onClick={() => setConfirming('variant')}>
        Autre variante
      </button>
      {confirming !== null && (
        <ConfirmDialog
          message={
            soloFixtures(st().project).size > 0
              ? 'Remplacer toute la programmation actuelle ? Les projecteurs en solo gardent la leur.'
              : 'Remplacer toute la programmation actuelle ?'
          }
          confirmLabel="Remplacer"
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            const variant = confirming === 'variant'
            setConfirming(null)
            // A new seed and the regeneration are one undo entry.
            st().batch(() => {
              if (variant) st().newProgramSeed()
              st().regenerateProgram()
            })
            uiStore.getState().clearSelection()
          }}
        />
      )}
    </div>
  )
}
