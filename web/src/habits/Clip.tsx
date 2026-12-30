import type { Habit, RoundBox } from '@duck/contracts'
import { useState, type ReactNode } from 'react'
import { MapView, Spot } from '../map/MapView.tsx'
import type { World } from '../map/route.ts'
import { useReplay } from '../reveal/PlayBack.tsx'
import { selected } from '../source/index.ts'
import { useStill } from '../ui/motion.ts'
import type { HabitData } from './join.ts'
import { many, nice } from './say.ts'

type Player = { agent: string; side: Habit['side']; track: [second: number, x: number, y: number][] }
type Row = Pick<RoundBox, 'date' | 'stood' | 'hit'> & { map: string }
type Clip = Row & { players: Player[] }
export type Clips<T = Clip> = { madeUp: boolean; clips: Record<string, Record<string, Record<number, T>>> }
declare const __CLIP_INDEX__: Clips<Row> | null

export function clipFor<T extends Row>(file: Clips<T> | null | undefined, habit: Habit, box: RoundBox) {
  if (!file?.madeUp || box.roundNumber === null) return
  const row = file.clips?.[habit.id]?.[box.match]?.[box.roundNumber]
  if (row && row.map === habit.map && row.hit === box.hit && row.date === box.date &&
    row.stood?.x === box.stood?.x && row.stood?.y === box.stood?.y) return row
}

let download: Promise<Clips | null> | undefined
function loadClips() {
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
  const world = data.worlds[habit.map]
  if (selected || !data.madeUp || !world || clip === null || typeof __CLIP_INDEX__ === 'undefined' ||
    !clipFor(__CLIP_INDEX__, habit, box)) return children
  if (clip) return <PlayerView clip={clip} habit={habit} world={world} />
  const open = async () => {
    const found = clipFor(await loadClips(), habit, box)
    setClip(found?.players?.length ? found : null)
  }
  return <>
    {children}
    <button className="toggle mt-2" type="button" onClick={open}>Watch these 10 seconds</button>
  </>
}

export function ClipFrame({ players, habit, world, at }: {
  players: Player[]; habit: Habit; world: World; at: number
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

function PlayerView({ clip, habit, world }: { clip: Clip; habit: Habit; world: World }) {
  const clock = useReplay(10, { step: useStill(), speed: 1 })
  const at = Math.floor((clock.at ?? 0) * 10) / 10
  const time = at === 2 ? (clip.hit ? nice(habit.ability) + ' used' : 'Same moment')
    : many(+Math.abs(at - 2).toFixed(1), 'second') + (at < 2 ? ' before' : ' after')
  return <div className="mt-2 grid min-w-0 max-w-sm gap-1 text-base">
    <ClipFrame players={clip.players} habit={habit} world={world} at={at} />
    <span><b>{time}</b> · {nice(habit.agent)} in yellow. Blue attacks, dark defends.</span>
    {!clip.hit && <span>Same seconds as the round with it.</span>}
    <input {...clock.slider} autoFocus aria-label="Round time" aria-valuetext={time} />
    {clock.button}
  </div>
}
