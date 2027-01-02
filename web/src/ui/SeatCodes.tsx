import type { CoachTicket } from '../local/liveTicket.ts'
import type { Seat } from '@duck/contracts'
import { useId, useRef, useState, type ReactNode } from 'react'
import qrcode from 'qrcode-generator'
import { roomKind } from '../local/roomKind.ts'
import { inviteLink } from '../local/ticket.ts'
import { roomsAgain } from './roomsAgain.ts'

/** A QR code as one path. Dark on white, with the quiet edge that cameras need. */
export function Qr({ text, label }: { text: string; label: string }) {
  const code = qrcode(0, 'M')
  code.addData(text)
  code.make()
  const n = code.getModuleCount()
  let d = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`
  return <svg viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label={label} className="qr" shapeRendering="crispEdges"><rect width="100%" height="100%" fill="#fff" /><path d={d} fill="#0a1a33" /></svg>
}

/** One place per screen: scan it, open it in a new tab, or read the code out loud. A used code is gone. */
export function SeatCodes({ ticket, joined, uncertain = joined === null, fallback, limit = 0, trying = false, disabled, pendingCode, onNewCode }: {
  ticket: CoachTicket; pendingCode?: Seat; joined: Seat[] | null; uncertain?: boolean; fallback?: ReactNode; limit?: number; trying?: boolean
  disabled?: boolean; onNewCode?: ((seat: Seat) => void) | undefined
}) {
  const live = roomKind(ticket.roomId) === 'live'
  const question = useId()
  const again = roomsAgain(limit)
  const [asking, setAsking] = useState<Seat | null>(null)
  if (asking && (disabled || !onNewCode)) setAsking(null)
  const active = useRef('')
  const reopening = useRef<Seat | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const [shown, setShown] = useState<string[]>([])
  const doors = [
    ...ticket.seatCodes.map((code, i) => ({ page: 'play' as const, name: `Seat ${i + 1}`, code, taken: joined?.includes((i + 1) as Seat) ?? false })),
    { page: 'screen' as const, name: 'Big screen', code: ticket.screenCode, taken: false },
  ]
  return (
    <div className="grid gap-3">
      {fallback && <>
        <p className="m-0 font-bold" role="status">{trying ? 'Opening the room.' : again ? `No more live rooms can open here until ${again}. This room works only in this browser.` : 'The live room did not open. This room works only in this browser.'}</p>
        {fallback !== true && <div className="flex flex-wrap gap-2">{fallback}</div>}
      </>}
      <ul ref={list} tabIndex={-1} className="doors" data-live={live}>
        {doors.map(({ page, name, code, taken }, i) => {
          const seat = (i + 1) as Seat
          const invite = page === 'play' ? ticket.invites?.[seat] : undefined
          const status = uncertain && onNewCode ? 'Joined before' : 'Joined'
          const link = inviteLink(page, ticket.roomId, code)
          return (
            <li key={name}>
              <b>{name}</b>
              {taken ? (
                <span className="door-taken" tabIndex={-1} aria-label={name + ' ' + status.toLowerCase()} ref={node => {
                  if (node && active.current === name && document.activeElement === document.body) {
                    active.current = ''
                    node.focus()
                  }
                }}>{status}</span>
              ) : invite === 'missing' || pendingCode === seat ? null
                : live && page === 'play' && uncertain && !shown.includes(name) ? (
                <>
                  <span>May be taken</span>
                  <button type="button" className="toggle" onClick={() => setShown([...shown, name])}>Show it anyway</button>
                </>
              ) : (
                <>
                  <Qr text={link} label={`Code for ${name}`} />
                  {!live && <span className="door-code wrap-anywhere">{ticket.roomId}-{code}</span>}
                  <a ref={node => {
                    if (node && reopening.current === i + 1) {
                      reopening.current = null
                      if (document.activeElement === document.body) node.focus()
                    }
                  }} onFocus={() => { active.current = name }} className="toggle w-full" href={link} target="_blank" rel="noopener" aria-label={`Open ${name.toLowerCase()} in a new tab`}>Open</a>
                </>
              )}
              {onNewCode && page === 'play' && <button type="button" className="toggle" disabled={disabled} aria-haspopup="dialog"
                onClick={e => { e.currentTarget.focus(); setAsking(seat) }}>{pendingCode === seat ? 'Waiting for code' : 'New code'}</button>}
            </li>
          )
        })}
      </ul>
      {asking && onNewCode && <dialog className="m-auto rounded-xl bg-white p-4" aria-labelledby={question}
        ref={node => {
          if (!node) return
          if (!node.open) node.showModal()
          // A lost connection closes the question by itself, and then nothing would have the focus.
          return () => queueMicrotask(() => { if (document.activeElement === document.body) list.current?.focus() })
        }}
        onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation() }}
        onClose={e => {
          setAsking(null)
          if (!disabled && e.currentTarget.returnValue === 'make') {
            reopening.current = asking
            setShown([...shown, `Seat ${asking}`])
            onNewCode(asking)
          }
        }}>
        <p id={question} className="mt-0 font-bold">Make a new code for seat {asking}? The old phone leaves the seat.</p>
        <form method="dialog" className="flex flex-wrap gap-2">
          <button className="toggle" value="keep">Keep it</button>
          <button className="button" disabled={disabled} value="make">Make a new code</button>
        </form>
      </dialog>}
      {(!fallback || limit) && !live && <p className="m-0 text-base">This practice room works in this browser only. Other devices cannot join.</p>}
    </div>
  )
}
