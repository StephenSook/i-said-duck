// Brings the big scenes into the site: tsx scripts/scenes.ts, or with --check to see if they are up to date.
// It names the layers with data-part, moves a layer's own transform to a group around it, so the layer can move freely,
// and takes out names and words the page adds itself. A file that is ready already comes through unchanged.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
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

const to = 'web/src/art/scenes'
/** These three go into the site as tools/art prints them. Everything else in the folder is a big scene. */
export const SMALL = ['empty-chairs', 'loose-plug', 'unplugged']

/** One source for every person: tools/art prints the scene, and this file tidies it. */
if (process.argv[1]?.endsWith('scenes.ts')) {
  const check = process.argv.includes('--check')
  const names = readdirSync(to).filter((file) => file.endsWith('.svg')).map((file) => file.slice(0, -4)).filter((name) => !SMALL.includes(name))
  if (!names.length) throw new Error('No scenes in ' + to)
  const old = names.filter((name) => {
    const svg = ready(execFileSync('python3', ['-B', 'tools/art/print.py', name], { encoding: 'utf8' }))
    const file = join(to, name + '.svg')
    if (readFileSync(file, 'utf8') === svg) return false
    if (!check) writeFileSync(file, svg)
    return true
  })
  if (check && old.length) throw new Error('Not what tools/art prints: ' + old.join(', ') + '. Run pnpm art.')
  console.log(check ? `${names.length} scenes match their sources` : `${old.length} of ${names.length} scenes written`)
}
