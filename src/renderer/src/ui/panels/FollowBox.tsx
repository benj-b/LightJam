import type { Fixture } from '@core/model/types'
import { projectStore } from '../../store/projectStore'

/** Whether lights are aimed at the musicians by themselves. */
export function FollowBox({ fixtures }: { fixtures: Fixture[] }): React.JSX.Element {
  const on = fixtures.filter((f) => f.follow).length
  return (
    <label
      className="pn-check"
      title="Le chant d'abord, puis les autres. Les projecteurs fixes les suivent quand tu les déplaces."
    >
      <input
        type="checkbox"
        checked={on === fixtures.length}
        ref={(box) => {
          if (box) box.indeterminate = on > 0 && on < fixtures.length
        }}
        onChange={(e) =>
          projectStore.getState().followMusicians(
            fixtures.map((f) => f.id),
            e.target.checked
          )
        }
      />
      <span>Vise les musiciens</span>
    </label>
  )
}
