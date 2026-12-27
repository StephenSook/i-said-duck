import type { View } from '@duck/contracts'
import { world } from '../ground.ts'
import { useSeat } from '../local/useSeat.ts'
import { sawBefore, useSeen } from '../local/useSeen.ts'
import { MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import { LineNote, Outside } from '../ui/Join.tsx'
import { Duck, Shell } from '../ui/Shell.tsx'
import { readable } from '../ui/words.ts'

/** The screen everybody in the room looks at. It never shows the good answers, a later count, or how many have locked. */
export function Screen() {
  const { link, roomId, join } = useSeat('screen')
  const { view, role } = link
  return (
    <Shell tone={view?.phase === 'revealed' || view?.phase === 'finished' ? 'night' : 'sky'} title="Big screen" bare>
      {view && role === 'screen'
        ? <><LineNote link={link} /><BigScreen view={view} slot={`${roomId}`} /></>
        : <Outside at={link.at} fault={typeof role === 'number' || role === 'coach' ? 'That code is for a player, not for the big screen.' : link.fault} started={roomId !== null} onJoin={join} />}
    </Shell>
  )
}

export function BigScreen({ view, slot }: { view: View; slot: string }) {
  const seen = useSeen(view, `duck-seen-${slot}-screen`)
  switch (view.phase) {
    case 'lobby': return <Big title="Take your seats" line={`${view.seats.filter((s) => s.joined).length} of 5 are here.`} />
    case 'drawing': return (
      <div className="big-draw">
        <div className="card"><MapView world={world} scene={view.round.scene} label={readable(view.round.notes.text)} showNames={false}><Spot points={view.round.notes.spot} word={SET_UP} /></MapView></div>
        <div className="grid content-start gap-4">
          <h1 className="big-words">"{view.round.wording}"</h1>
          <p className="m-0 text-lg">{readable(view.round.notes.text)}</p>
          <p className="m-0 text-xl font-black" role="status">Waiting for the others.</p>
        </div>
      </div>
    )
    case 'revealed': return <Reveal key={view.now.id} world={world} shown={view.now} big sawBefore={sawBefore(view.now, seen)} />
    case 'finished': return <div className="card mx-auto grid max-w-[60rem] gap-4 md:p-10"><h1 className="title title-lg">The last line</h1><p className="big-words">{view.line}</p><p className="m-0">For the day before. Players may not bring it into an official match.</p></div>
    default: return <Big title="Same words. Five ways." line="Waiting for the coach's words." />
  }
}

const Big = ({ title, line }: { title: string; line: string }) => (
  <div className="grid justify-items-start gap-2 pt-6"><h1 className="title title-xl" style={{ '--lines': 2 } as React.CSSProperties}>{title}</h1><p className="m-0 text-3xl font-black" role="status">{line}</p><Duck className="mt-6 h-32 w-36" /></div>
)
