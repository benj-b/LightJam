import { blackPlastic, chrome, cymbal, drumHead, drumShell } from './hardware'
import { KIT, PEDAL, type PedalRefs } from './drumKitLayout'

/** Drum kit in the drummer's frame (see `KIT`), with its throne and kick pedal. */
export function DrumKit({
  boardRef,
  beaterRef
}: {
  boardRef: PedalRefs['board']
  beaterRef: PedalRefs['beater']
}): React.JSX.Element {
  const { kick, snare, floorTom } = KIT
  return (
    <group>
      {/* Throne */}
      <mesh position={[0, 0.27, -0.05]} material={blackPlastic}>
        <cylinderGeometry args={[0.17, 0.15, 0.08, 14]} />
      </mesh>
      <mesh position={[0, 0.12, -0.05]} material={chrome}>
        <cylinderGeometry args={[0.02, 0.02, 0.24, 6]} />
      </mesh>
      {/* Kick drum facing the audience */}
      <mesh position={[kick.x, kick.y, kick.z]} rotation-x={Math.PI / 2} material={drumShell}>
        <cylinderGeometry args={[kick.r, kick.r, kick.length, 24]} />
      </mesh>
      <mesh position={[kick.x, kick.y, kick.z + kick.length / 2 + 0.005]} material={drumHead}>
        <circleGeometry args={[kick.r - 0.01, 24]} />
      </mesh>
      {/* Kick pedal: heel plate, footboard turning about the heel, beater on its axle */}
      <mesh position={[PEDAL.heel[0], PEDAL.heel[1] / 2, PEDAL.heel[2]]} material={chrome}>
        <boxGeometry args={[0.07, PEDAL.heel[1], 0.05]} />
      </mesh>
      <group
        ref={boardRef}
        position={[PEDAL.heel[0], PEDAL.heel[1], PEDAL.heel[2]]}
        rotation-x={-PEDAL.up}
      >
        <mesh position={[0, -0.006, PEDAL.board / 2]} material={chrome}>
          <boxGeometry args={[0.08, 0.012, PEDAL.board]} />
        </mesh>
      </group>
      <mesh position={[PEDAL.axle[0], PEDAL.axle[1] / 2, PEDAL.axle[2]]} material={chrome}>
        <boxGeometry args={[0.02, PEDAL.axle[1], 0.02]} />
      </mesh>
      <group
        ref={beaterRef}
        position={[PEDAL.axle[0], PEDAL.axle[1], PEDAL.axle[2]]}
        rotation-x={-PEDAL.beaterBack}
      >
        <mesh position={[0, PEDAL.beater / 2, 0]} material={chrome}>
          <cylinderGeometry args={[0.006, 0.006, PEDAL.beater, 5]} />
        </mesh>
        <mesh position={[0, PEDAL.beater, 0]} material={drumHead}>
          <icosahedronGeometry args={[0.03, 0]} />
        </mesh>
      </group>
      {/* Snare, rack toms, floor tom */}
      <mesh position={[snare.x, snare.y, snare.z]} material={drumShell}>
        <cylinderGeometry args={[snare.r, snare.r, snare.h, 20]} />
      </mesh>
      <mesh
        position={[snare.x, snare.y + snare.h / 2 + 0.001, snare.z]}
        rotation-x={-Math.PI / 2}
        material={drumHead}
      >
        <circleGeometry args={[snare.r - 0.01, 20]} />
      </mesh>
      {[...KIT.rackToms, floorTom].map(({ x, y, z, r }) => (
        <mesh key={`${x}:${z}`} position={[x, y, z]} rotation-x={KIT.tomTilt} material={drumShell}>
          <cylinderGeometry args={[r, r, r * 1.3, 20]} />
        </mesh>
      ))}
      {/* Hi-hat, crash, ride */}
      {[KIT.hihat, KIT.crash, KIT.ride].map(({ x, y, z, r }) => (
        <group key={`${x}:${z}`} position={[x, 0, z]}>
          <mesh position={[0, y / 2, 0]} material={chrome}>
            <cylinderGeometry args={[0.01, 0.01, y, 5]} />
          </mesh>
          <mesh position={[0, y, 0]} rotation-x={KIT.cymbalTilt} material={cymbal}>
            <cylinderGeometry args={[r, r, 0.008, 24]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
