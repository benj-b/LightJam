import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Beat, Fixture, Member, Vec3 } from '@core/model/types'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { projectStore, useProjectStore } from '../../store/projectStore'
import { uiStore, useUiStore, type SelectionItem } from '../../store/uiStore'
import { startDrag } from '../timeline/context'
import { LightMenu, type LightMenuAt } from '../timeline/LightMenu'
import { INSTRUMENT_LABELS, memberTag } from './labels'
import { keys } from '../platform'
import { nextGroupName } from './placement'
import { clampToStage, snap5cm } from '@core/stage/placement'
import './panels.css'

/** Free space around the stage, in metres (the front side also holds the PUBLIC label). */
const SIDE_MARGIN = 1.5
const BACK_MARGIN = 1
const FRONT_MARGIN = 2.6
/** Scale assumed when the SVG cannot be measured (jsdom). */
const FALLBACK_PX_PER_M = 40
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

interface DragPreview {
  kind: 'fixture' | 'member'
  id: string
  dx: number
  dz: number
}

/** Top view of the stage to scale: fixtures as dots of their current colour, members as tags. */
export function PlanView(): React.JSX.Element {
  const project = useProjectStore((s) => s.project)
  const { stage, fixtures, members } = project
  const selection = useUiStore((s) => s.selection)
  const beat = useThrottledPlayhead()
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<DragPreview | null>(null)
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
  const selectedFixtures = selection
    .filter((s) => s.kind === 'fixture' && fixtures.some((f) => f.id === s.id))
    .map((s) => s.id)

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
    const additive = e.shiftKey
    const entry = { kind, id: item.id }
    if (additive) ui.select([entry], true)
    else if (!isSelected(kind, item.id)) ui.select([entry])
    const scale = pxPerMetre()
    // Dragging keeps items on the stage (fixtures may also sit on the front truss).
    const moved = (dx: number, dy: number): Vec3 => ({
      ...item.position,
      ...clampToStage(kind, snap5cm(item.position.x + dx / scale), snap5cm(item.position.z + dy / scale), stage)
    })
    startDrag(e, {
      move: (dx, dy) => {
        const p = moved(dx, dy)
        setDrag({ kind, id: item.id, dx: p.x - item.position.x, dz: p.z - item.position.z })
      },
      end: (dx, dy, didMove) => {
        setDrag(null)
        if (!didMove) {
          // A plain click on an item of a multiple selection keeps only that item.
          if (!additive) ui.select([entry])
          return
        }
        const position = moved(dx, dy)
        if (position.x === item.position.x && position.z === item.position.z) return
        const st = projectStore.getState()
        if (kind === 'fixture') st.updateFixture(item.id, { position })
        else st.updateMember(item.id, { position })
      },
      cancel: () => setDrag(null)
    })
  }

  const offset = (kind: DragPreview['kind'], id: string): { dx: number; dz: number } =>
    drag && drag.kind === kind && drag.id === id ? drag : { dx: 0, dz: 0 }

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
          disabled={selectedFixtures.length < 2}
          title={
            selectedFixtures.length < 2
              ? keys('Sélectionne au moins deux appareils (Maj+clic)')
              : undefined
          }
          onClick={groupSelection}
        >
          Grouper la sélection
        </button>
        <span className="pn-hint">{keys('Clic droit : programmer · Glisser : déplacer · Maj+clic : en choisir plusieurs')}</span>
      </div>
      <svg
        ref={svgRef}
        className="pn-plan-svg"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Plan de la scène vu de dessus"
        onPointerDown={(e) => {
          if (e.button === 0 && !e.shiftKey) uiStore.getState().clearSelection()
        }}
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
          const o = offset('member', m.id)
          const selected = isSelected('member', m.id)
          return (
            <g
              key={m.id}
              data-member-id={m.id}
              className="pn-plan-member"
              transform={`translate(${m.position.x + o.dx} ${m.position.z + o.dz})`}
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
          const o = offset('fixture', f.id)
          const c = colours.get(f.id)
          const selected = isSelected('fixture', f.id)
          return (
            <g
              key={f.id}
              data-fixture-id={f.id}
              className="pn-plan-fixture"
              data-mount={f.mount}
              transform={`translate(${f.position.x + o.dx} ${f.position.z + o.dz})`}
              onPointerDown={(e) => press(e, 'fixture', f)}
              onContextMenu={(e) => {
                e.preventDefault()
                uiStore.getState().select([{ kind: 'fixture', id: f.id }])
                setMenu({ id: f.id, x: e.clientX, y: e.clientY })
              }}
            >
              <title>{f.name}</title>
              {selected && <circle className="pn-plan-ring" r={0.36} />}
              <circle className="pn-plan-dot-bg" r={0.22} />
              <circle r={0.22} fill={c?.fill} fillOpacity={c?.opacity} />
            </g>
          )
        })}
      </svg>
      {menu && <LightMenu at={menu} onClose={closeMenu} />}
    </div>
  )
}
