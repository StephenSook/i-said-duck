import { parseArgs } from 'node:util'
import { existsSync, realpathSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { parts, type Part } from './parts.ts'

export const sizes = [
  // A laptop's width, so the small words can be read in a video. The takes have twice the pixels, so a cut can move in closer.
  { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 },
  { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
] as const
export type Size = typeof sizes[number]
export const pixels = ({ viewport, deviceScaleFactor: d }: Size) => ({ width: viewport.width * d, height: viewport.height * d })

export function options(args: string[]) {
  const { values: { list, base, out, part } } = parseArgs({ args, options: {
    list: { type: 'boolean' }, base: { type: 'string' }, out: { type: 'string', default: '../duck-takes' }, part: { type: 'string' },
  } })
  const selected = parts.filter(p => part === undefined || p.name === part)
  if (!selected.length) throw Error('Unknown part: ' + part)
  if (base !== undefined && !['http:', 'https:'].includes(new URL(base).protocol)) throw Error('Use an HTTP or HTTPS address')
  return { list, base, out, selected }
}

const repo = realpathSync(resolve(import.meta.dirname, '../../..'))
export function outside(folder: string) {
  const path = resolve(folder)
  const check = (dir: string) => {
    const rel = relative(repo, dir)
    if (rel !== '..' && !rel.startsWith('..' + sep)) throw Error('Choose an output folder outside the repo')
  }
  check(path)
  let existing = path
  while (!existsSync(existing) && existing !== dirname(existing)) existing = dirname(existing)
  check(realpathSync(existing))
  return path
}

type Site = { resolvedUrls: { local: string[] } | null; close(): Promise<void> }
export async function withSite(base: string | undefined, visit: (url: string) => Promise<void>, start: () => Promise<Site>) {
  if (base) return visit(base)
  const server = await start()
  try {
    const url = server.resolvedUrls?.local[0]
    if (!url) throw Error('No site address')
    await visit(url)
  } finally {
    await server.close()
  }
}

export async function runAll(selected: Part[], film: (part: Part, size: Size) => Promise<number>) {
  const errors: string[] = []
  const seconds: Record<number, number> = {}
  let done = 0
  for (const part of selected) for (const size of sizes) {
    try {
      const duration = await film(part, size)
      if (!Number.isFinite(duration) || duration < 1) throw Error('Missing or short take')
      seconds[size.viewport.width] = (seconds[size.viewport.width] ?? 0) + duration
      done++
    } catch (error) {
      errors.push(`${part.name} ${size.viewport.width}: ${error}`)
    }
  }
  const wanted = selected.length * sizes.length
  if (!wanted || done !== wanted) throw Error(`${done} of ${wanted} takes complete\n${errors.join('\n')}`)
  return seconds
}
