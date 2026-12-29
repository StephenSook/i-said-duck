import { SourceTag } from '../ui/SourceTag.tsx'
import { bundled } from '../source/pin.ts'
import { SeasonChange } from './SeasonChange.tsx'
import { describe } from '../map/describe.ts'
import type { View } from '@duck/contracts'
import { Crowd, Five } from '../art/Figures.tsx'
import { Quiet } from '../art/Quiet.tsx'
import { recordings } from '../local/recordingMaps.ts'
import { useRoomContent } from '../local/inLiveRoom.ts'
import { useSeat } from '../local/useSeat.ts'
import { roomLine, sawBefore, useSeen } from '../local/useSeen.ts'
import { MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { FeelLine } from '../reveal/Paths.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import IdleDemo from '../reveal/IdleDemo.tsx'
import { MatchOver } from '../ui/MatchOver.tsx'
import { LineNote, Outside, roomEnded, RoomWait, RoomRound } from '../ui/Join.tsx'
import { Peek, Poster } from '../ui/Poster.tsx'
import { useRoomFocus } from '../ui/focus.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { CARD_USE, readable } from '../ui/words.ts'

/** The screen everybody in the room looks at. Until the reveal it hides the good answers, later counts and lock count. */
export function Screen() {
  const { link, roomId, join, invite, live } = useSeat('screen')
  const { view, role } = link
  useRoomFocus(view?.phase ?? link.at)
  if (link.matchEnded) return <MatchOver />
  return (
    <Shell tone={view?.phase === 'revealed' || view?.phase === 'finished' ? 'night' : 'sky'} title="Big screen" bare loops={view?.phase !== 'drawing'}>
      {(roomId === null || (role === 'screen' && view?.phase === 'lobby' && link.at === 'open')) && <IdleDemo repeat content={live ? recordings : undefined} sceneId={live ? recordings.recorded[0]?.sceneId : undefined} />}
      {link.mismatch ? <SeasonChange wanted={link.mismatch} invite={invite} /> : view && role === 'screen'
        ? <RoomRound live={live} view={view}><LineNote link={link} live={live} retry="/screen" /><BigScreen view={view} ended={roomEnded(link.at)} slot={`${roomId}`} /></RoomRound>
        : <Outside live={live} at={link.at} fault={typeof role === 'number' || role === 'coach' ? 'Ask the coach for the big screen code.' : link.fault} started={roomId !== null} onJoin={join} />}
    </Shell>
  )
}

export function BigScreen({ view, slot, demo = false, ended = false }: { view: View; slot: string; demo?: boolean; ended?: boolean }) {
  const seen = useSeen(view, `duck-seen-${slot}-screen`)
  const content = useRoomContent(view, seen)
  if (ended && (view.phase === 'lobby' || view.phase === 'waiting-for-coach')) return null
  if (content === 'loading') return <RoomWait />
  if (!content) return <SeasonChange wanted={bundled} />
  const { world } = content
  switch (view.phase) {
    case 'lobby': {
      const here = view.seats.filter((s) => s.joined).map((s) => s.seat)
      return <div className="ready"><Title lines={['Take', 'your seats']} size="xl" stack /><p className="big-line" role="status">{here.length} of 5 are here.</p>{here.length ? <Five doing="waits" here={here} /> : <Quiet what="seats" />}</div>
    }
    case 'drawing': return (
      <div className="card big-draw">
        <Peek stay="both" />
        <div><MapView world={world} scene={view.round.scene} label={describe(world, view.round.scene, view.round.notes.spot)} showNames={false}><Spot points={view.round.notes.spot} word={SET_UP} /></MapView></div>
        <div className="grid content-start gap-4">
          <h1 className="big-words">"{view.round.wording}"</h1>
          <p className="m-0 text-lg">{readable(view.round.notes.text)}</p>
          {!ended && <p className="m-0 text-xl font-black" role="status">{demo ? 'Waiting for your arrows.' : 'Getting the five answers. Waiting for the others.'}</p>}
        </div>
      </div>
    )
    case 'revealed': return <Reveal key={view.now.id} world={world} shown={view.now} big alone={demo} sawBefore={sawBefore(view.now, seen)} />
    case 'finished': return <div className="reveal last-look"><Crowd up="still" /><div className="card relative z-2 grid gap-5 md:p-8"><Title lines={['The last line']} size="xl" />{seen[0] && <SourceTag from="counted" madeUp={seen[0].scene.madeUp} />}<p className="big-words">{roomLine(view, seen.at(-1))}</p>{seen[0] && <FeelLine shown={seen[0]} />}<p className="m-0">{CARD_USE}</p></div></div>
    default: return <Poster title={<Title lines={['Same words.', 'Five', 'ways.']} size="xl" stack="narrow" />} coach="rewrites"><p className="big-words" role="status">Waiting for the coach's words.</p></Poster>
  }
}
