declare global {
  interface Window {
    duckSource?: string
    duckOpen?: Promise<void>
    duckGuard?: (app: import('react-dom/client').Root) => boolean
    /** What stood behind the # of a private judge link. index.html takes it out of the address before anything else loads. Names of parts of the page, such as #built, are shorter and stay. */
    duckCode?: string
    /** The question which season to load. index.html asks it in its first lines, while the scripts are still on their way, so a slow phone does not wait for it.
     *  It gives up after 2.5 seconds: a server that never answers must not hold up the round. */
    duckNow?: Promise<{ address?: string | null; judge?: boolean }>
  }
}

/** Done when `window.duckSeason` is set, or when this page uses the made-up season. Any fault means the made-up one: solo needs nobody to answer.
 *  The loader has its own file, so the made-up site never downloads it. This file is part of the first page, so it stays small. */
export async function seasonReady() {
  try {
    const address = (await window.duckNow)?.address?.trim() ?? ''
    if (!address && !localStorage['duck-match'] && !sessionStorage['duck-match']) return
    // The build writes the address of the loader into this very file. It must not come from main.tsx, which runs after this.
    // Our scripts read this file without a build. They never get to this line.
    const src = import.meta.glob<string>('./season-start.tsx', { query: '?worker&url', import: 'default', eager: true })['./season-start.tsx']
    window.duckSource = address
    await import(/* @vite-ignore */ src!)
    await window.duckOpen
  } catch { /* the made-up season */ }
}
