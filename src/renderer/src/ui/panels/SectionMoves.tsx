import { useRef, useState } from 'react'
import type { Member, Section, SectionPlace, Song } from '@core/model/types'
import { sectionSpot } from '@core/autoprog/spots'
import { autoPlace, placeAt, placeIn, placesIn } from '@core/stage/moves'
import { projectStore, useProjectStore } from '../../store/projectStore'
import { startDrag } from '../timeline/context'
import { SelectField } from './fields'
import { memberTag } from './labels'

const LABELS = {
  place: 'Sa place',
  devant: 'Devant de la scène',
  dehors: 'Hors de la scène'
} as const
const POINT = 'point'

/** Shown around the stage, in metres: who is off it stands there. */
const SIDE = 1.4
const BACK = 0.5
const FRONT = 1
/** Scale assumed when the SVG cannot be measured (jsdom). */
const FALLBACK_PX_PER_M = 20
/** Dropped this near their own place, they are back at it. */
const HOME = 0.35

/**
 * Where each musician goes in a section: a list for the usual places, and a small plan where they
 * are dragged anywhere, or off the stage. Their own place, set for the whole song, does not move.
 */
export function SectionMoves({
  section,
  song,
  members,
  onLightsChange
}: {
  section: Section
  song: Song
  members: Member[]
  /** The lights of the section were made for another place. */
  onLightsChange(): void
}): React.JSX.Element | null {
  const stage = useProjectStore((s) => s.project.stage)
  const fixtures = useProjectStore((s) => s.project.fixtures)
  const svg = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ id: string; x: number; z: number } | null>(null)
  if (members.length === 0) return null
  const scene = { song, stage, members, fixtures }
  const places = placesIn(scene, section)

  const send = (m: Member, place: SectionPlace | null): void => {
    const spotted = sectionSpot(section, members)
    const was = placeIn(scene, section, m)
    projectStore.getState().setSectionMove(section.id, m.id, place)
    const { project } = projectStore.getState()
    const after = project.song?.sections.find((s) => s.id === section.id)
    if (!after) return
    const now = placeIn(project, after, m)
    // The spots follow by themselves; without any, other lights have to be chosen.
    const hasSpots = fixtures.some((f) => f.role === 'mobile-spot')
    const matters =
      sectionSpot(after, members) !== spotted ||
      (spotted === m && !hasSpots && (now === 'place') !== (was === 'place'))
    if (matters) onLightsChange()
  }

  const press = (e: React.PointerEvent, m: Member): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const w = stage.width + 2 * SIDE
    const width = svg.current?.getBoundingClientRect().width ?? 0
    const scale = width > 0 ? width / w : FALLBACK_PX_PER_M
    const { x, z } = shownAt(m)
    const to = (dx: number, dy: number): { x: number; z: number } => ({
      x: Math.min(w / 2, Math.max(-w / 2, x + dx / scale)),
      z: Math.min(FRONT, Math.max(-stage.depth - BACK, z + dy / scale))
    })
    startDrag(e, {
      move: (dx, dy) => setDrag({ id: m.id, ...to(dx, dy) }),
      end: (dx, dy, didMove) => {
        setDrag(null)
        if (!didMove) return
        const p = to(dx, dy)
        const home = Math.hypot(p.x - m.position.x, p.z - m.position.z) < HOME
        send(m, home ? 'place' : placeAt(p.x, p.z, stage))
      },
      cancel: () => setDrag(null)
    })
  }

  const shownAt = (m: Member): { x: number; z: number } => {
    if (drag?.id === m.id) return drag
    const p = places.get(m.id)!
    if (p.place !== 'dehors') return p
    // Beside the stage, one below the other on each side.
    const out = members.filter(
      (o) =>
        places.get(o.id)!.place === 'dehors' && Math.sign(places.get(o.id)!.x) === Math.sign(p.x)
    )
    const row = out.indexOf(m) - (out.length - 1) / 2
    return { x: Math.sign(p.x) * (stage.width / 2 + SIDE / 2), z: -stage.depth / 2 + row * 0.9 }
  }

  return (
    <div role="group" aria-label="Déplacements" className="pn-form">
      <h3 className="pn-heading">Déplacements</h3>
      <svg
        ref={svg}
        className="pn-moves"
        viewBox={`${-stage.width / 2 - SIDE} ${-stage.depth - BACK} ${stage.width + 2 * SIDE} ${stage.depth + BACK + FRONT}`}
        role="img"
        aria-label="Où sont les musiciens dans cette section"
      >
        <rect
          className="pn-plan-stage"
          x={-stage.width / 2}
          y={-stage.depth}
          width={stage.width}
          height={stage.depth}
        />
        <line className="pn-plan-edge" x1={-stage.width / 2} y1={0} x2={stage.width / 2} y2={0} />
        <text className="pn-moves-public" x={0} y={0.75} textAnchor="middle">
          PUBLIC
        </text>
        {members.map((m) => {
          const { x, z } = shownAt(m)
          const { position: home } = m
          if (Math.hypot(x - home.x, z - home.z) < 0.05) return null
          return (
            <g key={m.id} className="pn-moves-home">
              <circle cx={home.x} cy={home.z} r={0.3} />
              <line x1={home.x} y1={home.z} x2={x} y2={z} />
            </g>
          )
        })}
        {members.map((m) => {
          const { x, z } = shownAt(m)
          return (
            <g
              key={m.id}
              data-move-id={m.id}
              data-away={places.get(m.id)!.place !== 'place' || undefined}
              className="pn-plan-member"
              transform={`translate(${x} ${z})`}
              onPointerDown={(e) => press(e, m)}
            >
              <title>{m.name}</title>
              <rect x={-0.4} y={-0.4} width={0.8} height={0.8} rx={0.16} />
              <text className="pn-plan-tag" y={0.13} textAnchor="middle" fontSize={0.36}>
                {memberTag(m)}
              </text>
            </g>
          )
        })}
      </svg>
      {members.map((m) => {
        const chosen = section.moves?.[m.id]
        return (
          <SelectField
            key={m.id}
            label={m.name}
            value={chosen === undefined ? 'auto' : typeof chosen === 'string' ? chosen : POINT}
            options={[
              ['auto', `Automatique (${LABELS[autoPlace(scene, section, m)]})`],
              ...Object.entries(LABELS),
              ...(typeof chosen === 'object' ? [[POINT, 'Endroit précis'] as [string, string]] : [])
            ]}
            onChange={(v) => {
              if (v !== POINT) send(m, v === 'auto' ? null : (v as keyof typeof LABELS))
            }}
          />
        )
      })}
      <p className="pn-hint">
        Glisse un musicien sur le petit plan pour l&apos;envoyer ailleurs pendant cette section. Il
        y va en marchant, et les projecteurs mobiles le suivent.
      </p>
    </div>
  )
}
