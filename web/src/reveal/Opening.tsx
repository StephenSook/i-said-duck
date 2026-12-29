import type { HabitEarly, Point, PublicScene } from '@duck/contracts'
import { useEffect, useState } from 'react'
import type { Picture } from '../local/peek-opening.ts'
import { SEATS } from '../local/setup.ts'
import { Dot, MapView, Spot, Stood } from '../map/MapView.tsx'
import type { World } from '../map/route.ts'
import { nice } from '../ui/words.ts'

function Device({ at }: { at: Point }) {
  return <g data-device="" transform={`translate(${at.x} ${at.y})`} className="stroke-ink" strokeWidth=".45">
    <rect x="-2" y="-2" width="4" height="4" rx=".8" className="fill-sun" />
    <circle r=".85" className="fill-deep-coral" />
  </g>
}

type Props = {
  world: World; scene: PublicScene; habit: HabitEarly; spot: Point[]; label: string
  play: boolean; rounds: Picture[]
}

export function Opening({ world, scene, habit, spot, label, play, rounds }: Props) {
  // Without pictures the diamonds are aggregate counts, never a device or a particular round.
  const steps = rounds.length || Math.min(8, habit.cells.length)
  const duration = rounds.length ? Math.min(3000, steps * 400) : 1300
  const [index, setIndex] = useState(0)
  useEffect(() => {
    if (!play) return
    const timers = Array.from({ length: steps }, (_, i) =>
      window.setTimeout(() => setIndex(i + 1), duration * (i + 1) / steps))
    return () => timers.forEach(clearTimeout)
  }, [play, steps, duration])

  const moving = play && index < steps
  const frame = moving ? rounds[index] : rounds.at(-1)
  const cell = moving && !frame ? habit.cells[Math.floor(index * habit.cells.length / steps)] : undefined
  const markers = frame?.players.map((point, i) => ({ ...point, seat: SEATS[i]! }))
  const count = frame ? rounds.length : habit.early.rounds
  const which = frame ? (count === 1 ? 'First' : `First ${count}`) : count
  // The tag takes the half of the map without the spot.
  const low = Math.max(...spot.map(p => p.y)) > world.size.h / 2
  const caption = `${which} ${scene.madeUp ? 'made-up ' : ''}${count === 1 ? 'round' : 'rounds'}`
  return (
    <div className="relative self-start" data-opening={moving ? 'moving' : 'still'}>
      {/* The dated note gives the count from the start. Only the picture changes. */}
      <div role="img" aria-label={label}>
        <MapView world={world} {...(markers ? { markers } : { scene })} label="" aria-hidden="true" showNames={false}>
          <Spot points={spot} word={!habit.early.from ? nice(habit.ability) : `${nice(habit.ability)}, ${habit.early.hits} of ${habit.early.rounds}`} bare={!!frame || moving} part={moving ? 'ring' : undefined}
            avoid={frame ? [...frame.players, ...(frame.device ? [frame.device] : [])] : scene.players} />
          {cell && <Stood cells={[cell]} />}
          {markers?.map(p => <Dot key={p.seat} seat={p.seat} at={p} name={String(p.seat)} />)}
          {frame?.device && <Device at={frame.device} />}
        </MapView>
      </div>
      <span className="tag map-tag" data-top={low || undefined} aria-hidden="true">{caption}</span>
    </div>
  )
}
