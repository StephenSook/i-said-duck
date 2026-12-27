import type { ReactNode } from 'react'
import { Coach, CoachPeek, type CoachPose } from '../art/Coach.tsx'

/** The coach looks over the top edge of the card it sits in. */
export const Peek = ({ wire = false, stay }: { wire?: boolean; stay?: 'both' | 'wide' | 'narrow' }) => <div className="look-over" data-stay={stay} aria-hidden="true"><CoachPeek wire={wire} /></div>

/**
 * A white card with somebody beside it. Words and controls stay inside the card, the drawing stays outside it.
 * On a narrow screen the coach looks over the top edge of the card, and a player stands under it.
 * `form` is for a card that needs its width: the coach only stands beside it when there is a lot of room.
 */
export function Poster({ title, coach, player, below, form = false, children }: {
  title?: ReactNode; coach?: CoachPose; player?: ReactNode; below?: ReactNode; form?: boolean; children: ReactNode
}) {
  const says = coach === 'says'
  return (
    <div className={`poster ${form ? 'poster-form' : ''}`} data-plain={title ? undefined : ''}>
      {title}
      <div className="poster-grid">
        <div className="card poster-card" data-coach={coach}>
          {coach && <Peek wire={says} />}
          {says && <div className="coach coach-pinned" aria-hidden="true"><Coach pose={coach} /></div>}
          {children}
        </div>
        {below && <div className="card poster-card">{below}</div>}
      </div>
      {coach && !says && <div className="coach coach-beside" aria-hidden="true"><Coach pose={coach} /></div>}
      {player && <div className="player" aria-hidden="true">{player}</div>}
    </div>
  )
}
