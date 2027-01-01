import type { SessionCreated } from '@duck/contracts'
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { remove, save, savedLink, SessionError, sessionId } from '../local/session.ts'
import { forgetCoach } from '../local/liveTicket.ts'
import { Qr } from './SeatCodes.tsx'

// The finished view can disappear while the page and its Delete button stay open.
const unsaved = new Map<string, SessionCreated>()
// A closing room can put up a new box while the delete is on its way, so every box of a room reads how it ended.
const deletes = new Map<string, 'gone' | 'failed'>()
const boxes = new Set<() => void>()
const watchBoxes = (tell: () => void) => { boxes.add(tell); return () => { boxes.delete(tell) } }
function deleted(roomId: string, how: 'gone' | 'failed' | null) {
  if (deletes.get(roomId) === 'gone') return // a second try that fails later cannot bring the session back
  if (how) deletes.set(roomId, how)
  else deletes.delete(roomId)
  for (const tell of boxes) tell()
}
const FRONT = 'duck-saved-'
const slot = (roomId: string) => FRONT + roomId
/** The room this browser saved the session from, so the link itself leads back to the delete button after the room is gone. */
export function findSaved(id: string) {
  let unreadable = false
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(FRONT)) continue
      const room = key.slice(FRONT.length)
      const saved = savedFor(room)
      if (saved.made?.id === id) return { room, unreadable: false }
      if (saved.unreadable && (!saved.id || saved.id === id)) unreadable = true
    }
  } catch { unreadable = true }
  return { room: null, unreadable }
}

export const savedHere = (id: string) => findSaved(id).room

function savedFor(roomId: string): { made: SessionCreated | null; unreadable: boolean; id?: string } {
  try {
    const text = localStorage.getItem(slot(roomId))
    if (text === null) return { made: null, unreadable: false }
    const value = JSON.parse(text)
    if (sessionId(value?.id) && sessionId(value?.deleteKey)) {
      return { made: { id: value.id, deleteKey: value.deleteKey }, unreadable: false }
    }
    return { made: null, unreadable: true, ...(sessionId(value?.id) && { id: value.id }) }
  } catch { return { made: null, unreadable: true } }
}

export function saveDetails(roomId: string, reply: SessionCreated) {
  unsaved.set(roomId, reply)
  try { localStorage.setItem(slot(roomId), JSON.stringify(reply)) } catch { return false }
  const kept = savedFor(roomId).made
  if (kept?.id !== reply.id || kept.deleteKey !== reply.deleteKey) return false
  unsaved.delete(roomId)
  forgetCoach(roomId)
  return true
}

export function MissingDelete() {
  return <p className="fault m-0" role="alert">This browser could not read the saved details needed to delete a session.</p>
}

export function SaveSession({ roomId, coachKey, boxed = false, onGone }: { roomId: string; coachKey?: string | undefined; boxed?: boolean; onGone?: () => void }) {
  const [initial] = useState(() => savedFor(roomId))
  const [made, setMade] = useState(() => unsaved.get(roomId) ?? initial.made)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [stored, setStored] = useState(() => !unsaved.has(roomId))
  const ending = useSyncExternalStore(watchBoxes, () => deletes.get(roomId), () => undefined)
  const gone = ending === 'gone'
  const [note, setNote] = useState('')
  const active = useRef(false)
  const linkTarget = useRef<HTMLAnchorElement>(null)
  const keepTarget = useRef<HTMLButtonElement>(null)
  const deleteTarget = useRef<HTMLButtonElement>(null)
  const goneTarget = useRef<HTMLParagraphElement>(null)
  const moveFocus = useRef(false)
  useLayoutEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    const target = gone ? goneTarget : confirm ? keepTarget : deleteTarget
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
        deleted(roomId, null)
        await remove(made.id, made.deleteKey).catch(error => {
          if (!(error instanceof SessionError && error.kind === 'missing')) throw error
        })
        unsaved.delete(roomId)
        try { localStorage.removeItem(slot(roomId)) } catch { setStored(false) }
        moveFocus.current = true
        setMade(null)
        deleted(roomId, 'gone')
        onGone?.()
        setConfirm(false)
      } else {
        const reply = await save(roomId, coachKey!)
        setStored(saveDetails(roomId, reply))
        moveFocus.current = true
        setMade(reply)
      }
    } catch (error) {
      setConfirm(false)
      if (made) {
        moveFocus.current = true
        deleted(roomId, 'failed')
      } else setNote(error instanceof SessionError ? error.message : 'Could not save. Try again.')
    } finally {
      active.current = false
      setBusy(false)
    }
  }

  const link = !gone && made && savedLink(made.id)
  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setNote('Link copied.')
    } catch { setNote('Select the link and copy it by hand.') }
  }

  if (!made && !gone && !coachKey) return initial.unreadable ? <MissingDelete /> : null

  return <section className={`${boxed ? 'card ' : ''}grid gap-3 print:hidden`} aria-label="Save for someone new">
    <h2 className="m-0 text-2xl font-black">{link ? 'Saved for someone new' : 'Let someone new try it'}</h2>
    {gone ? <p className="m-0" role="status" tabIndex={-1} ref={goneTarget}>This session is gone. The link no longer works.</p>
      : link ? <>
        <a ref={linkTarget} className="wrap-anywhere underline" href={link}>{link}</a>
        <Qr text={link} label="Code for the saved session" />
        <p className="m-0">They draw first, then see the saved answers. {stored && 'Open the link in this browser to delete the session.'}</p>
        {!stored && <p className="fault m-0" role="alert">Storage is off. Keep this page open to delete the session.</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="button" onClick={copy}>Copy the link</button>
          {!confirm && <button type="button" className="toggle" ref={deleteTarget} onClick={() => { moveFocus.current = true; setNote(''); setConfirm(true) }}>Delete this session</button>}
        </div>
        {confirm && <div className="grid gap-2">
          <p className="m-0">Delete this session? Its link will stop working.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="button" disabled={busy} onClick={() => void change()}>Yes, delete it</button>
            <button type="button" className="toggle" ref={keepTarget} disabled={busy} onClick={() => { moveFocus.current = true; setConfirm(false) }}>Keep it</button>
          </div>
        </div>}
      </> : <>
        {initial.unreadable && <MissingDelete />}
        <p className="m-0">Anyone with the link can read your words. If they hold a name, do not save.</p>
        <button type="button" className="button justify-self-start" disabled={busy} onClick={() => void change()}>Save for someone new</button>
      </>}
    {ending === 'failed' && <p className="m-0" role="status">The link may still work. Try deleting it again.</p>}
    {note && !gone && <p className="m-0" role="status">{note}</p>}
  </section>
}
