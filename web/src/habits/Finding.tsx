import type { ReactNode } from 'react'
import type { HabitData } from './join.ts'
import { went } from './Questions.tsx'
import { nice, when, type Note } from './say.ts'

/** What a team should know first: an old habit that no longer holds, and where they went instead. */
export function Finding({ note, data, children }: { note: Note; data: HabitData; children: ReactNode }) {
  const h = note.habit
  return (
    <section className="card grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center" aria-label={`For ${note.keptBy} about ${h.team}`}>
      <div className="grid content-start gap-1">
        <p className="m-0"><b>For {note.keptBy}</b>{note.madeUp && <span className="tag ml-2">Made up</span>}</p>
        <p className="m-0 text-2xl leading-tight font-black">{note.short}</p>
        {note.counted && <p className="m-0 text-lg leading-snug font-bold">{note.counted} {went(h, data)}</p>}
        <p className="m-0 text-base">{nice(h.map)}, {h.side}. {when(h.early)}. Then {when(h.later)}.</p>
      </div>
      {children}
    </section>
  )
}
