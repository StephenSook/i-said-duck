const EVERY = 5 * 60_000

type Ask = () => Promise<{ status: number; json(): Promise<unknown> }>
const ask: Ask = () => fetch('/solo/now', { cache: 'no-store', signal: AbortSignal.timeout(5000) })

/** True only when the site itself says that it has no match files for this browser. Silence, a fault or a page that is not ours proves nothing. */
async function closed(asking: Ask) {
  try {
    const reply = await asking()
    if (reply.status !== 200) return false
    const said = await reply.json()
    return typeof said === 'object' && said !== null && 'address' in said && said.address === null
  } catch { return false }
}

/** A new judge link or the switch can close the match files while a page still holds them. The page asks again when somebody comes back to it, and every five minutes.
 *  It asks three times in about 20 seconds before it calls `end`, because the site also says "none" while its database is away for a moment. */
export function watchStillOpen(end: () => void, asking: Ask = ask, pauses = [3000, 15_000]) {
  let busy = false
  async function check() {
    if (busy || document.visibilityState !== 'visible') return
    busy = true
    try {
      if (!await closed(asking)) return
      for (const pause of pauses) {
        await new Promise(done => setTimeout(done, pause))
        if (!await closed(asking)) return
      }
      stop()
      end()
    } finally { busy = false }
  }
  const back = () => { void check() }
  const timer = setInterval(back, EVERY)
  document.addEventListener('visibilitychange', back)
  addEventListener('pageshow', back)
  function stop() {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', back)
    removeEventListener('pageshow', back)
  }
  return stop
}
