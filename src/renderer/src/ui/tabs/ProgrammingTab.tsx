import { useRef } from 'react'
import { uiStore, useUiStore } from '../../store/uiStore'
import { Inspector } from '../panels/Inspector'
import { PlanView } from '../panels/PlanView'
import { Timeline } from '../timeline/Timeline'
import { StageSlot } from './StageSlot'
import { ResizeHandle } from './ResizeHandle'

const MIN_TIMELINE = 150
/** Height kept for the plan / 3D row. */
const MIN_TOP = 180

/** Detailed programming: clickable plan, 3D preview and settings on top, a large timeline below. */
export function ProgrammingTab(): React.JSX.Element {
  const share = useUiStore((s) => s.programmingTimelineShare)
  const rootRef = useRef<HTMLDivElement>(null)
  const height = (): number => rootRef.current?.clientHeight ?? 0

  return (
    <div
      ref={rootRef}
      className="prog-tab"
      style={{ gridTemplateRows: `minmax(0, 1fr) auto minmax(${MIN_TIMELINE}px, ${share * 100}%)` }}
    >
      <div className="prog-plan">
        <PlanView />
      </div>
      <StageSlot compact showCameraButtons className="prog-stage">
        <button
          type="button"
          className="tb-btn stage-fullscreen"
          title="Voir la scène en plein écran (onglet Scène)"
          onClick={() => uiStore.getState().setTab('scene')}
        >
          ⤢ Plein écran
        </button>
      </StageSlot>
      <aside className="prog-inspector">
        <Inspector />
      </aside>
      <ResizeHandle
        className="prog-resize"
        label="Redimensionner la timeline"
        min={MIN_TIMELINE}
        getSize={() => uiStore.getState().programmingTimelineShare * height()}
        getMax={() => height() - MIN_TOP}
        setSize={(px) => {
          const h = height()
          if (h > 0) uiStore.getState().setProgrammingTimelineShare(px / h)
        }}
      />
      <div className="prog-timeline">
        <Timeline />
      </div>
    </div>
  )
}
