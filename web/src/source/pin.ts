// Only public deployment metadata. Never derive this from a habit, scene or room.
export const bundled = 'sample'
export const isRoundLink = (url: Pick<Location, 'pathname' | 'search' | 'hash'>) =>
  url.pathname === '/saved' && url.search === '?round' || url.pathname === '/' && url.hash === '#tour'
export const pin = (address: string, madeUp: boolean) => JSON.stringify([new URL(address, location.origin).href, madeUp])

// A room can ask for a sibling version, never a different host or directory.
export function roomAddress(configured: string, wanted: string) {
  try {
    const base = new URL(configured, location.origin)
    const [address, flag] = JSON.parse(wanted)
    const version = new URL(address).pathname.split('/').at(-2)
    if (typeof flag === 'boolean' && version && /^[\w-]{1,64}$/.test(version) &&
        /\/solo\/[\w-]{1,64}\/$/.test(base.pathname) && !base.search && !base.hash &&
        new URL('../' + version + '/', base).href === address) return address as string
  } catch { /* a missing or malformed setting cannot select a room */ }
  return null
}

export function switchSeason(wanted: string, invite?: string) {
  history.replaceState({ ...history.state, duckPin: wanted }, '', invite ?? location.href)
  location.reload()
}
