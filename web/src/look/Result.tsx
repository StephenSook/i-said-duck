import type { Shown } from '@duck/contracts'
import { useLayoutEffect, useState } from 'react'
import { gsap } from 'gsap'
import constants from '@duck/contracts/constants.json'
import { pathLength } from '@duck/reader'
import { madeUp } from '../content.ts'
import { MapView, Spot, Dot, Arrow } from '../map/MapView.tsx'
import { SEATS } from '../local/room.ts'
import { useStill } from '../ui/motion.ts'
import { countPlans, spotLine } from '../reveal/say.ts'
import Person from './people/Person.tsx'

const record = madeUp.scenes[0]!
// A diagram only. These paths never enter the practice room or the reader.
const example = {
  madeUp: true,
  routes: [
    [[20, 6]],
    [
      [21, 18],
      [29, 18],
    ],
    [[12, 36]],
    [
      [21, 21],
      [29, 21],
    ],
    [[21, 37]],
  ] as const,
  plans: ['Hold the top lane', 'Move to the gate', 'Stay back'],
  groups: [[1], [2, 4], [3, 5]],
}
const arrows = SEATS.map((seat, i) => ({
  seat,
  leaveAt: 0,
  path: [record.scene.players.find((p) => p.seat === seat)!, ...example.routes[i]!.map(([x, y]) => ({ x, y }))],
}))

export default function Result({
  instant,
  shown,
  change,
  paused,
}: {
  instant: boolean
  paused: boolean
  shown: Shown | undefined
  change: () => void
}) {
  const still = useStill() || instant
  const [clock, time] = useState(2.4)

  useLayoutEffect(() => {
    if (still) return
    const state = { t: 0 }
    const tween = gsap.to(state, { t: 2.4, duration: 2.4, ease: 'none', onUpdate: () => time(state.t) })
    time(0)
    const finish = () => {
      tween.progress(1)
      time(2.4)
    }
    window.addEventListener('click', finish, true)
    window.addEventListener('keydown', finish)
    return () => {
      tween.kill()
      window.removeEventListener('click', finish, true)
      window.removeEventListener('keydown', finish)
    }
  }, [still])
  const t = still ? 2.4 : clock
  const open = !shown || (shown.reading.sure && shown.reading.uncoveredFor > 0)
  const groups = shown?.reading.groups ?? example.groups
  return (
    <>
      <div className="card answer">
        <div>
          <small>{shown ? 'Made-up round. All five are you' : 'Made-up example, not real people'}</small>
          <MapView
            world={madeUp.world}
            scene={{
              ...(shown?.scene ?? record.scene),
              players: (shown?.scene ?? record.scene).players.filter((p) => !p.ours),
            }}
            viewBox={shown ? '0 0 76 52' : '0 0 54 42'}
            showNames={false}
            label="Five paths on the made-up map"
          >
            {t >= 1.65 && <Spot points={shown?.notes.spot ?? record.spot} word={open ? 'Open' : 'Notes'} open={open} />}
            {(shown?.answers ?? arrows).map((a) => (
              <g key={a.seat}>
                <Arrow
                  seat={a.seat}
                  path={a.path}
                  label={false}
                  drawn={Math.min(1, (t - 0.45) / 0.6)}
                  second={a.leaveAt + pathLength(a.path) / constants.runSpeed}
                />
                {t >= 0.3 && <Dot at={a.path[0]!} name={String(a.seat)} />}
              </g>
            ))}
          </MapView>
        </div>
        <div className="reading">
          <div style={{ opacity: t >= 2.1 ? 1 : 0 }}>
            <h1>{shown ? countPlans(shown.reading) : '5 people, 3 plans.'}</h1>
            <p>{open ? 'The words left this open.' : spotLine(shown!)}</p>
            <table aria-label="Plans by seat">
              <tbody>
                {groups.map((group, i) => (
                  <tr key={i}>
                    <th scope="row">{shown ? 'Plan ' + (i + 1) : example.plans[i]}</th>
                    <td>
                      {group.length === 1 ? 'Seat ' : 'Seats '}
                      {group.join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button style={{ opacity: t >= 2.4 ? 1 : 0 }} className="button" onClick={change}>
            Change the words
          </button>
        </div>
      </div>
      <div className="team">
        {SEATS.map((id) => (
          <Person key={id} id={id} pose={id === 3 ? 0 : 1} animate={!still} paused={paused} />
        ))}
      </div>
    </>
  )
}
