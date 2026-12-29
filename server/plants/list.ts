// Thirty leaks, written down before the first run. `node server/plants/run.ts` plants each one in a copy of the repo and runs our checks.
// Planned by the same agent that ran them, after it had read the tests. A stranger would have picked others.
import { readFileSync } from 'node:fs'

export type Plant = {
  id: string
  where: 'sockets' | 'web requests' | 'public files' | 'saved sessions' | 'viewFor' | 'match files' | 'walls'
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
const match = 'server/src/match.ts'
const push = 'scripts/push_season.ts'
const wall = 'contracts/src/walls.ts'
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
      [room, '  async create(id: string): Promise<RoomCreated> {', '  peek() { return JSON.stringify(this.saved?.state ?? null) }\n\n  async create(id: string): Promise<RoomCreated> {'],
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
      [room, '  async create(id: string): Promise<RoomCreated> {', '  locked() { return this.saved?.state.now.answers.length ?? 0 }\n\n  async create(id: string): Promise<RoomCreated> {'],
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

  // Match files and their switch. Written after the tests of December 28, by the same agent, so they are not part of the thirty.
  { id: 'M1', where: 'match files', what: 'The rounds of live rooms get an address beside the solo files',
    edits: [[match, '|| !SOLO_FILES.includes(name))', "|| !(name === 'rooms' || SOLO_FILES.includes(name)))"], [match, 'read(db, version, `solo/${name}`)', "read(db, version, name === 'rooms' ? name : `solo/${name}`)"]] },
  { id: 'M2', where: 'match files', what: 'Solo files still answer when the switch is off',
    edits: [[match, "if (mode !== 'on') return empty(mode === 'off' ? 404 : 503)", "if (mode === 'unknown') return empty(503)"]] },
  { id: 'M3', where: 'match files', what: 'Pages are still told to load the match files when the switch is off',
    edits: [[match, "    const { version } = await askSwitch(db)\n", "    const version = await db.prepare(\"SELECT value FROM settings WHERE name = 'MATCH_VERSION'\").first<string>('value').catch(() => null)\n"]] },
  { id: 'M4', where: 'match files', what: 'New rooms still play match rounds when the switch is off',
    edits: [[match, "|| row.mode !== 'match' || !row.ready", "|| (row.mode !== 'match' && !!wanted) || !row.ready"]] },
  { id: 'M5', where: 'match files', what: 'An open room plays on when the switch is off',
    edits: [[room, "if (await this.allowed() === 'yes') await this.hear(ws, raw)", 'await this.hear(ws, raw)']] },
  { id: 'M6', where: 'match files', what: 'An open room where nobody does anything never looks at the switch',
    edits: [[room, 'times.push(Date.now() + WATCH)', 'times.push(expires)']] },
  { id: 'M7', where: 'match files', what: 'A phone that comes back is let into a match room when the switch is off',
    edits: [[room, "if (!this.saved || go !== 'yes') {", "if (!this.saved || go === 'paused') {"]] },
  { id: 'M8', where: 'match files', what: 'A saved match session still opens when the switch is off',
    edits: [[saved, 'row?.from_match !== 1', 'row?.from_match !== 2']] },
  { id: 'M9', where: 'match files', what: 'Every page runs through our server code again',
    edits: [['server/wrangler.jsonc', '["/api/*", "/solo/*"]', '["/*"]']] },
  { id: 'M10', where: 'match files', what: 'A browser may keep a solo file',
    edits: [[match, "status, headers: { 'cache-control': 'no-store',", "status, headers: { 'cache-control': status === 200 ? 'max-age=60' : 'no-store',"]] },
  { id: 'M11', where: 'match files', what: 'Match files stay on after judging ends',
    edits: [[match, '  if (Date.now() >= MATCH_ENDS) return off\n', ''], [match, 'if (Date.now() >= MATCH_ENDS || row.mode', 'if (row.mode']] },
  { id: 'M12', where: 'match files', what: 'A setting that is nearly right turns match files on',
    edits: [[match, "row.mode !== 'match'", "row.mode?.trim().toLowerCase() !== 'match'"]] },
  { id: 'M13', where: 'match files', what: 'The upload lets a player name through',
    edits: [[push, 'if (scanText(name, text, list)', 'if (scanText(name, text, [])']] },
  { id: 'M14', where: 'match files', what: 'The upload lets a time of day through',
    edits: [[push, 'textFaults(JSON.parse(text)).length)', 'textFaults(JSON.parse(text)).length < 0)']] },
  { id: 'M15', where: 'match files', what: 'An upload that arrives short is used all the same',
    edits: [[push, 'there.size !== upload.size || ', 'false && ']] },
  { id: 'M16', where: 'match files', what: 'A version whose upload was never checked, or was deleted, still answers',
    edits: [[match, '|| !row.ready ', '']] },
  { id: 'M17', where: 'match files', what: 'The upload takes a player who stands off the map',
    edits: [[push, '  if (off.length) throw', '  if (off.length > 99) throw']] },
  { id: 'M18', where: 'match files', what: 'A room of a deleted version opens again with the next upload',
    edits: [[room, 'askSwitch(this.env.DB, this.saved.match)', 'askSwitch(this.env.DB)']] },
  { id: 'M19', where: 'match files', what: 'A save that began before delete-everything brings the session back',
    edits: [[saved, 'AND (?9 IS NULL OR EXISTS (SELECT 1 FROM match_versions WHERE version = ?9 AND ready = 1))', 'AND (?9 IS NULL OR 1)']] },
  { id: 'M20', where: 'match files', what: 'An upload that was running puts match files back after delete-everything',
    edits: [[push, ' WHERE ${open};`', ' WHERE (1 OR ${open});`']] },
  { id: 'M21', where: 'match files', what: 'An upload that was running opens its deleted version again',
    edits: [[push, 'WHERE version = ${v} AND ready = 0;', 'WHERE version = ${v};']] },
  { id: 'M22', where: 'match files', what: 'delete-everything marks the versions last, so an upload can write behind it',
    edits: [['scripts/delete_everything.ts', "  'UPDATE match_versions SET ready = -1;',\n", ''], ['scripts/delete_everything.ts', "  'DELETE FROM match_files;',\n", "  'DELETE FROM match_files;',\n  'UPDATE match_versions SET ready = -1;',\n"]] },
  { id: 'M23', where: 'match files', what: 'The upload holds every point against the largest map',
    edits: [['scripts/on_map.ts', 'sizes.get(String(map)))', '[...sizes.values()].sort((a, b) => b.w - a.w)[0])']] },
  { id: 'M24', where: 'match files', what: 'The upload checks players and spots, and no other points',
    edits: [['scripts/on_map.ts', '.some(([key, child]) => wrong(', ".some(([key, child]) => key !== 'cells' && wrong("]] },
  // What happens when the switch does not answer.
  { id: 'P1', where: 'match files', what: 'An open room plays on when the switch does not answer',
    edits: [[room, "    // Kept in storage, because the room may be put to sleep in the middle of a pause.", "    if (Date.now() > 0) return 'yes'\n    // Kept in storage, because the room may be put to sleep in the middle of a pause."]] },
  { id: 'P2', where: 'match files', what: 'An open room closes for good at the first question without an answer',
    edits: [[room, "ws.close(PAUSED, 'Reconnecting.')\n    void", "ws.close(4004, 'This room has closed.')\n    void"]] },
  { id: 'P3', where: 'match files', what: 'A paused room never asks again by itself',
    edits: [[room, 'Math.min(Date.now() + ASK_AGAIN, since + GIVE_UP, this.saved.expires)', 'this.saved.expires']] },
  { id: 'P4', where: 'match files', what: 'A paused room waits for ever',
    edits: [[room, 'Date.now() - since >= GIVE_UP', 'Date.now() - since >= GIVE_UP * 1000']] },
  { id: 'P5', where: 'match files', what: 'Two short faults count as one long one',
    edits: [[room, "if (kv.get('silent') !== undefined) kv.delete('silent')", '']] },
  { id: 'P6', where: 'match files', what: 'A paused room stays paused when the switch says off',
    edits: [[room, "      if (mode === 'on') return 'yes'\n      this.sendAway()\n      return 'off'\n", "      if (mode === 'on') return 'yes'\n      if (this.ctx.getWebSockets().length) { this.sendAway(); return 'off' }\n      return 'paused'\n"]] },
  { id: 'P7', where: 'match files', what: 'A paused room does not notice that judging has ended',
    edits: [[match, '  if (Date.now() >= MATCH_ENDS) return off\n', '']] },
  { id: 'P8', where: 'match files', what: 'New rooms and pages use match files when the switch does not answer',
    edits: [[match, "  } catch { return { mode: 'unknown', version: null } }", "  } catch { return { mode: 'on', version: wanted ?? 'v1' } }"]] },
  { id: 'P9', where: 'match files', what: 'A saved match session opens when the switch does not answer',
    edits: [[saved, "if (mode === 'unknown') return refuse(503, 'session', 'Saved sessions are not answering.', 'Wait a minute and try again.')", "if (mode === 'unknown') return null"]] },

  // Arrows and walls.
  { id: 'A1', where: 'walls', what: 'A live room and a saved session take an arrow through a wall',
    edits: [[rules, 'if (behindWall(draft.path, scene, floors))', 'if (!scene && behindWall(draft.path, scene, floors))']] },
  { id: 'A2', where: 'walls', what: 'A player who stands on a wall cannot leave it with the hop the page drew',
    edits: [[wall, 'if (near && apart(a, b)', 'if (near && walls.length > 999 && apart(a, b)']] },
  { id: 'A3', where: 'walls', what: 'A walk from the list is refused where it joins the dot at a wall',
    edits: [[wall, 'const first = i === 1 && same(b, to)', 'const first = i === 99 && same(b, to)']] },
  { id: 'A4', where: 'walls', what: 'Any hop of half a metre may cross a thin wall',
    edits: [[wall, 'if (near && apart(a, b) - apart(a, near) < 1e-6 && beside(a, ground, HOP).some((p) => apart(p, b) < 1e-6))', 'if (near && apart(a, b) <= HOP && !walls.some((w) => insideWall(b, w)))']] },
  { id: 'A5', where: 'walls', what: 'Any small step may join two whole metres, so a chain of them crosses a thin wall',
    edits: [[wall, 'if (!first && !last) return true', 'if (!first && !last && i > 999) return true'], [wall, 'return same(from, to) ? !last : ', 'return same(from, to) ? false : ']] },
  { id: 'A6', where: 'walls', what: 'A match room forgets the walls that were uploaded',
    edits: [[room, '{ ...this.tools(), floors })', '{ ...this.tools(), floors: floors.slice(99) })']] },
  { id: 'A7', where: 'walls', what: 'A visitor of a saved match session is not held to its walls',
    edits: [[saved, 'row.from_match === 1 ? await visitorFloors(', 'row.from_match === 2 ? await visitorFloors(']] },
  { id: 'A8', where: 'walls', what: 'A match round is held to the walls of the made-up map with the same name',
    edits: [['server/src/floors.ts', ' && f.madeUp === scene.madeUp', '']] },
  { id: 'A9', where: 'walls', what: 'After a new upload, an arrow that a page drew on the other map is refused',
    edits: [[room, '(await askSwitch(this.env.DB)).version !== version', '(await askSwitch(this.env.DB)).version === null']] },
  { id: 'A10', where: 'walls', what: 'Walls that cannot be read cost a player the arrow',
    edits: [[match, "logFailure('lock, read the walls', e)\n    return null", "logFailure('lock, read the walls', e)\n    throw e"]] },
  { id: 'A11', where: 'walls', what: 'The refusal does not say what to do',
    edits: [[rules, "fix: 'Drag from your dot and go around it.'", "fix: ''"]] },
  { id: 'A12', where: 'walls', what: 'A room that was open before the rule loses an arrow it had taken',
    edits: [[rules, '[...now.answers, {', '[...now.answers.filter((a) => !behindWall(a.path, record.scene)), {']] },
  { id: 'A13', where: 'walls', what: 'Solo and the live room use two rules',
    edits: [['web/src/local/room.ts', 'if (throughWall(msg.draft.path, room.content.world)) {', 'if (msg.draft.path.length > 2 && throughWall(msg.draft.path, room.content.world)) {']] },
  { id: 'A14', where: 'walls', what: 'The page of a saved session hides what the server said to do',
    edits: [['web/src/local/session.ts', "return said.why + ' ' + said.fix", 'return undefined']] },
  { id: 'A15', where: 'walls', what: 'A room reads its walls again for every arrow',
    edits: [[room, "kv.put('floors', floors)", 'void floors']] },
  { id: 'A16', where: 'walls', what: 'A visitor with an older page loses an arrow to a newer map',
    edits: [[saved, 'for (const one of older.results) {', 'for (const one of older.results.slice(99)) {']] },
  { id: 'A17', where: 'walls', what: 'The last step of a walk from the list is refused at its place',
    edits: [[wall, 'const last = places.some(', 'const last = i > 999 && places.some(']] },
]
