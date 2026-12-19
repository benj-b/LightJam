import { useRef, useState } from 'react'
import { uiStore, useUiStore } from '../../store/uiStore'
import { Library, type LibraryTab } from '../panels/Library'
import { Inspector } from '../panels/Inspector'
import { Timeline } from '../timeline/Timeline'
import { StageSlot } from './StageSlot'
import { ResizeHandle } from './ResizeHandle'

const MIN_TIMELINE = 150
/** Height kept for the library / 3D / inspector row. */
const MIN_TOP = 180

/** Everything on one screen: library | 3D | inspector, and the timeline across the bottom. */
export function StudioTab(): React.JSX.Element {
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('lieu')
  const share = useUiStore((s) => s.studioTimelineShare)
  const rootRef = useRef<HTMLDivElement>(null)
  const height = (): number => rootRef.current?.clientHeight ?? 0

  return (
    <div
      ref={rootRef}
      className="studio-tab"
      style={{ gridTemplateRows: `minmax(0, 1fr) auto minmax(${MIN_TIMELINE}px, ${share * 100}%)` }}
    >
      <aside className="studio-library">
        <Library tab={libraryTab} onTabChange={setLibraryTab} />
      </aside>
      <StageSlot showCameraButtons className="studio-stage" />
      <aside className="studio-inspector">
        <Inspector />
      </aside>
      <ResizeHandle
        className="studio-resize"
        label="Redimensionner la timeline"
        min={MIN_TIMELINE}
        getSize={() => uiStore.getState().studioTimelineShare * height()}
        getMax={() => height() - MIN_TOP}
        setSize={(px) => {
          const h = height()
          if (h > 0) uiStore.getState().setStudioTimelineShare(px / h)
        }}
      />
      <div className="studio-timeline">
        <Timeline />
      </div>
    </div>
  )
}
