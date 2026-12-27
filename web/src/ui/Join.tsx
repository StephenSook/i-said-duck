import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Quiet } from '../art/Quiet.tsx'
import type { LinkState } from '../local/link.ts'
import { Poster } from './Poster.tsx'
import { Title } from './Title.tsx'

/** Everything a page can say before it is in a room, or after the room went away. */
export function Outside({ at, fault, started, onJoin }: { at: LinkState['at']; fault: string | null; started: boolean; onJoin: (text: string) => boolean }) {
  if (started && at === 'joining') return <div className="card quiet-wait" role="status"><p className="m-0 text-2xl font-black">Joining the room.</p></div>
  if (at === 'left') return (
    <Card title={['The coach', 'left']} unplugged>
      <p className="m-0">This page joins again by itself if the coach comes back.</p><Ways />
    </Card>
  )
  if (at === 'no-room') return (
    <Card title={['No room is', 'open here']} unplugged>
      <p className="m-0">This practice room lives in the coach's own browser. Open the link in the same browser as the coach's page, while that page is open.</p><Ways />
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
      <label className="grid gap-1" htmlFor={id}><b>Type the code from the coach's page</b>
        <input id={id} className="field text-2xl font-black" value={text} placeholder="ab2cd-x7qk" autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => { setText(e.target.value); setBad(false) }} />
      </label>
      {(bad || fault) && <p className="fault m-0" role="alert">{bad ? 'That code is not complete. It looks like ab2cd-x7qk.' : fault}</p>}
      <button className="button justify-self-start">Take my seat</button>
    </form>
  )
}

/** A strip at the top of a page that is in a room, when something about the line is worth saying. */
export function LineNote({ link }: { link: Pick<LinkState, 'at' | 'held' | 'saved'> }) {
  const online = link.at === 'open'
  if (online && link.saved) return null
  return (
    <p className="fault mt-0 mb-3" role="status">
      {online ? 'Not saved. If this page closes, your seat is gone.'
        : link.held ? 'The coach left. Your arrow is kept here and goes in when the coach is back.'
          : link.at === 'left' ? 'The coach left. What you have here is kept. This page joins again by itself.' : 'Joining again.'}
    </p>
  )
}
