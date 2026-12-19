import { uiStore } from '../../store/uiStore'
import { PlanView } from '../panels/PlanView'
import { Timeline } from '../timeline/Timeline'
import { StageSlot } from './StageSlot'

/** Detailed programming: clickable plan and 3D preview on top, a large timeline below. */
export function ProgrammingTab(): React.JSX.Element {
  return (
    <div className="prog-tab">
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
      <div className="prog-timeline">
        <Timeline />
      </div>
    </div>
  )
}
