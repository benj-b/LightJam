import type { Id } from '@core/model/types'
import { ContextMenu } from './ContextMenu'
import { lightEntries } from './programLight'

/** Where a light of the stage was right-clicked. */
export interface LightMenuAt {
  id: Id
  x: number
  y: number
}

export function LightMenu({
  at,
  onClose
}: {
  at: LightMenuAt
  onClose(): void
}): React.JSX.Element {
  return <ContextMenu x={at.x} y={at.y} entries={lightEntries(at.id)} onClose={onClose} />
}
