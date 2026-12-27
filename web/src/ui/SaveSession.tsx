import type { SessionCreated } from '@duck/contracts'
import { useLayoutEffect, useRef, useState } from 'react'
import { remove, save, savedLink, SessionError, sessionId } from '../local/session.ts'
import { Qr } from './SeatCodes.tsx'

const FRONT = 'duck-saved-'
const slot = (roomId: string) => FRONT + roomId
/** The room this browser saved the session from, so the link itself leads back to the delete button after the room is gone. */
export function savedHere(id: string): string | null {
  try {
    const rooms = Object.keys(localStorage).filter(key => key.startsWith(FRONT)).map(key => key.slice(FRONT.length))
    return rooms.find(room => savedFor(room)?.id === id) ?? null
  } catch { return null }
}

function savedFor(roomId: string): SessionCreated | null {
  try {
    const value = JSON.parse(localStorage.getItem(slot(roomId)) ?? 'null')
    return sessionId(value?.id) && sessionId(value?.deleteKey) ? { id: value.id, deleteKey: value.deleteKey } : null
  } catch { return null }
}

export function SaveSession({ roomId, coachKey, boxed = false }: { roomId: string; coachKey?: string | undefined; boxed?: boolean }) {
  const [made, setMade] = useState(() => savedFor(roomId))
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [stored, setStored] = useState(true)
  const [gone, setGone] = useState(false)
  const [note, setNote] = useState('')
  const active = useRef(false)
  const linkTarget = useRef<HTMLAnchorElement>(null)
  const confirmTarget = useRef<HTMLButtonElement>(null)
  const deleteTarget = useRef<HTMLButtonElement>(null)
  const goneTarget = useRef<HTMLParagraphElement>(null)
  const moveFocus = useRef(false)
  useLayoutEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    const target = gone ? goneTarget : confirm ? confirmTarget : deleteTarget
    const button = target.current ?? linkTarget.current
    button?.focus()
  }, [made, gone, confirm])

  async function change() {
    if (active.current || (!made && !coachKey)) return
    active.current = true
    setBusy(true)
    setNote('')
    try {
      if (made) {
        await remove(made.id, made.deleteKey).catch(error => {
          if (!(error instanceof SessionError && error.kind === 'missing')) throw error
        })
        try { localStorage.removeItem(slot(roomId)) } catch { setStored(false) }
        moveFocus.current = true
        setMade(null)
        setGone(true)
        setConfirm(false)
      } else {
        const reply = await save(roomId, coachKey!)
        try { localStorage.setItem(slot(roomId), JSON.stringify(reply)) } catch { setStored(false) }
        moveFocus.current = true
        setMade(reply)
      }
    } catch (error) {
      if (made) moveFocus.current = true
      setConfirm(false)
      setNote(made ? 'The link may still work. Try deleting it again.' :
        error instanceof SessionError ? error.message : 'Could not save. Try again.')
    } finally {
      active.current = false
      setBusy(false)
    }
  }

  const link = made && savedLink(made.id)
  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setNote('Link copied.')
    } catch { setNote('Select the link and copy it by hand.') }
  }

  if (!made && !gone && !coachKey) return null

  return <section className={`${boxed ? 'card ' : ''}grid gap-3 print:hidden`} aria-label="Save for someone new">
    <h2 className="m-0 text-2xl font-black">{link ? 'Saved for someone new' : 'Let someone new try it'}</h2>
    {gone ? <p className="m-0" role="status" tabIndex={-1} ref={goneTarget}>This session is gone. The link no longer works.</p>
      : link ? <>
        <a ref={linkTarget} className="wrap-anywhere underline" href={link}>{link}</a>
        <Qr text={link} label="Code for the saved session" />
        <p className="m-0">They draw first, then see your five. Only this browser can delete it: open the link here.</p>
        {!stored && <p className="fault m-0" role="alert">Storage is off. Keep this page open to delete the session.</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="button" onClick={copy}>Copy the link</button>
          {!confirm && <button type="button" className="toggle" ref={deleteTarget} onClick={() => { moveFocus.current = true; setNote(''); setConfirm(true) }}>Delete this session</button>}
        </div>
        {confirm && <div className="grid gap-2">
          <p className="m-0">Delete this session? Its link will stop working.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="button" ref={confirmTarget} disabled={busy} onClick={() => void change()}>Yes, delete it</button>
            <button type="button" className="toggle" disabled={busy} onClick={() => { moveFocus.current = true; setConfirm(false) }}>Keep it</button>
          </div>
        </div>}
      </> : <>
        <p className="m-0">Anyone with the link can read your words. If they hold a name, do not save.</p>
        <button type="button" className="button justify-self-start" disabled={busy} onClick={() => void change()}>Save for someone new</button>
      </>}
    {note && <p className="m-0" role="status">{note}</p>}
  </section>
}
