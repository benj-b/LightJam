import type { EffectId, ParamId } from '@core/model/types'
import { EFFECTS } from '@core/effects/registry'

/** Drag-and-drop type carrying an effect id (Library → timeline lane). */
export const EFFECT_MIME = 'application/x-lightjam-effect'

/**
 * Data is unreadable during dragover, only the types are: a second type names the effect's
 * param so a lane can accept or refuse the drop before it happens. Types are lowercased.
 */
const PARAM_MIME_PREFIX = 'application/x-lightjam-param-'

type DragData = Pick<DataTransfer, 'types' | 'getData'>

export function writeEffectDrag(dt: DataTransfer, id: EffectId): void {
  dt.setData(EFFECT_MIME, id)
  dt.setData(PARAM_MIME_PREFIX + EFFECTS[id].param.toLowerCase(), id)
  dt.effectAllowed = 'copy'
}

/** True while dragging an effect that drives `param`. */
export function effectDragMatches(dt: DragData | null, param: ParamId): boolean {
  if (!dt) return false
  const types = Array.from(dt.types ?? [])
  return types.includes(EFFECT_MIME) && types.includes(PARAM_MIME_PREFIX + param.toLowerCase())
}

/** Effect dropped on a lane of `param`, or null when absent or for another param. */
export function readEffectDrop(dt: DragData | null, param: ParamId): EffectId | null {
  if (!dt) return null
  const id = dt.getData(EFFECT_MIME)
  if (!Object.hasOwn(EFFECTS, id)) return null
  const fx = EFFECTS[id as EffectId]
  return fx.param === param ? fx.id : null
}
