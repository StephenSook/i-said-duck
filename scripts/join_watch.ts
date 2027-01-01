// Why a join failed, on which step, and after how long. `room_crowd.ts` opens every line through here.
// It gives fixed words, numbers and error codes only, so no address, key or message can reach the terminal.
import { subscribe } from 'node:diagnostics_channel'
import http from 'node:http'
import https from 'node:https'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import type { ServerMsg } from '@duck/contracts'

export type Step = 'reaching the site' | 'waiting for the line to open' | 'waiting for the key' | 'waiting for the first page'
export type Failed = {
  who: string; during: string; attempt: number; step: Step; why: string; ms: number
  /** From the first try until this seat was in, or null if it never got in. */
  inAfter: number | null
}

/** A WebSocket only says "error". Node's own reports say why. The number at the end of the address says which line it was. */
const lines = new Map<string, Attempt>()
let count = 0
const about = (work: (line: Attempt, report: { response?: { statusCode?: number }; error?: unknown }) => void) => (report: unknown) => {
  const { request } = report as { request?: { path?: string } }
  const line = lines.get(/[?&]try=(\d+)$/.exec(request?.path ?? '')?.[1] ?? '')
  if (line) work(line, report as object)
}
subscribe('undici:client:sendHeaders', about((line) => { line.reached = true }))
subscribe('undici:request:headers', about((line, { response }) => { line.status = response?.statusCode ?? 0 }))
subscribe('undici:request:error', about((line, { error }) => { line.error ||= codeOf(error) }))

/** The code of a network error. When every address of a site failed, the first one with a code speaks for all. */
export function codeOf(error: unknown): string {
  const { code, errors, cause } = (error ?? {}) as { code?: unknown; errors?: unknown[]; cause?: unknown }
  if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{2,40}$/.test(code)) return code
  for (const inner of [...(Array.isArray(errors) ? errors : []), cause]) { const found = inner ? codeOf(inner) : ''; if (found) return found }
  return ''
}

/** One try to open a line. Whoever uses it says what was heard. */
export class Attempt {
  readonly ws: WebSocket
  readonly start = performance.now()
  reached = false
  status = 0
  error = ''
  private readonly id = String(++count)
  private opened = false
  private welcomed = false
  private refused: string | null = null
  private closed = 0
  private broken = false
  constructor(url: string) {
    lines.set(this.id, this)
    this.ws = new WebSocket(`${url}?try=${this.id}`)
    this.ws.addEventListener('open', () => { this.opened = true })
    // Node 22, which CI runs, never closes a line that failed before it opened. It only says "error", and the line looks as if it still connects.
    this.ws.addEventListener('error', () => { this.broken = !this.opened; if (this.broken) lines.delete(this.id) })
    this.ws.addEventListener('close', (e) => { this.closed = e.code; lines.delete(this.id) })
  }
  heard(msg: ServerMsg) {
    if (msg.type === 'welcome') this.welcomed = true
    if (msg.type === 'refused') this.refused = /^[a-zA-Z]{1,20}$/.test(msg.field) ? msg.field : 'unknown'
  }
  /** Nothing better can come on this line. */
  get over() { return this.refused !== null || this.broken || this.ws.readyState >= WebSocket.CLOSING }
  /** Ask before hanging up, or our own goodbye looks like the reason. */
  failure(): Pick<Failed, 'step' | 'why' | 'ms'> {
    const step: Step = this.welcomed ? 'waiting for the first page' : this.opened ? 'waiting for the key' : this.reached ? 'waiting for the line to open' : 'reaching the site'
    const why = this.refused !== null ? `refused by the room, about ${this.refused}`
      : this.status && this.status !== 101 ? `refused with HTTP ${this.status}`
        : this.error ? `network error ${this.error}`
          : this.closed === 1006 ? 'cut off without a reason, code 1006'
            : this.closed ? `closed with code ${this.closed}`
              : this.broken || this.ws.readyState >= WebSocket.CLOSING ? 'broken off without a code' : 'timed out'
    return { step, why, ms: performance.now() - this.start }
  }
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`
/** Every failed join on its own line, then how often each reason came. */
export function tellFailed(failed: Failed[]): string[] {
  const sums = new Map<string, number>()
  for (const f of failed) { const what = `${f.why}, while ${f.step}`; sums.set(what, (sums.get(what) ?? 0) + 1) }
  return [
    ...failed.map((f) => `  ${f.who}, ${f.during}, try ${f.attempt}: ${f.why}, while ${f.step}, after ${seconds(f.ms)}. ${f.inAfter === null ? 'Never got in' : `In after ${seconds(f.inAfter)}`}.`),
    ...[...sums].sort((a, b) => b[1] - a[1]).map(([what, n]) => `  ${n} times: ${what}.`),
  ]
}

export type Beside = { label: string; asked: number; failed: number; slowest: number; why: string[] }
/** One plain file over a fresh connection each time, so it shares the network with the joins but not our room code.
 *  The limit is for the whole answer: one that keeps coming in small pieces is never silent, and would go on for ever. */
function fetchFresh(url: string, limit: number): Promise<{ ms: number; why: string }> {
  const start = performance.now()
  return new Promise((done) => {
    const end = (why: string) => { clearTimeout(late); done({ ms: performance.now() - start, why }) }
    const request = (url.startsWith('https:') ? https : http).get(url, { agent: false }, (reply) => {
      reply.resume()
      reply.on('end', () => end(reply.statusCode === 200 ? '' : `HTTP ${reply.statusCode}`))
      reply.on('error', (e) => end(codeOf(e) || 'broken off'))
    })
    request.on('error', (e) => end(codeOf(e) || 'broken off'))
    const late = setTimeout(() => { end('timed out'); request.destroy() }, limit)
  })
}

/** Once a second while the rooms play: is it only the joins that fail, everything on this site, or everything on this computer? */
export function lookBeside(places: { label: string; url: string }[], limit = 10_000) {
  const seen: Beside[] = places.map(({ label }) => ({ label, asked: 0, failed: 0, slowest: 0, why: [] }))
  const going = new Set<Promise<void>>()
  const stall = monitorEventLoopDelay({ resolution: 10 })
  stall.enable()
  const ask = () => places.forEach(({ url }, i) => {
    const one = seen[i]!
    one.asked++
    const work = fetchFresh(url, limit).then(({ ms, why }) => {
      one.slowest = Math.max(one.slowest, ms)
      if (why) { one.failed++; if (!one.why.includes(why)) one.why.push(why) }
    }).finally(() => going.delete(work))
    going.add(work)
  })
  ask()
  const timer = setInterval(ask, 1000)
  return async () => {
    clearInterval(timer)
    stall.disable()
    await Promise.all(going)
    return { seen, stalled: stall.max / 1e6 }
  }
}
