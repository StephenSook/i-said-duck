// A phone's line to the live room. It notices silence, closes the line and tries again by itself.
// It fits the `Dial` in local/link.ts, which keeps the key. What a screen sees there as `at`:
//   joining = first try, open = connected, left = trying again, refused or no-room = given up, with the reason in `fault`.
import { parseServerMsg } from '@duck/contracts/parse'
import type { Dial } from '../local/link.ts'

/** The room answers every message, and a join is answered by the first view, not by the welcome. No answer in this time means the line is dead, even if it looks open. */
export const ANSWER_MS = 5_000
/** The room answers a ping without waking up, so an idle room still sleeps. */
export const PING_MS = 15_000
/** A phone that has never been let in stops after this many tries. One that has been in never stops. */
export const TRIES = 6
/** 1, 2, 4, 8, then 10 seconds. */
const waitAfter = (tries: number) => Math.min(1000 * 2 ** (tries - 1), 10_000)

export const dialRoom: Dial = (roomId, heard) => {
  let ws: WebSocket | null = null
  let tries = 0
  let beenIn = false
  let welcomed = false // on this line
  let shown = false    // on this line: the first view has arrived
  let done = false
  let said = false
  let silence: ReturnType<typeof setTimeout> | undefined
  let later: ReturnType<typeof setTimeout> | undefined

  const answered = () => { clearTimeout(silence); silence = undefined }
  const expectAnswer = () => { silence ??= setTimeout(() => lost(), ANSWER_MS) }
  /** False when nothing went out, so the page can keep it for the next line. */
  const say = (text: string): boolean => {
    if (ws?.readyState !== WebSocket.OPEN) return false
    ws.send(text)
    said = true
    expectAnswer()
    return true
  }
  // Only once we are in: the answer to a ping must never pass for the answer to a join.
  const ping = setInterval(() => { if (shown) say('ping') }, PING_MS)

  function hangUp() {
    answered()
    const old = ws
    ws = null // from here on, nothing the old line says counts
    old?.close()
  }
  function stop() { done = true; clearInterval(ping); clearTimeout(later); hangUp() }
  function giveUp(why: string, fix: string) {
    stop()
    heard.lost('left')
    heard.message({ type: 'refused', field: 'room', why, fix })
  }
  function lost(code?: number) {
    hangUp()
    if (code === 4004) { stop(); return heard.lost('no-room') }
    if (code === 4009 && welcomed) return giveUp('This seat is open on another page.', 'Go on there, or reload this page.')
    tries++
    if (!beenIn && tries >= TRIES) return giveUp('The room did not answer.', 'Check the connection, then reload this page.')
    heard.lost('left')
    if (!done) later = setTimeout(open, waitAfter(tries)) // the page may have closed when it was told
  }

  function open() {
    const mine = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${roomId}/socket`)
    welcomed = shown = false
    ws = mine
    expectAnswer()
    mine.onopen = () => {
      if (ws !== mine) return
      said = false
      heard.open()
      if (!said) stop() // this page has no code and no key, so there is nothing to wait for
    }
    mine.onclose = ({ code }) => { if (ws === mine) lost(code) }
    mine.onmessage = ({ data }) => {
      if (ws !== mine) return
      if (data === 'pong') return shown ? answered() : undefined
      let msg
      try { msg = parseServerMsg(JSON.parse(data as string)) } catch { return } // not an answer, so the wait goes on
      if (msg.type === 'view') { shown = true; tries = 0 }
      if (shown) answered()
      if (msg.type === 'refused' && !welcomed) stop() // asking again would get the same no
      heard.message(msg)
      if (msg.type !== 'welcome' || done) return
      welcomed = beenIn = true
      // The key is kept now. Using it once tells the room so, and spends the seat code for good.
      if (typeof msg.role === 'number') mine.send(JSON.stringify({ type: 'hello', token: msg.token }))
    }
  }
  open()
  return { send: (msg) => say(JSON.stringify(msg)), close: stop }
}
