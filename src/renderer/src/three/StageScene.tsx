import { Stars } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import type { DanceContextTracker } from '@core/anim/dance'
import type { Fixture, Member, Quality, Stage } from '@core/model/types'
import { LIGHT_POOL, QUALITY_SETTINGS } from './quality'
import type { BeamRegistry } from './lightPool'
import { HouseLights, LightPool } from './SceneLights'
import { Venue } from './Venue'
import { FixtureModel } from './FixtureModel'
import { PyroLayer } from './pyro/PyroLayer'
import { MemberFigure } from './MemberFigure'
import { Crowd } from './Crowd'
import { AudienceLights, Blackout } from './InterludeLayer'

type Select = (id: string, additive: boolean) => void
type Press = (id: string, e: ThreeEvent<PointerEvent>) => void

interface Props {
  quality: Quality
  stage: Stage
  fixtures: Fixture[]
  members: Member[]
  registry: BeamRegistry
  dance: DanceContextTracker
  /** Outlined items, as `fixture:<id>` and `member:<id>`. */
  selected?: ReadonlySet<string>
  onSelectFixture: Select
  onSelectMember: Select
  onPressFixture?: Press
  onPressMember?: Press
  onFixtureMenu?(id: string, e: ThreeEvent<MouseEvent>): void
  /** Drawn after the members, before the fixtures (the editor's ring handle). */
  afterMembers?: React.ReactNode
}

const NONE: ReadonlySet<string> = new Set()

/**
 * The show: venue, crowd, band, rig, special effects and lights, animated from the playhead
 * and the R3F clock. Shared by the editor view and the video export (which adds no tool).
 */
export function StageScene({
  quality,
  stage,
  fixtures,
  members,
  registry,
  dance,
  selected = NONE,
  onSelectFixture,
  onSelectMember,
  onPressFixture,
  onPressMember,
  onFixtureMenu,
  afterMembers
}: Props): React.JSX.Element {
  const settings = QUALITY_SETTINGS[quality]
  const pool = LIGHT_POOL[quality]
  const outdoor = stage.venue === 'plein-air'
  const background = outdoor ? '#050814' : '#040509'

  return (
    <>
      <color attach="background" args={[background]} />
      <fogExp2 attach="fog" args={[background, 0.006 + 0.018 * stage.haze]} />
      <HouseLights registry={registry} lamps={pool.lights > 0} />
      {outdoor && <Stars radius={120} depth={40} count={2500} factor={3} fade speed={0.3} />}

      <Venue stage={stage} fixtures={fixtures} settings={settings} />
      {stage.crowdEnabled && <Crowd stage={stage} quality={quality} dance={dance} />}
      {members.map((m) => (
        <MemberFigure
          key={m.id}
          member={m}
          selected={selected.has(`member:${m.id}`)}
          onSelect={onSelectMember}
          onPress={onPressMember}
          dance={dance}
        />
      ))}
      {afterMembers}
      {fixtures.map((f) => (
        <FixtureModel
          key={f.id}
          fixture={f}
          selected={selected.has(`fixture:${f.id}`)}
          beamSegments={settings.beamSegments}
          hazeNoise={quality !== 'basse'}
          registry={registry}
          onSelect={onSelectFixture}
          onPress={onPressFixture}
          onMenu={onFixtureMenu}
        />
      ))}
      {/* After the fixtures so that they read their beams of the current frame. */}
      <PyroLayer fixtures={fixtures} quality={quality} stage={stage} registry={registry} />
      <AudienceLights stage={stage} registry={registry} />
      <LightPool
        key={quality}
        registry={registry}
        lights={pool.lights}
        shadowCasters={pool.shadowCasters}
      />
      <Blackout />
    </>
  )
}
