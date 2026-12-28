import type { LocalShown } from '../local/room.ts'
import { goalResult } from '../local/lines.ts'
import { answerSource } from '../ui/source.ts'
import { SourceTag } from '../ui/SourceTag.tsx'
import { clockEnd } from './replay.ts'
import { firstLine, ticks, whenLine } from './say.ts'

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
        <span className="strip-entry" style={{ '--entry': `${entry}%` } as React.CSSProperties}><b>First attacker {Math.round(shown.entryAt)} s</b></span>
        {at !== undefined && <span className="strip-now" style={{ left: `${left(at)}%` }} />}
        {placed.map((t) => <span key={t.seat} className="strip-tick" data-there={t.there} style={{ left: `${t.x}%`, '--row': t.row } as React.CSSProperties}>{t.seat}</span>)}
      </div>
      <figcaption className="grid gap-1 text-base">
        {shown.answers.length > 0 && <SourceTag {...answerSource(alone)} />}
        <span><b>{shown.coachReading ? 'Times follow the drawn paths.' : sure ? firstLine(shown) : 'Too close to call.'}</b>{sure && all.some((t) => !t.there) && ' A white circle shows when a path stops outside the spot.'}</span>
        <SourceTag from="counted" madeUp={shown.scene.madeUp} />
        <span>{whenLine(shown.habit)}</span>
      </figcaption>
    </figure>
  )
}
