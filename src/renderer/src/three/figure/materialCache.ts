import * as THREE from 'three'
import type { MemberLook } from '@core/model/types'
import { HAIR_COLORS, SKIN_COLORS } from '@core/model/memberLook'

export interface MaterialOptions {
  /** Flat shading (stylised low-poly faces). Default false. */
  flat?: boolean
  /** Metalness, default 0. */
  metal?: number
  /** Roughness, default 0.7. */
  rough?: number
  /** Draw both faces (open shells such as hair). Default false. */
  double?: boolean
}

const cache = new Map<string, THREE.MeshStandardMaterial>()

/**
 * One shared material per colour and options: figures never create materials while rendering,
 * so re-renders and many members cost no GPU program or upload. Never disposed (a handful of
 * palette colours).
 */
export function standardMaterial(
  color: string,
  opts: MaterialOptions = {}
): THREE.MeshStandardMaterial {
  const flat = opts.flat ?? false
  const metal = opts.metal ?? 0
  const rough = opts.rough ?? 0.7
  const double = opts.double ?? false
  const key = `${color}|${flat ? 1 : 0}|${metal}|${rough}|${double ? 1 : 0}`
  let m = cache.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      flatShading: flat,
      metalness: metal,
      roughness: rough,
      side: double ? THREE.DoubleSide : THREE.FrontSide
    })
    cache.set(key, m)
  }
  return m
}

/** Materials of a member's look (skin, top, bottom, hair), from the cache. */
export interface LookMaterials {
  skin: THREE.MeshStandardMaterial
  top: THREE.MeshStandardMaterial
  bottom: THREE.MeshStandardMaterial
  hair: THREE.MeshStandardMaterial
}

export function lookMaterials(look: MemberLook): LookMaterials {
  return {
    skin: standardMaterial(SKIN_COLORS[look.skin], { flat: true, rough: 0.7 }),
    top: standardMaterial(look.top, { flat: true, rough: 0.85 }),
    bottom: standardMaterial(look.bottom, { flat: true, rough: 0.9 }),
    // Open shells (caps, hanging hair): both faces.
    hair: standardMaterial(HAIR_COLORS[look.hairColor], { flat: true, rough: 0.8, double: true })
  }
}
