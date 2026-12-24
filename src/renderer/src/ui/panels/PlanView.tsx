import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Beat, Fixture, Member } from '@core/model/types'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { moveSelection, type Move } from '../../store/moveSelection'
import { projectStore, useProjectStore } from '../../store/projectStore'
import { uiStore, useUiStore, type SelectionItem } from '../../store/uiStore'
import { startDrag } from '../timeline/context'
import { LightMenu, type LightMenuAt } from '../timeline/LightMenu'
import { INSTRUMENT_LABELS, memberTag } from './labels'
import { isAdditive, keys } from '../platform'
import { programTogether, selectedLights, selectForMenu } from '../timeline/programLight'
import { nextGroupName } from './placement'
import { clampToStage, snap5cm } from '@core/stage/placement'
import './panels.css'

/** Free space around the stage, in metres (the front side also holds the PUBLIC label). */
const SIDE_MARGIN = 1.5
const BACK_MARGIN = 1
const FRONT_MARGIN = 2.6
/** Scale assumed when the SVG cannot be measured (jsdom). */
const FALLBACK_PX_PER_M = 40
/** Radius of the dot of a light, in metres. */
const DOT = 0.22
const CHOOSE_TWO = 'Choisis au moins deux lumières : Maj+clic, ou un rectangle sur le plan'

interface Box {
  x: number
  y: number
  w: number
  h: number
}
/** Fixture colours refresh at most this often while playing. */
const PLAYING_REFRESH_MS = 100

/** Playhead beat, throttled to ~10 Hz during playback (immediate when scrubbing). */
function useThrottledPlayhead(): Beat {
  const [beat, setBeat] = useState(() => uiStore.getState().playheadBeat)
  useEffect(() => {
    let last = 0
    let timer: ReturnType<typeof setTimeout> | null = null
    const unsub = uiStore.subscribe((s, prev) => {
      if (s.playheadBeat === prev.playheadBeat && s.playing === prev.playing) return
      if (!s.playing) {
        if (timer) clearTimeout(timer)
        timer = null
        setBeat(s.playheadBeat)
        return
      }
      const now = performance.now()
      if (now - last >= PLAYING_REFRESH_MS) {
        last = now
        setBeat(s.playheadBeat)
      } else if (!timer) {
        timer = setTimeout(
          () => {
            timer = null
            last = performance.now()
            setBeat(uiStore.getState().playheadBeat)
          },
          PLAYING_REFRESH_MS - (now - last)
        )
      }
    })
    return () => {
      unsub()
      if (timer) clearTimeout(timer)
    }
  }, [])
  return beat
}

