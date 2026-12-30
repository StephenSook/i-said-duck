import type { RoomCreated, Seat } from '@duck/contracts'
import { useRef, useState, type ReactNode } from 'react'
import qrcode from 'qrcode-generator'
import { roomKind } from '../local/roomKind.ts'
import { inviteLink } from '../local/ticket.ts'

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
export function SeatCodes({ ticket, joined, uncertain = joined === null, fallback, limit = false, trying = false }: { ticket: RoomCreated; joined: Seat[] | null; uncertain?: boolean; fallback?: ReactNode; limit?: boolean; trying?: boolean }) {
  const live = roomKind(ticket.roomId) === 'live'
  const active = useRef('')
  const [shown, setShown] = useState<string[]>([])
  const doors = [
    ...ticket.seatCodes.map((code, i) => ({ page: 'play' as const, name: `Seat ${i + 1}`, code, taken: joined?.includes((i + 1) as Seat) ?? false })),
    { page: 'screen' as const, name: 'Big screen', code: ticket.screenCode, taken: false },
  ]
  return (
    <div className="grid gap-3">
      {fallback && <>
        <p className="m-0 font-bold" role="status">{trying ? 'Opening the room.' : limit ? 'Too many rooms were just opened from this internet connection. Wait one minute, then try again.' : 'The live room did not open. This room works only in this browser.'}</p>
        {fallback !== true && <div className="flex flex-wrap gap-2">{fallback}</div>}
      </>}
      <ul className="doors" data-live={live}>
        {doors.map(({ page, name, code, taken }) => {
          const link = inviteLink(page, ticket.roomId, code)
          return (
            <li key={name}>
              <b>{name}</b>
              {taken ? <span className="door-taken" tabIndex={-1} aria-label={name + ' joined'} ref={node => {
                if (node && active.current === name && document.activeElement === document.body) {
                  active.current = ''
                  node.focus()
                }
              }}>Joined</span> : live && page === 'play' && uncertain && !shown.includes(name) ? (
                <>
                  <span>May be taken</span>
                  <button type="button" className="toggle" onClick={() => setShown([...shown, name])}>Show it anyway</button>
                </>
              ) : (
                <>
                  <Qr text={link} label={`Code for ${name}`} />
                  {!live && <span className="door-code">{ticket.roomId}-{code}</span>}
                  <a onFocus={() => { active.current = name }} className="toggle w-full" href={link} target="_blank" rel="noopener" aria-label={`Open ${name.toLowerCase()} in a new tab`}>Open</a>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {(!fallback || limit) && !live && <p className="m-0 text-base">This practice room works in this browser only. Other devices cannot join.</p>}
    </div>
  )
}
