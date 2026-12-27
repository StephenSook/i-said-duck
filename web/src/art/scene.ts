// The drawings that may be replaced without touching code: web/src/art/scenes/<name>.svg.
// One name is one file.
// How to bring a new one in: scripts/scenes.ts. What each file must be: scenes.test.ts.
export type SceneName = 'coach' | 'player' | 'joke-wide' | 'joke-tall' | 'hero-wire' | 'doorway-tall' | 'straight-wires' | 'straight-wires-tall' | 'five-heads'

/** The size a file is drawn at, so its place is kept before it is painted. */
export function box(svg: string): [x: number, y: number, width: number, height: number] {
  const numbers = /viewBox="([^"]+)"/.exec(svg)?.[1]?.trim().split(/[\s,]+/).map(Number) ?? []
  if (numbers.length !== 4 || !numbers.every(Number.isFinite)) throw new Error('A scene needs a viewBox')
  return numbers as [number, number, number, number]
}

/** Two drawings on one page may use the same ids. Each place gets its own. */
export const own = (svg: string, prefix: string) => svg
  .replace(/\sid="([^"]+)"/g, ` id="${prefix}$1"`)
  .replace(/\shref="#([^"]+)"/g, ` href="#${prefix}$1"`)
  .replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
