import { seasonId } from '../source/index.ts'
// Carries a practice room between tabs of one browser. The coach's tab holds the room.
// Every other tab has a channel of its own, so one tab never even receives what was meant for another.
import type { RoomCreated, ServerMsg } from '@duck/contracts'
import type { Content } from '../content.ts'
import { createHost, type Host, type LocalRoom, type SavedRoom } from './host.ts'
import { keep, kept } from './keep.ts'
import type { Dial } from './link.ts'
import { channel, dialTab } from './wire.ts'
import { secret } from './seal.ts'

export { dialTab }
export type OpenRoom = { read: Host['read']; dial: Dial; close: () => void }

const roomSlot = (id: string) => `duck-room-${id}-${seasonId}`

export function joinedHere(id: string) {
  const seats = kept<SavedRoom>(roomSlot(id))?.room?.seats
  return Array.isArray(seats) ? seats.filter(s => s?.joined).map(s => s.seat) : null
}

/** Hold a room in this tab. `tabs` lets other tabs in, and starts in the lobby so they can. Resolves to null when another tab already holds this room. */
export async function openRoom({ ticket, content, revealAfter, tabs, onSave, local }: {
  ticket: RoomCreated; content: Content; revealAfter?: number; tabs: boolean; onSave?: (saved: boolean) => void; local?: LocalRoom
}): Promise<OpenRoom | null> {
  const { roomId } = ticket
  const slot = roomSlot(roomId)
  let letGo = () => {}
  if (tabs) {
    const got = await new Promise<boolean>((answer) => {
      // A reload lets go of the old lock a moment after the new page starts, so wait a little before giving up.
      navigator.locks.request(channel(roomId, 'host'), { signal: AbortSignal.timeout(2000) }, () => {
        answer(true)
        return new Promise<void>((done) => { letGo = done })
      }).catch(() => answer(false))
    })
    if (!got) return null
  }
  const saved = tabs ? kept<SavedRoom>(slot) : null
  const mails = new Map<string, BroadcastChannel>()
  const here = new Map<string, (msg: ServerMsg) => void>()
  let host: ReturnType<typeof createHost>
  try {
    host = createHost({
      ticket, content, lobby: tabs, ...(revealAfter === undefined ? {} : { revealAfter }), saved,
      tell: (client, msg, localView) => {
        const reply = localView && msg.type === 'view' ? { ...msg, view: { ...msg.view, ...localView } } : msg
        mails.get(client)?.postMessage(reply)
        here.get(client)?.(structuredClone(reply))
      },
      ...(tabs ? { save: (room: SavedRoom) => onSave?.(keep(slot, room)) } : local ? { local } : {}),
    })
  } catch (error) {
    letGo()
    throw error
  }
  const door = tabs ? new BroadcastChannel(channel(roomId, 'door')) : null
  if (door) {
    door.onmessage = ({ data }) => {
      const client = data?.client
      if (typeof client !== 'string' || mails.has(client)) return
      const mail = new BroadcastChannel(channel(roomId, client))
      if (data.season !== seasonId) {
        mail.postMessage({ season: seasonId })
        mail.close()
        return
      }
      mails.set(client, mail)
      mail.onmessage = ({ data }) => {
        if (data !== 'bye') return void host.hear(client, data)
        host.leave(client); mail.close(); mails.delete(client)
      }
      mail.postMessage('ready')
    }
    const bell = new BroadcastChannel(channel(roomId, 'bell'))
    bell.postMessage('here')
    bell.close()
  }
  return {
    read: host.read,
    /** A screen on this same page. */
    dial: (_roomId, heard) => {
      const client = `here-${secret(4)}`
      here.set(client, heard.message)
      queueMicrotask(() => { if (here.has(client)) heard.open() })
      return { send: (msg) => void host.hear(client, structuredClone(msg)), close() { here.delete(client); host.leave(client) } }
    },
    close() { door?.close(); mails.forEach((m) => m.close()); mails.clear(); here.clear(); letGo() },
  }
}
