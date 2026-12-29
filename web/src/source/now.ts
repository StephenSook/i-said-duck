declare global {
  interface Window {
    /** Set while the season loads. The loader calls it once, when the page may open. */
    duckOpen?: () => void
    /** The question which season to load. index.html asks it in its first lines, while the scripts are still on their way, so a slow phone does not wait for it.
     *  It gives up after 2.5 seconds: a server that never answers must not hold up the round. */
    duckNow?: Promise<{ address?: string | null; judge?: boolean }>
  }
}

/** Done when `window.duckSeason` is set, or when this page uses the made-up season. Any fault means the made-up one: solo needs nobody to answer.
 *  The loader has its own file, so the made-up site never downloads it. This file is part of the first page, so it stays small. */
export async function seasonReady() {
  if (window.duckOpen) return // this is the loader's own copy, and it must not wait for itself
  try {
    const address = (await window.duckNow)?.address
    if (!address?.trim()) return
    // The build writes the address of the loader into this very file. It must not come from main.tsx, which runs after this.
    // Our scripts read this file without a build. They never get to this line.
    const [src] = Object.values(import.meta.glob<string>('./season-start.tsx', { query: '?worker&url', import: 'default', eager: true }))
    await new Promise<void>((open) => {
      window.duckOpen = open
      const loader = document.createElement('script')
      loader.type = 'module'
      loader.src = src!
      loader.dataset.source = address
      loader.dataset.app = ''
      loader.onerror = () => open()
      document.head.append(loader)
    })
  } catch { /* the made-up season */ }
}