/** Top view of the stage to scale: fixtures as dots of their current colour, members as tags. */
export function PlanView(): React.JSX.Element {
  const project = useProjectStore((s) => s.project)
  const { stage, fixtures, members, groups } = project
  const selection = useUiStore((s) => s.selection)
  const beat = useThrottledPlayhead()
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<Move[]>([])
  /** Selection rectangle being drawn, in metres. */
  const [marquee, setMarquee] = useState<Box | null>(null)
  const [menu, setMenu] = useState<LightMenuAt | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])

  const box = {
    x: -stage.width / 2 - SIDE_MARGIN,
    y: -stage.depth - BACK_MARGIN,
    w: stage.width + 2 * SIDE_MARGIN,
    h: stage.depth + BACK_MARGIN + FRONT_MARGIN
  }

  const colours = useMemo(() => {
    const out = new Map<string, { fill: string; opacity: number }>()
    for (const f of fixtures) {
      const s = evaluateFixtureState(project, f.id, beat)
      const c = s.color
      out.set(f.id, {
        fill: `rgb(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)})`,
        opacity: 0.3 + 0.7 * Math.min(1, Math.max(0, s.intensity))
      })
    }
    return out
  }, [project, fixtures, beat])

  const isSelected = (kind: SelectionItem['kind'], id: string): boolean =>
    selection.some((s) => s.kind === kind && s.id === id)
  const selectedFixtures = selectedLights(project, selection)
  /** Selected by itself, or with its group. */
  const isRinged = (id: string): boolean =>
    isSelected('fixture', id) ||
    groups.some((g) => isSelected('group', g.id) && g.fixtureIds.includes(id))

  const pxPerMetre = (): number => {
    const r = svgRef.current?.getBoundingClientRect()
    if (r && r.width > 0 && r.height > 0) return Math.min(r.width / box.w, r.height / box.h)
    return FALLBACK_PX_PER_M
  }

  const press = (
    e: React.PointerEvent,
    kind: 'fixture' | 'member',
    item: Fixture | Member
  ): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const ui = uiStore.getState()
    const additive = isAdditive(e)
    const entry = { kind, id: item.id }
    const wasSelected = isSelected(kind, item.id)
    if (!wasSelected) ui.select([entry], additive)
    const scale = pxPerMetre()
    // Dragging keeps items on the stage (fixtures may also sit on the front truss); an item of
    // the selection takes the others along.
    const moved = (dx: number, dy: number): Move[] => {
      const { x, z } = item.position
      const to = clampToStage(kind, snap5cm(x + dx / scale), snap5cm(z + dy / scale), stage)
      return moveSelection(project, uiStore.getState().selection, entry, to.x - x, to.z - z)
    }
    startDrag(e, {
      move: (dx, dy) => setDrag(moved(dx, dy)),
      end: (dx, dy, didMove) => {
        setDrag([])
        if (didMove) projectStore.getState().moveItems(moved(dx, dy))
        // A plain click on an item of a multiple selection keeps only that item.
        else if (!additive) ui.select([entry])
        else if (wasSelected) ui.toggleSelected(entry)
      },
      cancel: () => setDrag([])
    })
  }

  /** A press in empty space: a click unselects, a drag draws a rectangle around lights. */
  const pressEmpty = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    const ui = uiStore.getState()
    const base = isAdditive(e) ? ui.selection : []
    if (!isAdditive(e)) ui.clearSelection()
    const r = e.currentTarget.getBoundingClientRect()
    const scale = pxPerMetre()
    // The drawing is centred in the panel.
    const x0 = (e.clientX - r.left - r.width / 2) / scale + box.x + box.w / 2
    const z0 = (e.clientY - r.top - r.height / 2) / scale + box.y + box.h / 2
    startDrag(e, {
      move: (dx, dy) => {
        const [x1, z1] = [x0 + dx / scale, z0 + dy / scale]
        const to = {
          x: Math.min(x0, x1),
          y: Math.min(z0, z1),
          w: Math.abs(x1 - x0),
          h: Math.abs(z1 - z0)
        }
        setMarquee(to)
        const inside = fixtures.filter(
          ({ position: { x, z } }) =>
            x > to.x - DOT && x < to.x + to.w + DOT && z > to.y - DOT && z < to.y + to.h + DOT
        )
        ui.select(base)
        ui.select(
          inside.map((f) => ({ kind: 'fixture', id: f.id })),
          true
        )
      },
      end: () => setMarquee(null),
      cancel: () => {
        setMarquee(null)
        ui.select(base)
      }
    })
  }

  /** SVG place of an item, where the drag has it for now. */
  const at = (kind: Move['kind'], { id, position }: Fixture | Member): string => {
    const p = drag.find((m) => m.kind === kind && m.id === id)?.position ?? position
    return `translate(${p.x} ${p.z})`
  }

  const groupSelection = (): void => {
    const st = projectStore.getState()
    const id = st.createGroup(nextGroupName(st.project.groups), selectedFixtures)
    uiStore.getState().select([{ kind: 'group', id }])
  }

  const gridLines: React.JSX.Element[] = []
  for (let x = Math.ceil(-stage.width / 2); x <= stage.width / 2; x++)
    gridLines.push(<line key={`x${x}`} x1={x} y1={-stage.depth} x2={x} y2={0} />)
  for (let z = -Math.floor(stage.depth); z < 0; z++)
    gridLines.push(<line key={`z${z}`} x1={-stage.width / 2} y1={z} x2={stage.width / 2} y2={z} />)

  return (
    <div className="pn pn-plan">
      <div className="pn-plan-toolbar">
        <button
          type="button"
          className="pn-button"
          disabled={selectedFixtures.length < 2 || !project.song}
          title={
            !project.song
              ? "Importe d'abord un morceau"
              : selectedFixtures.length < 2
                ? keys(CHOOSE_TWO)
                : 'Une seule ligne dans la timeline pour toutes ces lumières'
          }
          onClick={() => programTogether(selectedFixtures)}
        >
          Programmer ensemble
        </button>
        <button
          type="button"
          className="pn-button"
          disabled={selectedFixtures.length < 2}
          title={
            selectedFixtures.length < 2
              ? keys(CHOOSE_TWO)
              : 'Un groupe reçoit le même éclairage automatique'
          }
          onClick={groupSelection}
        >
          Grouper
        </button>
        <span className="pn-hint">
          {keys('Clic droit : programmer · Maj+clic ou un rectangle : en choisir plusieurs')}
        </span>
      </div>
      <svg
        ref={svgRef}
        className="pn-plan-svg"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Plan de la scène vu de dessus"
        onPointerDown={pressEmpty}
      >
        <rect
          className="pn-plan-stage"
          x={-stage.width / 2}
          y={-stage.depth}
          width={stage.width}
          height={stage.depth}
        />
        <g className="pn-plan-grid">{gridLines}</g>
        <line className="pn-plan-edge" x1={-stage.width / 2} y1={0} x2={stage.width / 2} y2={0} />
        <text className="pn-plan-public" x={0} y={FRONT_MARGIN - 0.6} textAnchor="middle">
          PUBLIC
        </text>

        {members.map((m) => {
          const selected = isSelected('member', m.id)
          return (
            <g
              key={m.id}
              data-member-id={m.id}
              className="pn-plan-member"
              transform={at('member', m)}
              onPointerDown={(e) => press(e, 'member', m)}
            >
              <title>{`${m.name} (${INSTRUMENT_LABELS[m.instrument]}${m.second ? ` + ${INSTRUMENT_LABELS[m.second.instrument]}` : ''}${m.sings && m.instrument !== 'chant' ? ', chante' : ''})`}</title>
              {selected && (
                <rect
                  className="pn-plan-ring"
                  x={-0.48}
                  y={-0.48}
                  width={0.96}
                  height={0.96}
                  rx={0.2}
                />
              )}
              <rect x={-0.35} y={-0.35} width={0.7} height={0.7} rx={0.14} />
              <text
                className="pn-plan-tag"
                y={0.11}
                textAnchor="middle"
                fontSize={m.second ? 0.22 : undefined}
              >
                {memberTag(m)}
              </text>
              {m.sings && m.instrument !== 'chant' && (
                <text className="pn-plan-sing" x={0.3} y={-0.2} textAnchor="middle">
                  ♪
                </text>
              )}
              <text className="pn-plan-name" y={0.7} textAnchor="middle">
                {m.name}
              </text>
            </g>
          )
        })}

        {fixtures.map((f) => {
          const c = colours.get(f.id)
          const selected = isRinged(f.id)
          return (
            <g
              key={f.id}
              data-fixture-id={f.id}
              className="pn-plan-fixture"
              data-mount={f.mount}
              transform={at('fixture', f)}
              onPointerDown={(e) => press(e, 'fixture', f)}
              onContextMenu={(e) => {
                e.preventDefault()
                selectForMenu(f.id)
                setMenu({ id: f.id, x: e.clientX, y: e.clientY })
              }}
            >
              <title>{f.name}</title>
              {selected && <circle className="pn-plan-ring" r={0.36} />}
              <circle className="pn-plan-dot-bg" r={DOT} />
              <circle r={DOT} fill={c?.fill} fillOpacity={c?.opacity} />
            </g>
          )
        })}
        {marquee && (
          <rect
            className="pn-plan-marquee"
            x={marquee.x}
            y={marquee.y}
            width={marquee.w}
            height={marquee.h}
          />
        )}
      </svg>
      {menu && <LightMenu at={menu} onClose={closeMenu} />}
    </div>
  )
}
