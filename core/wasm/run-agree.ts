// Ten thousand made-up arrows through both readers. One different verdict fails it. Run it as: pnpm core:agree
import { spawn } from 'node:child_process'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { LIMITS, draftFaults, plain, readingFaults, ringFaults, rounds, rust } from './agree.ts'

const ARROWS = 10_000
const PARTS = 4
type Told = { arrows: number; faults: string[]; seen: Record<string, number> }

function part(which: number): Told {
  const told: Told = { arrows: 0, faults: [], seen: {} }
  const see = (kind: string) => { told.seen[kind] = (told.seen[kind] ?? 0) + 1 }
  let i = 0
  for (const asked of rounds(constants.seed, ARROWS)) {
    if (i++ % PARTS !== which) continue
    const theirs = plain(asked)
    const found = readingFaults(rust.read(asked), theirs)
    for (const kind of [`owner ${theirs.owner}`, `sure ${theirs.sure}`, `${theirs.groups.length} plans`, ...theirs.goalsMet.map((met, g) => `goal ${g} ${met}`)]) see(kind)
    for (const a of asked.answers) {
      told.arrows++
      see(`drawing ${rust.check(a, LIMITS)}`)
      found.push(...draftFaults(a, LIMITS), ...ringFaults(a.path[0]!, a.leaveAt, LIMITS))
    }
    if (found.length) told.faults.push(`round ${i}: ${found.join('. ')}\n  ${JSON.stringify(asked)}`)
  }
  return told
}

const at = process.argv.indexOf('--part')
if (at > 0) console.log(JSON.stringify(part(Number(process.argv[at + 1]))))
else {
  const all = await Promise.all(Array.from({ length: PARTS }, (_, k) => new Promise<Told>((done, fail) => {
    const child = spawn(process.execPath, ['--import', 'tsx', import.meta.filename, '--part', String(k)], { stdio: ['ignore', 'pipe', 'inherit'] })
    let text = ''
    child.stdout.on('data', (some) => { text += some })
    child.on('close', (code) => (code === 0 ? done(JSON.parse(text) as Told) : fail(new Error(`part ${k} stopped`))))
  })))
  const faults = all.flatMap((t) => t.faults)
  const arrows = all.reduce((sum, t) => sum + t.arrows, 0)
  const seen: Record<string, number> = {}
  for (const t of all) for (const [kind, n] of Object.entries(t.seen)) seen[kind] = (seen[kind] ?? 0) + n
  if (arrows !== ARROWS) faults.push(`only ${arrows} arrows were compared`)
  // A comparison that never meets a kind of answer says nothing about it.
  const kinds = ['owner nobody', 'owner one', 'owner many', 'sure true', 'sure false', ...[1, 2, 3, 4, 5].map((n) => `${n} plans`),
    ...[0, 1, 2, 3, 4, 5].flatMap((g) => [`goal ${g} true`, `goal ${g} false`]), ...['ok', 'too-short', 'scribble', 'too-far'].map((d) => `drawing ${d}`)]
  for (const kind of kinds) if ((seen[kind] ?? 0) < 100) faults.push(`"${kind}" came up ${seen[kind] ?? 0} times, which is too few to compare`)
  console.log(faults.length ? `${faults.slice(0, 10).join('\n')}\n${faults.length} faults` : `Rust and TypeScript gave the same answers for ${arrows} made-up arrows, seed ${constants.seed}`)
  process.exitCode = faults.length ? 1 : 0
}
