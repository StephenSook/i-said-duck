import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { connect, useLink } from './link.ts'
import { inviteLink, readInvite } from './ticket.ts'
import { useVisitReady } from './liveTicket.ts'
import { dialLive } from './liveRoom.ts'
import { roomKind } from './roomKind.ts'
import { dialTab } from './wire.ts'

type Seat = { roomId: string; seatCode?: string }

/** How a player's page or the big screen gets into a room: from the link, from a typed code, or back again after a reload. */
export function useSeat(page: 'play' | 'screen') {
  const location = useLocation()
  const navigate = useNavigate()
  const [seat, setSeat] = useState<Seat | null>(() => {
    const roomId = new URLSearchParams(location.search).get('room')
    // A broken room name is kept too, so the page can say that no room is open there.
    return readInvite(location.hash) ?? (roomId ? { roomId: roomKind(roomId) === 'practice' ? roomId.toLowerCase() : roomId } : null)
  })
  // Another seat link opened in this same tab changes only the part after the #.
  const [opened, setOpened] = useState(location.hash)
  if (location.hash !== opened) {
    setOpened(location.hash)
    const next = readInvite(location.hash)
    if (next) setSeat(next)
  }
  const live = roomKind(seat?.roomId ?? null) === 'live'
  const make = useCallback(() => connect({ ...seat!, dial: live ? dialLive : dialTab }), [seat, live])
  const ready = useVisitReady(live ? seat : null)
  const link = useLink(ready && seat ? make : null)
  const joined = link.role === null ? null : seat!.roomId
  // Once the page has its own key the code leaves the link, so nobody can copy it from there.
  useEffect(() => { if (joined) void navigate(`/${page}?room=${joined}`, { replace: true }) }, [joined, navigate, page])
  return {
    invite: seat?.seatCode ? inviteLink(page, seat.roomId, seat.seatCode) : undefined,
    link, roomId: seat?.roomId ?? null, live,
    join(text: string) {
      const invite = readInvite(text, page)
      if (!invite) return false
      setSeat(invite)
      return true
    },
  }
}
