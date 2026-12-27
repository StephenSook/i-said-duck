import type { Draft, Shown } from '@duck/contracts'
import { useEffect, useState, type ReactNode } from 'react'
import { Arrow, Dot, MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { curveOf } from '../map/curve.ts'
import type { World } from '../map/route.ts'
import { Paths } from '../reveal/Paths.tsx'
import { Picture } from '../reveal/Picture.tsx'
import { PlayBack } from '../reveal/PlayBack.tsx'
import { goalLine, summary } from '../reveal/say.ts'
import { Title } from '../ui/Title.tsx'
import { useStill } from '../ui/motion.ts'
import { day } from '../ui/words.ts'
import { countLine, idlePlayback, preview } from './recorded.ts'
import type { Room } from './room.ts'

type Source = NonNullable<Room['recordings']>[string]
export const runLabel = (source: Source) => `Recorded run, ${source.people} people, ${day(source.recordedOn)}.`

export function RecordedResult({ world, shown, source, mine, children }: {
  world: World; shown: Shown; source: Source; mine: Draft | null; children: ReactNode
}) {
  const spot = shown.notes.spot
  const [playing, setPlaying] = useState(false)
  const still = useStill()
  return (
    <div className="grid gap-4">
      <Title lines={[countLine(shown, mine, world)]} size="md" />
      <p className="typed m-0 text-xl font-black">"{shown.wording}"</p>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card grid content-start gap-3">
          <h2 className="m-0 text-xl font-black">{runLabel(source)}</h2>
          {playing ? <PlayBack world={world} shown={shown} still={still} alone={false} /> : <Picture world={world} shown={shown} />}
          <Paths world={world} shown={shown} />
          <p className="m-0">{summary(shown)} {source.sawRoundBefore && 'They saw this round before.'}</p>
          <p className="m-0">{goalLine(shown)}</p>
          <button type="button" className="toggle justify-self-start" onClick={() => setPlaying(!playing)}>{playing ? 'Show all arrows' : 'Play it back'}</button>
        </section>
        <div className="card grid content-start gap-3">
          {mine && <>
            <h2 className="m-0 text-xl font-black">You</h2>
            <MapView world={world} label="Your arrow" showNames={false}>
              <Spot points={spot} word={SET_UP} />
              <Arrow path={mine.path} curve={curveOf(mine.path, world, spot)} hold={mine.hold} seat={1} mine label={false} />
              <Dot at={mine.path[0]!} name="You" mine goes={mine.path} />
            </MapView>
          </>}
          {children}
        </div>
      </div>
    </div>
  )
}

// Leave the pad mounted so interrupting the replay restores even an unfinished line.
export function IdleRun({ room }: { room: Room }) {
  const still = useStill()
  const [replay, setReplay] = useState<Room | null>(null)
  useEffect(() => {
    let active = false
    const stop = idlePlayback(window, on => {
      active = on
      if (!on) return setReplay(null)
      void preview(room).then(result => {
        if (active && result) setReplay(result)
      }).catch(() => { /* Leave the drawing in place. */ })
    }, still)
    return () => { active = false; stop(); setReplay(null) }
  }, [room, still])
  const shown = replay?.shown.at(-1)
  const run = replay?.recordings?.[room.now.id]
  if (!shown || !run || still) return null
  return (
    <div className="fixed inset-0 z-50 overflow-auto bg-night p-3" role="status">
      <div className="card mx-auto grid max-w-2xl gap-2">
        <h2 className="m-0 text-xl font-black">Recorded run, not you</h2>
        <p className="m-0">{run.people} people, {day(run.recordedOn)}. "{shown.wording}"</p>
        <div inert><PlayBack world={room.content.world} shown={shown} still={false} alone={false} /></div>
        <p className="m-0">{summary(shown)}</p>
      </div>
    </div>
  )
}
