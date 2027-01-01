import type { View } from '@duck/contracts'
import { InLiveRoom, viewScenes } from '../local/inLiveRoom.ts'
import { mayShow } from '../source/matchEnd.ts'
import { MatchOver } from './MatchOver.tsx'
import { RoundScenes, SourceTag } from './SourceTag.tsx'
import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Quiet } from '../art/Quiet.tsx'
import type { LinkState } from '../local/link.ts'
import { readInvite } from '../local/ticket.ts'
import { introduce } from './focus.ts'
import { Poster } from './Poster.tsx'
import { Title } from './Title.tsx'

export function RoomRound({ live, view, children }: { live: boolean; view: View; children: React.ReactNode }) {
  const scenes = viewScenes(view)
  if (!mayShow(scenes.every(s => s.madeUp), Date.now())) return <MatchOver />
  if (!live) return children
  const [scene] = scenes
  return <InLiveRoom value><RoundScenes value={[]}>
    {scene && <SourceTag from="counted" madeUp={scene.madeUp} />}
    {children}
  </RoundScenes></InLiveRoom>
}

export function RoomWait({ joining = false }: { joining?: boolean }) {
  return <div className="card quiet-wait" role="status" aria-busy="true">
    <p className="m-0 text-2xl font-black">{joining ? 'Joining the room.' : 'Opening the room.'}</p>
  </div>
}

/** Everything a page can say before it is in a room, or after the room went away. */
export function Outside({ at, fault, started, onJoin, live }: { at: LinkState['at']; fault: string | null; started: boolean; live: boolean; onJoin: (text: string) => boolean }) {
  if (started && at === 'joining') return <RoomWait joining />
  if (live && at !== 'open' && at !== 'joining') return (
    <Card title={['Join the room']} unplugged>
      <LineNote link={{ at, held: false, saved: true }} live />
      {at !== 'left' && <SeatCode fault={fault} onJoin={onJoin} />}
    </Card>
  )
  if (at === 'left') return (
    <Card title={['The coach', 'left']} unplugged>
      <p className="m-0">This page joins again by itself if the coach comes back.</p><Ways />
    </Card>
  )
  if (at === 'no-room') return (
    <Card title={['No room is', 'open here']} unplugged>
      <p className="m-0">Open the link in the same browser as the coach's page, while that page is open.</p><Ways />
    </Card>
  )
  return <Card title={['Take', 'your seat']}><SeatCode fault={fault} onJoin={onJoin} /></Card>
}

const Card = ({ title, unplugged = false, children }: { title: readonly string[]; unplugged?: boolean; children: React.ReactNode }) => (
  <Poster title={<Title lines={title} size="xl" />} {...(unplugged ? { player: <Quiet what="unplugged" /> } : { coach: 'listens' })}><div className="grid gap-4">{children}</div></Poster>
)
const Ways = () => (
  <div className="flex flex-wrap gap-2"><Link className="button" to="/coach">Open a room</Link><Link className="toggle" to="/">Play it alone</Link></div>
)

function SeatCode({ fault, onJoin }: { fault: string | null; onJoin: (text: string) => boolean }) {
  const id = useId()
  const [text, setText] = useState('')
  const [bad, setBad] = useState(false)
  const submit = (e: FormEvent) => { e.preventDefault(); setBad(!onJoin(text)) }
  return (
    <form className="grid gap-4" onSubmit={submit}>
      <label className="seat-code grid gap-1" htmlFor={id}><b>Type the code from the coach's page</b>
        <input id={id} className="field text-2xl font-black" value={text} placeholder="ab2cd-x7qk" autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => { setText(e.target.value); setBad(false) }} />
      </label>
      {(bad || fault) && <p className="fault m-0" role="alert">{!bad ? fault : readInvite(text)
        ? 'Players and the big screen need different invites.' : 'That code is not complete. Ask the coach for it again.'}</p>}
      <button className="button justify-self-start">Take my seat</button>
    </form>
  )
}

type Status = Pick<LinkState, 'at' | 'held' | 'saved' | 'shared' | 'editWords' | 'editLock'> & { waiting?: boolean; view?: View | null; role?: LinkState['role'] }

export const roomEnded = (at: LinkState['at']) => at === 'no-room' || at === 'refused'

export function lineWords({ at, held, saved, shared, waiting, editLock, view, role }: Status, live: boolean) {
  const what = editLock ? 'arrow' : view?.phase === 'drawing' ? 'word' : view?.phase === 'guessing' ? 'choice' : 'last step'
  if (!live && at === 'left') return held
    ? `The coach left. Your ${what} is kept here and goes in when the coach is back.`
    : 'The coach left. What you have here is kept. This page joins again by itself.'
  const status = at === 'left' ? 'Trying to join again.'
    : at === 'no-room' ? 'This room has closed.'
      : at === 'refused' ? 'Could not connect.'
        : at === 'joining' ? 'Joining the room.'
          : live && typeof role === 'number' && (shared === false || !saved && !shared)
            ? 'Keep this page open. If you close it, ask the coach for a new code.'
          : !saved && live && shared ? 'This tab could not save your seat. Keep this page open. Keep the link you came with.'
          : !saved ? 'Not saved. If this page closes, your seat is gone.'
            : live && waiting && !held ? 'Waiting for the room to answer.' : ''
  if (!held) return status
  if (roomEnded(at)) return status + ' Your last step was not sent.'
  return `Your ${what} is kept here and has not been sent yet. We will send it when the line is back.`
}

/** A strip at the top of a page that is in a room, when something about the line is worth saying. */
export function LineNote({ link, live, retry }: { link: Status; live: boolean; retry?: '/play' | '/screen' }) {
  const words = lineWords(link, live)
  if (!words) return null
  const edit = link.editLock ?? link.editWords
  return <div className="fault mb-3 flex flex-wrap items-center gap-3">
    <p className="m-0" role="status">{words}</p>
    {!roomEnded(link.at) && edit && <button type="button" className="toggle" onClick={() => {
      edit()
      queueMicrotask(() => introduce(document.body, link.editLock ? 'main button.lock' : 'main form textarea'))
    }}>{link.editLock ? 'Edit my arrow' : 'Edit the words'}</button>}
    {retry && roomEnded(link.at) &&
      <a className="toggle" href={retry} target="_blank" rel="noopener">Try another code in a new tab</a>}
  </div>
}
