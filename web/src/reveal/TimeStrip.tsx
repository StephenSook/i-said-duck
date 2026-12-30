import type { LocalShown } from '../local/room.ts'
import { goalResult } from '../local/lines.ts'
import { answerSource } from '../ui/source.ts'
import { SourceTag } from '../ui/SourceTag.tsx'
import { clockEnd, stopsAt } from './replay.ts'
import { seatsSay } from './say.ts'
import type { HabitEarly, Seat, Shown } from '@duck/contracts'
import { inSpot } from '@duck/reader'
import { ourTurret } from '../us.ts'
import { about, dates, mixedPatches } from '../ui/words.ts'

export type Tick = { seat: Seat; at: number; there: boolean }
/** One tick for each player who answered: when they reach the spot, or when they stop somewhere else. */
export const ticks = (s: Pick<Shown, 'answers' | 'reading'>): Tick[] =>
  s.answers.map((a) => {
    const at = s.reading.arrivals.find((x) => x.seat === a.seat)?.at ?? null
    return { seat: a.seat, at: at ?? stopsAt(a), there: at !== null }
  }).sort((a, b) => a.at - b.at || a.seat - b.seat)

const sec = (n: number) => `${Math.round(n)} s`
/** Who reaches the spot first, and the gap to the next one or to the entry. */
export function firstLine(s: Pick<Shown, 'answers' | 'reading' | 'entryAt'> & Partial<Pick<Shown, 'notes' | 'scene'>>): string {
  if (!s.answers.length) return 'Nobody answered.'
  const arrivals = ticks(s).filter((t) => t.there)
  const first = arrivals[0]
  if (!first) return 'Nobody reaches the spot.'
  const tied = arrivals.filter((t) => t.at - first.at < 0.05)
  const next = arrivals[tied.length]
  const lead = s.entryAt - first.at
  const gapWords = (seconds: number) => seconds < 1 ? 'less than 1 s' : sec(seconds)
  const near = s.scene ? about(s.scene) : ''
  const entry = lead === 0 || (near && Math.abs(lead) < 1) ? (near ? 'around when' : 'as') + ' the first attacker goes in' : `${near}${gapWords(Math.abs(lead))} ${lead > 0 ? 'before' : 'after'} the first attacker goes in`
  const passes = (t: Tick) => s.notes && !inSpot(s.answers.find(a => a.seat === t.seat)!.path.at(-1)!, s.notes.spot)
  const gap = next ? ` Seat ${next.seat} ${passes(next) ? 'passes the spot' : 'comes'} ${gapWords(next.at - first.at)} later.` : ''
  const through = tied.filter(passes).map(t => t.seat)
  const who = tied.length === 1 ? `Seat ${first.seat} ${passes(first) ? 'passes the spot' : 'is there'} first`
    : `${seatsSay(tied.map(t => t.seat))} ${through.length === tied.length ? 'pass' : 'reach'} the spot together`
  const onward = through.length && through.length < tied.length ? ` ${seatsSay(through)} ${through.length === 1 ? 'passes' : 'pass'} the spot.` : ''
  return `${who}, at ${sec(first.at)}, ${entry}.${onward}${gap}`
}

const WHEN = { buy: 'before the round started', s0to20: 'in the first 20 seconds', s20to40: 'between second 20 and second 40', after: 'after second 40' } as const
/** When they set it in the early rounds. Always with the count and the dates. */
export function whenLine({ timing, early, ability, id, boxes }: HabitEarly): string {
  const [when, hits] = (Object.keys(WHEN) as (keyof typeof WHEN)[]).map((k) => [k, timing[k]] as const).reduce((best, x) => (x[1] > best[1] ? x : best))
  return `${id === ourTurret ? 'We' : 'They'} set the ${ability.toLowerCase()} ${WHEN[when]} in ${hits}${early.from ? ' of ' + early.rounds : ''} rounds, ${dates(early)}${mixedPatches(boxes, 'early')}.`
}

const LEAST_GAP = 18 // Leave room for 40px ticks on a phone with double-size text.

/** One clock for all five: when each one reaches the spot, or stops somewhere else, and when the first attacker goes in. */
export function TimeStrip({ shown, at, alone = false }: { shown: LocalShown; at?: number; alone?: boolean }) {
  const sure = !shown.answers.length || goalResult(shown).status !== 'uncertain'
  const all = ticks(shown)
  const end = clockEnd(shown) + 0.5
  const left = (second: number) => (Math.min(second, end) / end) * 90 + 5
  const entry = left(shown.entryAt)
  const rows: number[] = []
  const placed = all.map((t) => {
    const x = left(t.at)
    let row = rows.findIndex((last) => x - last >= LEAST_GAP)
    if (row < 0) row = rows.length
    rows[row] = x
    return { ...t, x, row }
  })
  return (
    <figure className="m-0 grid gap-2" data-strip="">
      <div className="strip" style={{ '--rows': Math.max(1, rows.length) } as React.CSSProperties} aria-hidden="true">
        <span className="strip-entry" style={{ '--entry': `${entry}%` } as React.CSSProperties}><b>First attacker {about(shown.scene)}{Math.round(shown.entryAt)} s</b></span>
        {at !== undefined && <span className="strip-now" style={{ left: `${left(at)}%` }} />}
        {placed.map((t) => <span key={t.seat} className="strip-tick" data-there={t.there} style={{ left: `${t.x}%`, '--row': t.row } as React.CSSProperties}>{t.seat}</span>)}
      </div>
      <span className="text-sm font-bold">0 s</span>
      <figcaption className="grid gap-1 text-base">
        <span className="sr-only">The first attacker goes in at {about(shown.scene)}{Math.round(shown.entryAt)} s.</span>
        {shown.answers.length > 0 && <SourceTag {...answerSource(alone)} />}
        <b>{shown.coachReading || !sure ? 'Times follow the drawn paths.' : firstLine(shown)}</b>
        {all.some(t => !t.there) && <span>{all.some(t => t.there)
          ? 'A filled square marks a visit to the spot. An open circle marks a stop outside it.'
          : 'A white circle shows when a path stops outside the spot.'}</span>}
        <SourceTag from="counted" madeUp={shown.scene.madeUp} />
        <span>{whenLine(shown.habit)}</span>
      </figcaption>
    </figure>
  )
}
