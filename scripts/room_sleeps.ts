// pnpm rooms:sleep   Does an idle room with five phones really sleep? It runs the real room on this computer and counts how often the room is built in memory.
// It needs about two minutes, because it waits as long as real phones would. It never uses the live site.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ClientMsg, RoomCreated, ServerMsg, View } from '@duck/contracts'
import { MADE_UP } from '../server/src/rounds.ts'
import { PING_MS } from '../web/src/net/dial.ts'

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
const freePort = () => new Promise<number>((done) => {
  const probe = createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address() as { port: number }; probe.close(() => done(port)) })
})
const kept = mkdtempSync(join(tmpdir(), 'duck-sleep-'))
const server = join(import.meta.dirname, '../server')
const site = `127.0.0.1:${await freePort()}`
const wrangler = spawn(process.execPath, [
  join(server, 'node_modules/wrangler/bin/wrangler.js'), 'dev', 'sleep/worker.ts', '--local', '--ip', '127.0.0.1', '--port', site.split(':')[1]!,
  '--inspector-port', String(await freePort()), '--persist-to', kept, '--assets', 'http', '--show-interactive-dev-session=false',
], { cwd: server, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''
wrangler.stdout.on('data', (d) => { log += d })
wrangler.stderr.on('data', (d) => { log += d })
const built = () => log.split('room woke').length - 1

const lines: WebSocket[] = []
let pongs = 0
async function join1(roomId: string, hello: ClientMsg) {
  const ws = new WebSocket(`ws://${site}/api/rooms/${roomId}/socket`)
  lines.push(ws)
  let view: View | null = null
  ws.onmessage = (e) => {
    if (e.data === 'pong') return void pongs++
    const msg = JSON.parse(String(e.data)) as ServerMsg
    if (msg.type === 'view') view = msg.view
  }
  ws.onopen = () => ws.send(JSON.stringify(hello))
  const until = async (done: (v: View) => boolean) => {
    for (let i = 0; i < 100; i++) { if (view && done(view)) return; await pause(100) }
    throw Error('the room did not answer')
  }
  await until(() => true)
  return { say: (msg: ClientMsg) => ws.send(JSON.stringify(msg)), until }
}

const wrong: string[] = []
const expectBuilt = (what: string, got: number, want: number) => {
  console.log(`${got === want ? 'ok    ' : 'WRONG '} ${what}: built ${got} times, expected ${want}`)
  if (got !== want) wrong.push(what)
}
/** Real phones ask "are you there" every 15 seconds. The answer must not wake the room. */
async function idle(ms: number) {
  const before = built()
  const heard = pongs
  let asked = 0
  const end = performance.now() + ms
  for (let left = ms; left > 0; left = end - performance.now()) {
    await pause(Math.min(PING_MS, left))
    for (const ws of lines) { ws.send('ping'); asked++ }
  }
  await pause(1000)
  if (performance.now() < end) throw Error('the wait was shorter than it says')
  if (pongs - heard !== asked || lines.some((ws) => ws.readyState !== WebSocket.OPEN)) wrong.push('every phone stays connected and gets its answers')
  return built() - before
}

try {
  for (let i = 0; ; i++) {
    if (await fetch(`http://${site}/api/health`).then((r) => r.ok, () => false)) break
    if (i > 120) throw Error('the local server did not start')
    await pause(500)
  }
  const room = await (await fetch(`http://${site}/api/rooms`, { method: 'POST' })).json() as RoomCreated
  const coach = await join1(room.roomId, { type: 'hello', token: room.coachToken })
  for (const seatCode of room.seatCodes) await join1(room.roomId, { type: 'hello', seatCode })
  expectBuilt('opening the room and six screens joining', built(), 1)

  expectBuilt('45 idle seconds before the coach starts', await idle(45_000), 0)
  let before = built()
  coach.say({ type: 'pick', habitId: MADE_UP.habits[0]!.id })
  await coach.until((v) => v.phase === 'writing')
  expectBuilt('the next message finds it asleep', built() - before, 1)

  coach.say({ type: 'seal', roundId: 'round-1', wording: 'Somebody clear the low road first.', goals: [{ who: 'one', how: 'clear-with-ability', grade: 'best' }] })
  await coach.until((v) => v.phase === 'coach-waiting')
  // The room sets one alarm, for when the coach may reveal without all five.
  expectBuilt('60 idle seconds while nobody draws, with one alarm after 30', await idle(60_000), 1)
  before = built()
  coach.say({ type: 'reveal', roundId: 'round-1' })
  await coach.until((v) => v.phase === 'revealed')
  expectBuilt('the reveal finds it asleep', built() - before, 1)
} catch (e) {
  wrong.push(e instanceof Error ? e.message : 'broke')
} finally {
  for (const ws of lines) ws.close()
  // On Windows only the whole tree stops the runtime that wrangler started.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(wrangler.pid), '/t', '/f'], { stdio: 'ignore' })
  else wrangler.kill()
  await pause(1500)
  try { rmSync(kept, { recursive: true, force: true }) } catch { /* Windows can hold a file a little longer. It is a folder for temporary files. */ }
}
console.log(wrong.length ? `room sleeps failed: ${wrong.join('. ')}` : 'room sleeps ok')
process.exit(wrong.length ? 1 : 0)
