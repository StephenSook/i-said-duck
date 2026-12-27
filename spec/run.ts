// Runs both room models: Room.tla with a server, Nearby.tla without. Every planted fault must be found by the rule named here, and the real model must pass.
//   pnpm spec            check, and compare each failure with the saved one in spec/traces
//   pnpm spec --save     write the failures again
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const TOOL = {
  url: 'https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar',
  sha256: '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88',
}
const SAFE = ['NoEarlyLeak', 'AnswerKeepsItsWording', 'OneAnswerPerSeat', 'NeverStuck']
const SAFE_NEARBY = ['NoOpenBeforeSignedList', 'OneListForEveryone', 'NobodyStillDrawing']
/** `nearby` is set for Nearby.tla: which seats are fake, and the rules to check. */
type Job = { name: string; bug: string; seats: 'Five' | 'Three'; live: boolean; finds: string | null; save?: boolean; nearby?: { fakes: 'Nobody' | 'One'; rules: string[] } }
const JOBS: Job[] = [
  { name: 'room', bug: 'none', seats: 'Five', live: false, finds: null },
  { name: 'room-finishes', bug: 'none', seats: 'Three', live: true, finds: null },
  { name: 'early-send', bug: 'early-send', seats: 'Five', live: false, finds: 'NoEarlyLeak', save: true },
  { name: 'late-answer', bug: 'late-answer', seats: 'Five', live: false, finds: 'AnswerKeepsItsWording', save: true },
  { name: 'second-answer', bug: 'second-answer', seats: 'Five', live: false, finds: 'OneAnswerPerSeat', save: true },
  { name: 'no-timeout', bug: 'no-timeout', seats: 'Five', live: false, finds: 'NeverStuck', save: true },
  { name: 'no-timeout-finishes', bug: 'no-timeout', seats: 'Three', live: true, finds: 'RoomCanFinish' },
  nearby('nearby', 'none', null),
  nearby('nearby-opens-unsigned', 'opens-unsigned', 'NoOpenBeforeSignedList'),
  nearby('nearby-signs-two', 'signs-two', 'OneListForEveryone'),
  // The first version of the plan: a phone opened when the coach's device said the others had dropped.
  nearby('nearby-believes-dropouts', 'believes-dropouts', 'NoOpenBeforeSignedList'),
  // What the phone does today. Stephen found it on December 27, and the fix is not agreed yet.
  nearby('nearby-made-up-locks', 'made-up-locks', 'NobodyStillDrawing'),
  // Not faults. These are the cheats the plan says we cannot stop, and the checker must find them too.
  nearby('nearby-cannot-stop-fake-phone', 'none', 'OneListForEveryone', 'One'),
  nearby('nearby-cannot-stop-taps', 'none', 'SameListEvenAfterTaps', 'Nobody', ['SameListEvenAfterTaps']),
]

function nearby(name: string, bug: string, finds: string | null, fakes: 'Nobody' | 'One' = 'Nobody', rules = SAFE_NEARBY): Job {
  return { name, bug, seats: 'Five', live: false, finds, save: finds !== null, nearby: { fakes, rules } }
}

const settings = (j: Job) => [
  'SPECIFICATION Spec', 'CHECK_DEADLOCK FALSE', 'CONSTANTS', ...[1, 2, 3, 4, 5].map((n) => `  s${n} = s${n}`), `  Seats <- ${j.seats}`, `  Bug = "${j.bug}"`,
  ...(j.nearby ? [`  Fakes <- ${j.nearby.fakes}`, 'VIEW round', 'SYMMETRY AnyOrder', 'INVARIANTS', ...j.nearby.rules.map((r) => `  ${r}`)] : j.live ? ['PROPERTY RoomCanFinish'] : ['VIEW room', 'SYMMETRY AnyOrder', 'INVARIANTS', ...SAFE.map((r) => `  ${r}`)]),
].join('\n') + '\n'

async function tool(): Promise<string> {
  const path = join('spec', '.tools', 'tla2tools.jar')
  if (!existsSync(path)) {
    const reply = await fetch(TOOL.url)
    if (!reply.ok) throw new Error(`could not download the TLA+ tool: ${reply.status}`)
    mkdirSync(join('spec', '.tools'), { recursive: true })
    writeFileSync(path, Buffer.from(await reply.arrayBuffer()))
  }
  const found = createHash('sha256').update(readFileSync(path)).digest('hex')
  if (found !== TOOL.sha256) { rmSync(path); throw new Error('the TLA+ tool does not match its pinned checksum, so it was removed') }
  return resolve(path)
}

