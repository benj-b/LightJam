import type { Vec } from '@core/stage/memberSpots'
import { blackPlastic, chrome, grille } from './hardware'
import { Limb, Rod } from './Limb'
import { MIC_LENGTH, micOnStand, micStandQuaternion, type MicStandPoints } from './micStand'

/** The stand alone: foot, pole and straight arm or boom (the microphone is `MicBody`). */
export function MicStand({
  kind,
  base,
  points
}: {
  kind: 'stand' | 'boom'
  base: Vec
  points: MicStandPoints
}): React.JSX.Element {
  const { top, tail, counterweight } = points
  return (
    <group>
      <mesh position={[base[0], 0.012, base[2]]} material={blackPlastic}>
        <cylinderGeometry args={[0.14, 0.15, 0.024, 16]} />
      </mesh>
      <Rod from={[base[0], 0, base[2]]} to={top} radius={0.011} material={chrome} />
      {kind === 'boom' ? (
        <>
          <Rod from={counterweight} to={tail} radius={0.009} material={chrome} />
          <mesh position={counterweight} material={blackPlastic}>
            <cylinderGeometry args={[0.03, 0.03, 0.07, 8]} />
          </mesh>
        </>
      ) : (
        <Rod from={top} to={tail} radius={0.008} material={chrome} />
      )}
    </group>
  )
}

/** Microphone: grille at the origin, handle along −y (place it with its +y toward the grille). */
export function MicBody(): React.JSX.Element {
  return (
    <>
      <Limb from={[0, 0, 0]} to={[0, -MIC_LENGTH, 0]} radius={0.02} material={blackPlastic} />
      <mesh material={grille}>
        <icosahedronGeometry args={[0.027, 1]} />
      </mesh>
    </>
  )
}

/** Static microphone on a stand or a boom (« chante aussi »). */
export function Microphone({
  kind,
  base,
  mouth
}: {
  kind: 'stand' | 'boom'
  base: Vec
  mouth: Vec
}): React.JSX.Element {
  const points = micOnStand(kind, base, mouth)
  return (
    <group>
      <MicStand kind={kind} base={base} points={points} />
      <group position={points.head} quaternion={micStandQuaternion(points)}>
        <MicBody />
      </group>
    </group>
  )
}
