import { seasonId } from '../source/index.ts'
// How a player's page or the big screen reaches a room held by another tab. No rules and no rounds live here,
// so a player's page never downloads them.
import type { ServerMsg } from '@duck/contracts'
import type { Dial } from './link.ts'
import { secret } from './seal.ts'

export const channel = (roomId: string, part: string) => `duck-${roomId}-${part}`
const KNOCK_AGAIN = 1200

export const dialTab: Dial = (roomId, heard) => {
  const me = secret(8)
  const mail = new BroadcastChannel(channel(roomId, me))
  const bell = new BroadcastChannel(channel(roomId, 'bell'))
  const stop = new AbortController()
  let ever = false
  let turn = 0
  let timer = 0
  // The door is open only for the moment of knocking, so this tab never sees who else comes in.
  const knock = () => {
    const door = new BroadcastChannel(channel(roomId, 'door'))
    door.postMessage({ client: me, season: seasonId })
    door.close()
    clearTimeout(timer)
    timer = window.setTimeout(async () => {
      const { held } = await navigator.locks.query()
      if (stop.signal.aborted) return
      if (held?.some((l) => l.name === channel(roomId, 'host'))) knock()
      else heard.lost(ever ? 'left' : 'no-room')
    }, KNOCK_AGAIN)
  }
  /** The coach's tab holds a lock for as long as it lives. Getting it means that tab has closed, crashed or reloaded. */
  const watch = (mine: number) => navigator.locks.request(channel(roomId, 'host'), { mode: 'shared', signal: stop.signal }, () => {})
    .then(() => { if (mine === turn) heard.lost('left') }, () => {})
  mail.onmessage = ({ data }) => {
    if (typeof data?.season === 'string') {
      clearTimeout(timer)
      return heard.mismatch(data.season)
    }
    if (data !== 'ready') return heard.message(data as ServerMsg)
    clearTimeout(timer)
    ever = true
    heard.open()
    void watch(++turn)
  }
  bell.onmessage = knock
  const bye = () => mail.postMessage('bye')
  addEventListener('pagehide', bye, { signal: stop.signal })
  addEventListener('pageshow', (e) => { if (e.persisted) knock() }, { signal: stop.signal })
  knock()
  return {
    send: (msg) => mail.postMessage(msg),
    close() { bye(); stop.abort(); clearTimeout(timer); mail.close(); bell.close() },
  }
}
