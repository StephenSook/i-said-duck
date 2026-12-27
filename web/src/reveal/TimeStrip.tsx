import type { Shown } from '@duck/contracts'
import { answerSource } from '../ui/source.ts'
import { SourceTag } from '../ui/SourceTag.tsx'
import { clockEnd } from './replay.ts'
import { firstLine, ticks, whenLine } from './say.ts'

const LEAST_GAP = 9 // percent of the strip, so two ticks never sit on each other even on a small phone

/** One clock for all five: when each one reaches the spot, or stops somewhere else, and when the entry comes. */
export function TimeStrip({ shown, at, alone = false }: { shown: Shown; at?: number; alone?: boolean }) {
  const all = ticks(shown)
  const end = clockEnd(shown) + 0.5
  const left = (second: number) => (Math.min(second, end) / end) * 90 + 5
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
        <span className="strip-entry" style={{ left: `${left(shown.entryAt)}%` }}><b>Entry {Math.round(shown.entryAt)} s</b></span>
        {at !== undefined && <span className="strip-now" style={{ left: `${left(at)}%` }} />}
        {placed.map((t) => <span key={t.seat} className="strip-tick" data-there={t.there} style={{ left: `${t.x}%`, '--row': t.row } as React.CSSProperties}>{t.seat}</span>)}
      </div>
      <figcaption className="grid gap-1 text-base">
        {shown.answers.length > 0 && <SourceTag {...answerSource(alone)} />}
        <span><b>{firstLine(shown)}</b>{all.some((t) => !t.there) && ' Hollow numbers stop somewhere else.'}</span>
        <SourceTag from="counted" madeUp={shown.scene.madeUp} />
        <span>{whenLine(shown.habit)}</span>
      </figcaption>
    </figure>
  )
}
