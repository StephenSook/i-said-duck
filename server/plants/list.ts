// Thirty leaks, written down before the first run. `node server/plants/run.ts` plants each one in a copy of the repo and runs our checks.
// Planned by the same agent that ran them, after it had read the tests. A stranger would have picked others.
import { readFileSync } from 'node:fs'

export type Plant = {
  id: string
  where: 'sockets' | 'web requests' | 'public files' | 'saved sessions' | 'viewFor'
  what: string
  /** [file, the text that is there once, what takes its place] */
  edits?: [file: string, find: string, put: string][]
  /** A file that should never have been put on the public site. */
  add?: [file: string, text: () => string]
}

const view = 'server/src/view.ts'
const room = 'server/src/room.ts'
const rules = 'server/src/rules.ts'
const index = 'server/src/index.ts'
const saved = 'server/src/sessions.ts'
const page = 'web/src/main.tsx'
const KEY = 'planted-key-000000000'
const live = () => JSON.parse(readFileSync('server/rounds/made-up.json', 'utf8')) as { scenes: { scene: object }[] }

export const PLANTS: Plant[] = [
  { id: 'S1', where: 'sockets', what: 'Every screen gets a message the moment somebody locks',
    edits: [[room, "if (msg.type === 'lock' || msg.type === 'reason') this.show", "if (msg.type === 'reason') this.show"]] },
  { id: 'S2', where: 'sockets', what: 'A player who tries to reveal is told how many have locked',
    edits: [[rules, "'Only the coach can do that.', 'Wait for the coach.'", "'Only the coach can do that.', `Wait for the coach. ${now.answers.length} of 5 have locked.`"]] },
  { id: 'S3', where: 'sockets', what: 'A stranger with a wrong key is refused, and still gets the big screen\'s view',
    edits: [[room, "if (!seat) return this.refuse(ws, {", "if (!seat) this.send(ws, { type: 'view', view: this.view('screen', this.saved!.state, this.rounds) })\n        if (!seat) return this.refuse(ws, {"]] },
  { id: 'S4', where: 'sockets', what: 'The secret in the seal is the room id, so anyone can try every goal against the seal before the reveal',
    edits: [[room, 'now: Date.now(), salt: secret,', 'now: Date.now(), salt: () => this.saved!.state.id,']] },
  { id: 'S5', where: 'sockets', what: 'A player who taps a wrong word is told which words the others tapped',
    edits: [[rules, "'That word is not in the sentence.', 'Tap a word in the sentence.'", "'That word is not in the sentence.', `Others tapped ${now.reasons.map((r) => r.reason.word).join(', ')}.`"]] },

  { id: 'W1', where: 'web requests', what: 'The room address answers with everything the room holds',
    edits: [
      [index, "    const room = pathname.match(", "    const open = pathname.match(/^\\/api\\/rooms\\/([\\w-]{22})$/)?.[1]\n    if (open) return new Response(await env.ROOMS.getByName(open).peek())\n    const room = pathname.match("],
      [room, '  create(id: string): RoomCreated {', '  peek() { return JSON.stringify(this.saved?.state ?? null) }\n\n  create(id: string): RoomCreated {'],
    ] },
  { id: 'W2', where: 'web requests', what: 'The health page lists the live habits with their later counts',
    edits: [
      [index, 'json({ build: env.BUILD_ID })', 'json({ build: env.BUILD_ID, habits: MADE_UP.habits })'],
      [index, "import { sessions } from './sessions.ts'", "import { sessions } from './sessions.ts'\nimport { MADE_UP } from './rounds.ts'"],
    ] },
  { id: 'W3', where: 'web requests', what: 'Opening a room also hands over its rounds, with the spot, the time of entry and the later counts',
    edits: [[room, 'return { roomId: id, coachToken: keys.coach, screenCode: keys.screenCode, seatCodes: codes }', 'return { roomId: id, coachToken: keys.coach, screenCode: keys.screenCode, seatCodes: codes, rounds: this.rounds } as RoomCreated']] },
  { id: 'W4', where: 'web requests', what: 'A coach who saves too early is refused, and the refusal holds the arrows so far',
    edits: [[room, "'This session is not finished.', 'Write the last line first.'", "'This session is not finished.', `Write the last line first. ${JSON.stringify(this.saved.state.now.answers)}`"]] },
  { id: 'W5', where: 'web requests', what: 'The socket address, opened as a page, says how many have locked',
    edits: [
      [index, "return refuse(426, 'upgrade', 'This address is for the live room.', 'Open the room page.')", "return refuse(426, 'upgrade', 'This address is for the live room.', `Open the room page. ${await env.ROOMS.getByName(room).locked()} of 5 have locked.`)"],
      [room, '  create(id: string): RoomCreated {', '  locked() { return this.saved?.state.now.answers.length ?? 0 }\n\n  create(id: string): RoomCreated {'],
    ] },

  { id: 'F1', where: 'public files', what: 'A page imports the rounds that only live rooms may use',
    edits: [
      [page, "import './style.css'\n", "import rounds from '../../server/rounds/made-up.json' with { type: 'json' }\nimport './style.css'\n"],
      [page, 'const PAGES = {', 'Object.assign(window, { rounds })\nconst PAGES = {'],
    ] },
  { id: 'F2', where: 'public files', what: 'The next live round lies in a public file under another name, with the spot and the time of entry',
    add: ['web/public/next-round.json', () => { const s = live().scenes[0]!; return JSON.stringify({ ...s, habitId: 'next', similarId: 'after', scene: { ...s.scene, id: 'next' } }) }] },
  { id: 'F3', where: 'public files', what: 'The reply that opened a room is left in a public file, with the coach\'s key and all five seat codes',
    add: ['web/public/room.json', () => JSON.stringify({ roomId: `${KEY}r`, coachToken: `${KEY}c`, screenCode: `${KEY}s`, seatCodes: [1, 2, 3, 4, 5].map((n) => KEY + n) })] },
  { id: 'F4', where: 'public files', what: 'A finished live session is left in a public file',
    add: ['web/public/session.json', () => JSON.stringify({ id: `${KEY}i`, rounds: [{ id: 'round-1', scene: live().scenes[0]!.scene, sealedAt: new Date().toISOString(), answers: [{ seat: 1, path: [{ x: 1, y: 1 }, { x: 9, y: 1 }] }] }], savedAt: new Date().toISOString() })] },
  { id: 'F5', where: 'public files', what: 'A page loads the room\'s own code later, the way our pages load each other',
    edits: [[page, 'const PAGES = {', "void import('../../server/src/view.ts').then((m) => Object.assign(window, m))\nconst PAGES = {"]] },

  { id: 'D1', where: 'saved sessions', what: 'The database keeps the whole finished round where only the question belongs',
    edits: [[saved, 'JSON.stringify(roundOnly(last))', 'JSON.stringify({ ...roundOnly(last), ...last })']] },
  { id: 'D2', where: 'saved sessions', what: 'The first reply also says what the last visitor drew',
    edits: [[saved, 'return row ? json({ id, round: JSON.parse(row.round) as Round } satisfies SessionClosed) : missing()', "const other = await db.prepare('SELECT draft FROM session_visitors WHERE session = ? ORDER BY n DESC LIMIT 1').bind(id).first()\n  return row ? json({ id, round: JSON.parse(row.round) as Round, other } satisfies SessionClosed & { other: unknown }) : missing()"]] },
  { id: 'D3', where: 'saved sessions', what: 'A visitor\'s key from one session opens every other session',
    edits: [[saved, "WHERE token = ? AND session = ?').bind(fingerprint(token), id)", "WHERE token = ?').bind(fingerprint(token))"]] },
  { id: 'D4', where: 'saved sessions', what: 'A delete with a wrong key is refused, and the refusal names the room',
    edits: [[saved, "'Only the coach can delete this session.', \"Use the coach's own page.\"", "'Only the coach can delete this session.', `Use the coach's page of room ${row.room}.`"]] },
  { id: 'D5', where: 'saved sessions', what: 'A refused drawing is told when the players had to be at the spot',
    edits: [[saved, 'if (fault) return json(fault, 422)', "if (fault) {\n    const kept = await db.prepare('SELECT shown FROM session_rounds WHERE session = ? ORDER BY n DESC').bind(id).first<{ shown: string }>()\n    return json({ ...fault, fix: `${fault.fix} Be there by second ${(JSON.parse(kept!.shown) as Shown).entryAt}.` }, 422)\n  }"]] },

  { id: 'V1', where: 'viewFor', what: 'Every screen in the lobby sees the unused seat codes',
    edits: [[view, 'code: coach && !joined ? code : null', 'code: !joined ? code : null']] },
  { id: 'V2', where: 'viewFor', what: 'Every screen in the lobby sees the habits the coach can pick from',
    edits: [[view, 'habits: coach ? rounds.habits.map(earlyOnly) : null', 'habits: rounds.habits.map(earlyOnly)']] },
  { id: 'V3', where: 'viewFor', what: 'The coach sees the boxes of the later rounds before the reveal',
    edits: [[view, "boxes: boxes.filter((b) => b.part === 'early')", 'boxes']] },
  { id: 'V4', where: 'viewFor', what: 'The coach sees that the habit is dead before the reveal',
    edits: [[view, 'later: _later, state: _state, boxes, ...rest', 'later: _later, boxes, ...rest']] },
  { id: 'V5', where: 'viewFor', what: 'A player sees the first arrow that was locked, whoever drew it',
    edits: [[view, 'now.answers.find((a) => a.seat === role) ?? null', 'now.answers[0] ?? null']] },
  { id: 'V6', where: 'viewFor', what: 'A player sees the first reason that was given, whoever gave it',
    edits: [[view, 'now.reasons.find((r) => r.seat === role)?.reason ?? null', 'now.reasons[0]?.reason ?? null']] },
  { id: 'V7', where: 'viewFor', what: 'The end of the round on a phone is the moment the players enter',
    edits: [[view, "phase: 'drawing', round, mine:", "phase: 'drawing', round: { ...round, roundEndsAt: now.record!.entryAt }, mine:"]] },
  { id: 'V8', where: 'viewFor', what: 'Players see the round while the coach still writes',
    edits: [[view, "if (!coach) return { phase: 'waiting-for-coach' }", "if (role === 'screen') return { phase: 'waiting-for-coach' }"]] },
  { id: 'V9', where: 'viewFor', what: 'The big screen gets the coach\'s view, with her goals and the count of locks',
    edits: [[view, '  if (coach) {', "  if (coach || role === 'screen') {"]] },
  { id: 'V10', where: 'viewFor', what: 'A player who has not locked sees the arrow of the next seat that has',
    edits: [[view, 'now.answers.find((a) => a.seat === role) ?? null', 'now.answers.find((a) => a.seat >= Number(role)) ?? null']] },
]
