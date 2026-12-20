import { useRef, useState } from 'react'
import { uiStore, useUiStore } from '../../store/uiStore'
import { Library, type LibraryTab } from '../panels/Library'
import { Inspector } from '../panels/Inspector'
import { StepRail } from '../panels/StepRail'
import { Timeline } from '../timeline/Timeline'
import { StageSlot } from './StageSlot'
import { ResizeHandle } from './ResizeHandle'

const TOOLS: { tab: LibraryTab; icon: string; label: string }[] = [
  { tab: 'lieu', icon: '▦', label: 'Lieu' },
  { tab: 'groupe', icon: '☺', label: 'Groupe' },
  { tab: 'appareils', icon: '◍', label: 'Appareils' },
  { tab: 'effets', icon: '✦', label: 'Effets' }
]

/** Drawer header height (also its height when hidden), in pixels. */
const DRAWER_HEAD = 32
const DRAWER_MIN = 140
/** Room kept above the drawer for the floating panels. */
const DRAWER_ROOM_ABOVE = 140

interface Props {
  onImportSong(): void
}

/** 3D first: the stage fills the tab, tools float over it, the timeline is a drawer. */
export function SceneTab({ onImportSong }: Props): React.JSX.Element {
  const [library, setLibrary] = useState<LibraryTab | null>(null)
  const hasSelection = useUiStore((s) => s.selection.length > 0)
  const drawer = useUiStore((s) => s.timelineDrawer)
  const rootRef = useRef<HTMLDivElement>(null)
  /** Height to go back to after « Agrandir » (null when not enlarged). */
  const [restoreHeight, setRestoreHeight] = useState<number | null>(null)

  const maxDrawer = (): number =>
    Math.max(DRAWER_MIN, (rootRef.current?.clientHeight ?? 0) - DRAWER_ROOM_ABOVE)
  const drawerHeight = drawer.open ? drawer.height : DRAWER_HEAD

  const toggleLarge = (): void => {
    const st = uiStore.getState()
    if (restoreHeight !== null) {
      st.setTimelineDrawer({ height: restoreHeight })
      setRestoreHeight(null)
    } else {
      setRestoreHeight(drawer.height)
      st.setTimelineDrawer({ height: maxDrawer() })
    }
  }

  return (
    <div
      ref={rootRef}
      className="scene-tab"
      style={{ '--drawer-h': `${drawerHeight}px` } as React.CSSProperties}
    >
      <StageSlot showCameraButtons editable className="scene-stage" />

      {/* Only the panels catch the pointer: the 3D view stays orbitable around them. */}
      <div className="scene-overlay">
        <div className="float scene-steps">
          <StepRail
            layout="row"
            onOpenLibrary={setLibrary}
            onImportSong={onImportSong}
            onShowProgram={() => uiStore.getState().setTab('programmation')}
          />
        </div>

        <div
          className="float scene-tools"
          role="toolbar"
          aria-label="Outils"
          aria-orientation="vertical"
        >
          {TOOLS.map((t) => (
            <button
              key={t.tab}
              type="button"
              className="scene-tool"
              aria-label={t.label}
              title={t.label}
              aria-pressed={library === t.tab}
              onClick={() => setLibrary((cur) => (cur === t.tab ? null : t.tab))}
            >
              {t.icon}
            </button>
          ))}
        </div>

        {library && (
          <div className="float scene-library">
            <Library tab={library} onTabChange={setLibrary} />
            <button
              type="button"
              className="float-close"
              aria-label="Fermer la bibliothèque"
              title="Fermer"
              onClick={() => setLibrary(null)}
            >
              ×
            </button>
          </div>
        )}

        {hasSelection && (
          <div className="float scene-inspector">
            <Inspector />
          </div>
        )}
      </div>

      <section
        className="float scene-drawer"
        aria-label="Timeline"
        style={{ height: drawerHeight }}
      >
        {drawer.open && (
          <ResizeHandle
            className="scene-drawer-resize"
            label="Redimensionner la timeline"
            min={DRAWER_MIN}
            getSize={() => uiStore.getState().timelineDrawer.height}
            getMax={maxDrawer}
            setSize={(height) => {
              setRestoreHeight(null)
              uiStore.getState().setTimelineDrawer({ height })
            }}
          />
        )}
        <div className="scene-drawer-head">
          <button
            type="button"
            className="tb-btn"
            aria-expanded={drawer.open}
            onClick={() => uiStore.getState().setTimelineDrawer({ open: !drawer.open })}
          >
            {drawer.open ? '▾ Masquer la timeline' : '▸ Afficher la timeline'}
          </button>
          <span className="tb-spacer" />
          {drawer.open && (
            <button type="button" className="tb-btn" onClick={toggleLarge}>
              {restoreHeight !== null ? 'Réduire' : 'Agrandir ⤢'}
            </button>
          )}
        </div>
        {/* Kept mounted when hidden: its keyboard shortcuts (Espace, Suppr) stay active. */}
        <div className="scene-drawer-body" hidden={!drawer.open}>
          <Timeline compact />
        </div>
      </section>
    </div>
  )
}
