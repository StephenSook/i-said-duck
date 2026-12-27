// Brings a drawing into the site: tsx scripts/scenes.ts <folder with .svg files>
// It names the layers with data-part, moves a layer's own transform to a group around it, so the layer can move freely,
// and takes out names and words the page adds itself. A file that is ready already comes through unchanged.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The layers a page may move. Nothing else gets a name. */
export const PARTS = ['coach', 'player-1', 'player-2', 'player-3', 'player-4', 'player-5', 'player-listening', 'player-sure', 'player-caught', 'trunk', 'splitter', 'wire-1', 'wire-2', 'wire-3', 'wire-4', 'wire-5', 'wires-over', 'duck', 'body', 'head', 'eyes', 'brow', 'mouth', 'arm-left', 'arm-right', 'hand']
const OLD: Record<string, string> = {
  brows: 'brow', 'arm-near': 'arm-left', 'arm-far': 'arm-right',
  'player-up': 'player-1', 'player-down': 'player-2', 'player-bird': 'player-3', 'player-hmm': 'player-4', 'player-away': 'player-5',
  'pose-listening': 'player-1', 'pose-sure': 'player-2', 'pose-wrong': 'player-3',
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`strand-${n}`, `wire-${n}`])),
}

export function ready(svg: string): string {
  // Every open group is remembered, so a group added around another one is closed in the right place.
  const open: number[] = []
  return svg
    .replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->/g, '')
    .replace(/(<svg\b[^>]*?)((?:\s(?:role|aria-label|width|height|class)="[^"]*")+)/g, (all) => all.replace(/\s(?:role|aria-label|width|height|class)="[^"]*"/g, ''))
    .replace(/\n\s*/g, '')
    .replace(/<g\b([^>]*?)(\/?)>|<\/g>/g, (tag, attrs: string | undefined, empty: string) => {
      if (tag === '</g>') return '</g>'.repeat(open.pop() ?? 1)
      if (empty) return tag
      const old = /\sclass="([^"]*)"/.exec(attrs!)?.[1]
      const part = /\sdata-part="([^"]*)"/.exec(attrs!)?.[1] ?? OLD[old!] ?? old
      let rest = attrs!.replace(/\s(?:class|data-part)="[^"]*"/g, '')
      if (!part || !PARTS.includes(part)) { open.push(1); return `<g${rest}>` }
      const own = /\stransform="[^"]*"/.exec(rest)?.[0] ?? ''
      rest = rest.replace(own, '')
      open.push(own ? 2 : 1)
      return `${own ? `<g${own}>` : ''}<g data-part="${part}"${rest}>`
    })
    .replace(/\sclass="[^"]*"/g, '') + '\n'
}

const [folder] = process.argv.slice(2)
if (process.argv[1]?.endsWith('scenes.ts') && folder) {
  const to = 'web/src/art/scenes'
  mkdirSync(to, { recursive: true })
  const files = readdirSync(folder).filter((name) => name.endsWith('.svg'))
  if (!files.length) throw new Error('No .svg files in that folder')
  for (const name of files) {
    const svg = ready(readFileSync(join(folder, name), 'utf8'))
    writeFileSync(join(to, name), svg)
    console.log(name, svg.length, [...new Set([...svg.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]))].join(' '))
  }
}
