import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { box, own } from './scene.ts'
import { PARTS, ready, SMALL } from '../../../scripts/scenes.ts'

const folder = new URL('./scenes/', import.meta.url)
const LIMIT = 60_000
const MOVES = /<g data-part="(?:eyes|head|brow|arm-left|arm-right|duck|player-\d|wire-\d)"[^>]*\stransform="/
const CREW = ['coach', ...[1, 2, 3, 4, 5].flatMap((n) => [`player-${n}`, `wire-${n}`]), 'trunk', 'splitter', 'eyes']
/** What the page needs from each file. A new drawing may have more. */
const NEEDS: Record<string, string[]> = {
  coach: ['coach', 'head', 'eyes', 'mouth', 'arm-left', 'arm-right'], player: ['player-listening', 'player-sure', 'player-caught', 'head', 'eyes', 'arm-left', 'arm-right'],
  'joke-wide': [...CREW, 'duck', 'wires-over'], 'joke-tall': [...CREW, 'duck', 'wires-over'], 'straight-wires': [...CREW, 'duck'], 'straight-wires-tall': [...CREW, 'duck'],
  'five-heads': ['eyes'], 'hero-wire': ['eyes'], 'doorway-tall': ['eyes'],
}

/** Everything that is not allowed in a drawing, in words a person who draws can act on. */
function faults(svg: string): string[] {
  const found: string[] = []
  const bad = (rule: string, pattern: RegExp) => { if (pattern.test(svg)) found.push(rule) }
  if (!/^<svg\b[^>]*\sviewBox="[-\d.]+ [-\d.]+ [\d.]+ [\d.]+"/.test(svg)) found.push('no viewBox')
  if (Buffer.byteLength(svg) > LIMIT) found.push('over the size limit')
  bad('script', /<script|\son\w+=|javascript:/i)
  bad('outside link', /(?:href|src)="(?!#)|url\((?!#)|@import|<!ENTITY|<style/i)
  bad('text', /<(?:text|tspan|textPath|title|desc|foreignObject)\b/i)
  bad('gradient', /<(?:linear|radial)Gradient|<filter|<mask/i)
  bad('bitmap', /<(?:image|feImage)\b|data:/i)
  bad('moves by itself', /<(?:animate|set)\b/i)
  bad('a layer that moves has a transform of its own, run scripts/scenes.ts', MOVES)
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!)
  if (new Set(ids).size !== ids.length) found.push('the same id twice')
  for (const [, id] of svg.matchAll(/href="#([^"]+)"/g)) if (!ids.includes(id!)) found.push(`no shape called ${id}`)
  for (const [, part] of svg.matchAll(/data-part="([^"]+)"/g)) if (!PARTS.includes(part!)) found.push(`no layer is called ${part}`)
  return found
}

const files = readdirSync(folder).filter((file) => !SMALL.includes(file.replace('.svg', '')))
const read = (file: string) => readFileSync(new URL(file, folder), 'utf8')

it('every scene the page asks for is there', () => {
  expect(files.toSorted()).toEqual(Object.keys(NEEDS).map((name) => `${name}.svg`).toSorted())
})
it.each(files)('%s is plain shapes on named layers', (file) => {
  const svg = read(file)
  expect(faults(svg)).toEqual([])
  expect(NEEDS[file.replace('.svg', '')]!.filter((part) => !svg.includes(`data-part="${part}"`))).toEqual([])
  expect(box(svg)[2]).toBeGreaterThan(0)
  expect(ready(svg), 'bringing it in again changes nothing').toBe(svg)
})
it.each([['joke-wide', 'straight-wires'], ['joke-tall', 'straight-wires-tall']])('%s can turn into %s', (from, to) => {
  const [a, b] = [read(`${from}.svg`), read(`${to}.svg`)]
  expect(box(a)).toEqual(box(b))
  // Each moving layer has its place on the group around it, where the page can read it and change it.
  for (const svg of [a, b]) for (const part of ['coach', 'splitter', 'duck', ...[1, 2, 3, 4, 5].map((n) => `player-${n}`)]) expect(svg, part).toMatch(new RegExp(`<g transform="translate\\([^"]+"><g data-part="${part}"`))
})
it('the check sees every fault it names', () => {
  const plant = (inside: string, open = '<svg viewBox="0 0 10 10">') => faults(`${open}${inside}</svg>`)
  expect(plant('')).toEqual([])
  expect(plant('', '<svg>')).toEqual(['no viewBox'])
  expect(plant('<script>1</script>')).toEqual(['script'])
  expect(plant('<use href="https://example.com/a.svg"/>')).toEqual(['outside link'])
  expect(plant('<text>Hi</text>')).toEqual(['text'])
  expect(plant('<linearGradient/>')).toEqual(['gradient'])
  expect(plant('<image/>')).toEqual(['bitmap'])
  expect(plant('<g data-part="head" transform="rotate(1)"/>')).toHaveLength(1)
  expect(plant('<path id="a"/><path id="a"/>')).toEqual(['the same id twice'])
  expect(plant('<use href="#b"/>')).toEqual(['no shape called b'])
  expect(plant('<g data-part="hat"/>')).toEqual(['no layer is called hat'])
  expect(plant('x'.repeat(LIMIT))).toEqual(['over the size limit'])
})
it('the same file twice on a page keeps its ids apart', () => {
  const svg = read('joke-wide.svg')
  const both = own(svg, 'a') + own(svg, 'b')
  const ids = [...both.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!)
  expect(ids.length).toBeGreaterThan(20)
  expect(new Set(ids).size).toBe(ids.length)
  for (const [, id] of both.matchAll(/href="#([^"]+)"/g)) expect(ids).toContain(id)
})
it('an old layer name and its transform come in the right way', () => {
  expect(ready('<svg viewBox="0 0 1 1" class="x"><g class="brows" transform="rotate(3)" transform-origin="1 2"><g class="nose"><path d="M0 0"/></g></g></svg>'))
    .toBe('<svg viewBox="0 0 1 1"><g transform="rotate(3)"><g data-part="brow" transform-origin="1 2"><g><path d="M0 0"/></g></g></g></svg>\n')
})
