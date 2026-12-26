import type { ClientMsg, Role } from '@duck/contracts'
import { useCallback, useRef, useState } from 'react'
import type { Content } from '../content.ts'
import { apply, newRoom, viewFor, type Room } from './room.ts'

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

/** Runs a practice room in this browser. `send` returns the reason when a message is refused. */
export function useRoom(content: Content, habitId?: string) {
  const [room, setRoom] = useState(() => newRoom(content, habitId))
  const latest = useRef<Room>(room)
  const put = (next: Room) => { latest.current = next; setRoom(next) }

  const send = useCallback(async (role: Role, msg: ClientMsg, waited = false) => {
    let hash = ''
    let salt = ''
    if (msg.type === 'seal') {
      salt = hex(crypto.getRandomValues(new Uint8Array(16)))
      const text = JSON.stringify([msg.roundId, msg.wording.trim(), msg.goals, salt])
      hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
    }
    const step = apply(latest.current, role, msg, Date.now() + (waited ? 30_000 : 0), hash, salt)
    if ('refused' in step) return `${step.refused.why} ${step.refused.fix}`
    put(step.room)
    return null
  }, [])
  const restart = useCallback((habit?: string) => put(newRoom(content, habit)), [content])
  return { room, view: (role: Role) => viewFor(role, room), send, restart }
}