/** The steps of a failure, read from the checker's own output. */
function events(log: string, nearby: boolean) {
  return [...log.matchAll(/\/\\ last = \[([^\]]*)\]/g)].map((m) => {
    const field = (name: string) => m[1]!.match(new RegExp(`${name} \\|-> "?(\\w+)"?`))?.[1] ?? ''
    const seat = Number(field('seat').replace('s', ''))
    if (nearby) return { step: field('step'), seat, list: Number(field('list')), full: field('full') === 'TRUE', right: [...(m[1]!.match(/right \|-> \{([^}]*)\}/)?.[1] ?? '').matchAll(/\d/g)].map(Number) }
    return { step: field('step'), seat, try: Number(field('try')), drawnFor: Number(field('drawnFor')) }
  }).filter((e) => e.step !== 'Start')
}

const dir = mkdtempSync(join(tmpdir(), 'duck-spec-'))
function check(jar: string, j: Job, workers: number): Promise<{ ok: boolean; say: string }> {
  const config = join(dir, `${j.name}.cfg`)
  writeFileSync(config, settings(j))
  // The tool unpacks its library into the temp folder, so runs side by side need one each or they read half-written files.
  const temp = join(dir, `${j.name}-temp`)
  mkdirSync(temp)
  const args = [`-Djava.io.tmpdir=${temp}`, '-XX:+UseParallelGC', `-Xmx${workers > 1 ? 3 : 1}g`, '-cp', jar, 'tlc2.TLC', '-workers', String(workers), '-metadir', join(dir, j.name), '-config', config, j.nearby ? 'MCNearby.tla' : 'MCRoom.tla']
  return new Promise((done) => {
    const started = Date.now()
    const java = spawn('java', args, { cwd: 'spec' })
    let log = ''
    java.stdout.on('data', (d) => { log += d })
    java.stderr.on('data', (d) => { log += d })
    java.on('error', () => done({ ok: false, say: `${j.name}: java did not start` }))
    java.on('close', () => {
      const states = Number((log.match(/([\d,]+) distinct states found/g)?.at(-1) ?? '0').replace(/\D/g, ''))
      const broken = log.match(/Invariant (\w+) is violated/)?.[1] ?? (/Temporal properties were violated/.test(log) ? 'RoomCanFinish' : null)
      const clean = log.includes('No error has been found')
      const time = `${states} states, ${((Date.now() - started) / 1000).toFixed(1)}s`
      if (!j.finds) return done(clean && !broken && states > 100 ? { ok: true, say: `${j.name}: every rule holds, ${time}` } : { ok: false, say: `${j.name}: ${broken ?? 'did not finish'}\n${log.slice(-700)}` })
      if (broken !== j.finds) return done({ ok: false, say: `${j.name}: should break ${j.finds}, got ${broken ?? 'nothing'}\n${log.slice(-700)}` })
      if (j.save) {
        const text = JSON.stringify({ madeUp: true, about: 'Written by pnpm spec --save. The shortest way the checker found to break the rule.', bug: j.bug, breaks: broken, steps: events(log, !!j.nearby) }, null, 1) + '\n'
        const file = join('spec', 'traces', `${j.name}.json`)
        if (process.argv.includes('--save')) writeFileSync(file, text)
        else if (!existsSync(file) || readFileSync(file, 'utf8') !== text) return done({ ok: false, say: `${j.name}: the failure is not the one saved in ${file}` })
      }
      done({ ok: true, say: `${j.name}: found by ${broken}, ${time}` })
    })
  })
}

try {
  execFileSync('java', ['-version'], { stdio: 'ignore' })
  const jar = await tool()
  const spare = Math.max(2, Math.min(6, availableParallelism() - 2))
  const results = await Promise.all(JOBS.map((j) => check(jar, j, j.name === 'room' ? spare : 1)))
  for (const r of results) console.log(r.say)
  const bad = results.filter((r) => !r.ok).length
  console.log(bad ? `spec: ${bad} of ${results.length} failed` : `spec ok, ${results.length} runs`)
  process.exitCode = bad ? 1 : 0
} finally {
  rmSync(dir, { recursive: true, force: true })
}
