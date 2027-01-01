import { ENDS } from './ends.ts'

/** What the site gives a visitor who came in without any link: true for made-up rounds, false for match files.
 *  With the switch on `judges` such a visitor gets made-up rounds, so that is true. We never hold or send the judge link.
 *  It throws when the site does not say it clearly, because silence, a fault or a page is not an answer. */
export async function madeUpOnly(site: string, ask: typeof fetch = fetch): Promise<boolean> {
  const reply = await ask(site + '/solo/now', { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(5000) })
  const said: unknown = reply.status === 200 ? await reply.json() : null
  if (typeof said === 'object' && said !== null && 'address' in said && !('judge' in said)) {
    if (said.address === null) return true
    if (typeof said.address === 'string' && /^\/solo\/[\w-]{1,64}\/$/.test(said.address)) return false
  }
  throw Error('the site did not say which rounds it gives')
}

/** Throws when a visitor without a link does not get match files, until judging ends. A fault in the database falls back to made-up rounds, so nothing else would notice.
 *  It also opens one file, because an address alone does not show that the files are there. */
export async function matchesOpen(site: string, now = Date.now(), ask: typeof fetch = fetch): Promise<void> {
  if (now >= ENDS) return
  if (await madeUpOnly(site, ask)) throw Error('the site gives made-up rounds')
  const { address } = await (await ask(site + '/solo/now', { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(5000) })).json() as { address: string }
  const file = await ask(site + address + 'maps.json', { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(5000) })
  if (file.status !== 200 || file.headers.get('x-season-version') !== address.split('/')[2]) throw Error('a match file does not open')
  const made = (await file.json() as { madeUp?: unknown } | null)?.madeUp
  if (made !== false) throw Error('the site gives made-up rounds')
}
