// How these were made: every shape is written by hand as SVG in this folder, looked at large, and redrawn. No picture tool, no tracing.
// Colours and joints every drawing shares. The colours are the ones in docs/DESIGN.md and nothing else.
export const C = {
  ink: '#0a1a33', white: '#ffffff', paper: '#f4f1e6', sun: '#ffc93c', paleSun: '#fff1bf',
  sky: '#00aeef', deepSky: '#0067b8', paleSky: '#d3f1ff', coral: '#ff5a36', deepCoral: '#c2321a',
  night: '#2b2a7c', paleNight: '#e2e0fa', mint: '#2fc48d', deepMint: '#0b6b4c', paleMint: '#d3f5e6',
  brick: '#8a2413', // deep coral, one step down. Only for skin.
} as const
export type Colour = (typeof C)[keyof typeof C]
export type P = readonly [number, number]

const n = (v: number) => v.toFixed(1)
export const turnOf = (a: P, b: P) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI

/** Two circles and the skin around them: a sleeve that can be wide at one end and narrow at the other. */
export function sleeve(a: P, ra: number, b: P, rb: number): string {
  const gap = Math.hypot(b[0] - a[0], b[1] - a[1])
  const lean = Math.atan2(b[1] - a[1], b[0] - a[0])
  const open = Math.acos(Math.max(-1, Math.min(1, (ra - rb) / gap)))
  const on = (c: P, r: number, t: number) => `${n(c[0] + r * Math.cos(t))} ${n(c[1] + r * Math.sin(t))}`
  return `M${on(a, ra, lean + open)}L${on(b, rb, lean + open)}A${n(rb)} ${n(rb)} 0 ${rb > ra ? 1 : 0} 0 ${on(b, rb, lean - open)}L${on(a, ra, lean - open)}A${n(ra)} ${n(ra)} 0 ${ra >= rb ? 1 : 0} 0 ${on(a, ra, lean + open)}Z`
}
