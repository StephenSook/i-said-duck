import type { HabitEarly, PublicScene } from '@duck/contracts'
import { inSpot } from '@duck/reader'
import { useEffect } from 'react'
import { MapView, Spot, Stood } from '../map/MapView.tsx'
import type { World } from '../map/route.ts'
import { useClock, useStill } from '../ui/motion.ts'

const FLIPS = 8
const LONG = 1.3

/** A few rounds flip past while the spot stays still, then the count. Every number on the way is a true count of the boxes so far. */
export function Opening({ world, scene, habit, spot, label }: { world: World; scene: PublicScene; habit: HabitEarly; spot: HabitEarly['spot']; label: string }) {
  const still = useStill()
  const [t, finish] = useClock(true, LONG, still)
  const moving = t < LONG
  useEffect(() => {
    if (!moving) return
    addEventListener('pointerdown', finish)
    addEventListener('keydown', finish)
    return () => { removeEventListener('pointerdown', finish); removeEventListener('keydown', finish) }
  })
  const flip = Math.min(FLIPS, Math.floor((t / LONG) * FLIPS) + 1)
  const n = moving ? Math.max(1, Math.round(habit.boxes.length * (flip / FLIPS) ** 1.6)) : habit.boxes.length
  const hits = habit.boxes.slice(0, n).filter((b) => b.hit).length
  const hit = habit.boxes[n - 1]?.hit
  const cell = habit.cells.find((c) => inSpot(c, spot) === hit)
  const kind = scene.madeUp ? 'made-up rounds' : 'rounds'
  return (
    <div className="relative self-start" data-opening={moving ? 'moving' : 'still'}>
      <MapView world={world} scene={scene} label={label} showNames={false}>
        <Spot points={spot} word={`${hits} of ${n} rounds`} bare={moving} />
        {moving && cell && <Stood cells={[{ ...cell, count: n }]} />}
      </MapView>
      <span className="tag map-tag">{moving ? `Round ${n} of ${habit.boxes.length} ${kind}` : `${n} ${kind}`}</span>
    </div>
  )
}
