import { useRef, type CSSProperties } from 'react'
import { Bar } from './Bar.tsx'
import { Foot } from './Foot.tsx'
import { Title } from './Title.tsx'
import { CoachFigure, type CoachPose } from './art/Coach.tsx'
import { PLAYERS, Player, type Who } from './art/Players.tsx'
import { POSES } from './art/Poses.tsx'
import { C } from './art/kit.ts'
import { useIdle, usePaused } from './motion.ts'

const COACH: readonly CoachPose[] = ['says', 'listens', 'rewrites']
const NAME: Record<Who, string> = { scarf: 'Player in a white scarf', beard: 'Player with a beard and the duck', tall: 'Tall player with glasses', curls: 'Player with coral curls', grey: 'Player with a white moustache' }
const DOES = ['holds a loose end of the wire', 'draws', 'sees the answer'] as const
const SAYS = ['holds out the wire', 'listens', 'changes the words'] as const
// Each person gets three grounds that none of their own clothes or skin sink into.
const GROUND: Record<Who | 'coach', readonly [string, string, string]> = {
  coach: [C.sun, C.paleNight, C.mint], scarf: [C.deepSky, C.mint, C.night], beard: [C.paleNight, C.sun, C.night],
  tall: [C.mint, C.deepSky, C.night], curls: [C.sun, C.paleSky, C.mint], grey: [C.night, C.sun, C.deepSky],
}

/** Everyone, three ways each, from one set of heads, hair, arms and clothes. */
export function People() {
  const page = useRef<HTMLDivElement>(null)
  useIdle(page, usePaused())
  return (
    <div ref={page} className="lb lb-paper">
      <Bar />
      <main className="lb-people">
        <Title lines={['One coach,', 'five players']} />
        <ul className="lb-sheet">
          {COACH.map((pose, i) => (
            <li className="lb-big" key={pose}><svg viewBox="-270 -70 960 760" role="img" aria-label={`The coach ${SAYS[i]!}`}><path d="M-270 -70H690V690H-270Z" fill={GROUND.coach[i]} /><g transform={`translate(${i ? -150 : 40} 0)`}><CoachFigure pose={pose} /></g></svg></li>
          ))}
          {DOES.flatMap((does, i) => PLAYERS.map((who, n) => (
            <li key={who + does} style={{ '--who': n } as CSSProperties}><svg viewBox="-20 -130 500 780" role="img" aria-label={`${NAME[who]} ${does}`}><path d="M-20 -130H480V650H-20Z" fill={GROUND[who][i]} /><Player who={who} pose={POSES[who][i]} /></svg></li>
          )))}
        </ul>
      </main>
      <Foot />
    </div>
  )
}
