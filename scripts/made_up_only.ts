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
