import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parse, prompts } from '../reader/cases/format.ts'

export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')
// Sort the zero-based prompt IDs by SHA-256 of this fixed seed and decimal ID.
// Take the lowest ten for tuning. Keep original prompt order within each file.
const rank = (id: number) => digest('duck-marks-v1:' + id)
export const tuning = new Set(
  prompts
    .map((_, i) => i)
    .sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : a - b))
    .slice(0, 10),
)
export const directory = resolve(import.meta.dirname, '../reader/cases')
export const files = ['marked-10.json', 'marked-30.json', 'marked-30.sha256.json'] as const
export function seal(raw: string, dir: string) {
  const { rows } = parse(raw, true)
  const paths = files.map((f) => join(dir, f))
  if (paths.some((p) => existsSync(p))) throw Error('Mark files already exist. Refusing to overwrite.')
  const encode = (group: boolean) =>
    JSON.stringify({ version: 1, madeUp: true, rows: rows.filter((r) => tuning.has(r.id) === group) }) + '\n'
  const sealed = encode(false)
  const stamp = JSON.stringify({ sealedAt: new Date().toISOString().slice(0, 10), sha256: digest(sealed) }) + '\n'
  ;[encode(true), sealed, stamp].forEach((data, i) => writeFileSync(paths[i]!, data, { flag: 'wx' }))
}
if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  if (!process.argv[2]) throw Error('Supply the exported JSON file')
  seal(readFileSync(process.argv[2], 'utf8'), directory)
}
