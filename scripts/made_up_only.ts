/** Only a clear "no match files" counts. Silence, a page or an older build does not. */
export async function madeUpOnly(site: string, ask: typeof fetch = fetch): Promise<boolean> {
  try {
    const reply = await ask(site + '/solo/now', { redirect: 'error', signal: AbortSignal.timeout(5000) })
    const said = await reply.json() as unknown
    return reply.status === 200 && typeof said === 'object' && said !== null && 'address' in said && said.address === null
  } catch { return false }
}
