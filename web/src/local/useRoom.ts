// A practice room inside one page, for a page that plays every part itself and needs no history.
import type { ClientMsg, Role } from '@duck/contracts'
import { useCallback, useRef, useState } from 'react'
import type { Content } from '../content.ts'
import { apply, newRoom, viewFor, type Room } from './room.ts'
import { sealHash, secret } from './seal.ts'

/** `send` returns the reason when a message is refused, and null when it is done. */
export function useRoom(content: Content, habitId?: string) {
  const start = useCallback((habit?: string) => newRoom(content, { revealAfter: 0, ...(habit ? { habitId: habit } : {}) }), [content])
  const [room, setRoom] = useState(() => start(habitId))
  const latest = useRef<Room>(room)
  const put = (next: Room) => { latest.current = next; setRoom(next) }
  const send = useCallback(async (role: Role, msg: ClientMsg) => {
    const { id } = latest.current
    const salt = msg.type === 'seal' ? secret() : ''
    const hash = msg.type === 'seal' ? await sealHash(id, msg.roundId, msg.wording.trim(), msg.goals, salt) : ''
    const step = apply(latest.current, role, msg, { now: Date.now(), salt, hash })
    if ('refused' in step) return `${step.refused.why} ${step.refused.fix}`
    put(step.room)
    return null
  }, [])
  const restart = useCallback((habit?: string) => put(start(habit)), [start])
  return { room, view: (role: Role) => viewFor(role, room), send, restart }
}
