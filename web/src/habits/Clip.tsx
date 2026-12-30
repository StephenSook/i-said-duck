import type { Habit, RoundBox } from '@duck/contracts'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MapView, Spot } from '../map/MapView.tsx'
import type { World } from '../map/route.ts'
import { useReplay } from '../reveal/PlayBack.tsx'
import { clipFor, clipUseAt, type Clip, type ClipIndex, type Clips } from '../source/clips.ts'
import { mayShow } from '../source/matchEnd.ts'
import { selected } from '../source/index.ts'
import { useStill } from '../ui/motion.ts'
import type { HabitData } from './join.ts'
import { many, nice } from './say.ts'

export { clipFor, type Clips }
declare const __CLIP_INDEX__: ClipIndex | null

let download: Promise<Clips | null> | undefined
function bundledClips() {
  const urls = import.meta.glob<string>('../../../content/made-up/season/clips.json',
    { query: '?url&no-inline', import: 'default', eager: true })
  const url = Object.values(urls)[0]
  if (!url) return null
  return download ??= fetch(url).then(res => res.ok ? res.json() as Promise<Clips> : null).catch(() => null)
}

export function WatchClip({ habit, box, data, children }: {
  habit: Habit; box: RoundBox; data: HabitData; children: ReactNode
}) {
  const [clip, setClip] = useState<Clip | null>()
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const world = data.worlds[habit.map]
  const index = selected ? selected.clipIndex : typeof __CLIP_INDEX__ === 'undefined' ? null : __CLIP_INDEX__
  if (!world || clip === null || !mayShow(data.madeUp, Date.now()) ||
    (selected ? !selected.loadClips : !data.madeUp) || !clipFor(index, habit, box, data.madeUp)) return children
  if (clip) return <PlayerView clip={clip} habit={habit} world={world} />
  const open = async () => {
    if (pending.current) return
    const stop = new AbortController()
    pending.current = stop
    const file = selected
      ? await selected.loadClips?.(AbortSignal.any([stop.signal, AbortSignal.timeout(8000)])).catch(() => null)
      : await bundledClips()
    if (stop.signal.aborted) return
    const found = clipFor(file, habit, box, data.madeUp)
    setClip(found?.players?.length && mayShow(data.madeUp, Date.now()) ? found : null)
  }
  return <>
    {children}
    <button className="toggle mt-2" type="button" onClick={open}>Watch these 10 seconds</button>
  </>
}

export function ClipFrame({ players, habit, world, at }: {
  players: Clip['players']; habit: Habit; world: World; at: number
}) {
  const dots = players.flatMap(({ agent, side, track }) => {
    const last = track.findLast(([second]) => second <= at)
    if (!last) return []
    const [second, x, y] = last
    const age = +(at - second).toFixed(1)
    if (age > 2 || !Number.isFinite(x) || !Number.isFinite(y)) return []
    const name = nice(agent) + (age > 1 ? ', ' + age + ' seconds old' : '')
    return [{ agent, side, x, y, age, name, focus: agent === habit.agent && side === habit.side }]
  })
  const label = dots.map(p => nice(p.side) + ' ' + p.name).join('. ')
  const old = dots.filter(p => p.age > 1)
  return <>
    <MapView world={world} showNames={false} label={nice(world.name) + '. ' + (label || 'No positions.')}>
      <Spot points={habit.spot} word="" part="ring" bare />
      {dots.map(p => <circle key={p.side + p.agent} data-agent={p.agent} data-side={p.side}
        cx={p.x} cy={p.y} r={world.size.w / (p.focus ? 34 : 48)}
        fill={p.focus ? 'var(--color-sun)' : p.side === 'attack' ? 'var(--color-deep-sky)' : 'var(--color-ink)'}
        stroke={p.focus ? 'var(--color-ink)' : 'white'} strokeWidth="2" vectorEffect="non-scaling-stroke">
        <title>{nice(p.side)} {p.name}</title>
      </circle>)}
    </MapView>
    {!!old.length && <span>{old.map(p => nice(p.side) + ' ' + p.name).join('. ')}</span>}
  </>
}

export function clipTime(clip: Pick<Clip, 'hit' | 'useAt'>, ability: string, at: number) {
  const useAt = clipUseAt(clip)
  if (useAt === null) {
    if (at === 0) return clip.hit ? nice(ability) + ' set before the round started' : 'The round starts'
    return many(at, 'second') + ' into the round'
  }
  if (at === useAt) return clip.hit ? nice(ability) + ' used' : 'Same moment'
  return many(+Math.abs(at - useAt).toFixed(1), 'second') + (at < useAt ? ' before' : ' after')
}

function PlayerView({ clip, habit, world }: { clip: Clip; habit: Habit; world: World }) {
  const clock = useReplay(10, { step: useStill(), pace: 1 })
  const at = Math.floor((clock.at ?? 0) * 10) / 10
  const time = clipTime(clip, habit.ability, at)
  return <div className="mt-2 grid min-w-0 max-w-sm gap-1 text-base">
    <ClipFrame players={clip.players} habit={habit} world={world} at={at} />
    <span><b>{time}</b> · {nice(habit.agent)} in yellow. Blue attacks, dark defends.</span>
    {!clip.hit && clip.useAt !== null && <span>Same seconds as the round with it.</span>}
    <input {...clock.slider} autoFocus aria-label="Round time" aria-valuetext={time} />
    {clock.button}
  </div>
}
