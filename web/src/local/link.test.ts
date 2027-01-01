import { seasonId } from '../source/index.ts'
import type { ClientMsg, View } from '@duck/contracts'
import { expect, it } from 'vitest'
import { connect, LATE_LOCK, OTHER_LOCK, UNSURE_LOCK, type Heard } from './link.ts'
import { keep } from './keep.ts'
import { parseServerMsg } from '@duck/contracts/parse'
import { readFileSync } from 'node:fs'

function fixture(name: string) {
  const file = new URL(`../../../contracts/fixtures/server/${name}.json`, import.meta.url)
  return parseServerMsg(JSON.parse(readFileSync(file, 'utf8')).msg)
}

function drawing(locked = false) {
  const page = fixture(locked ? 'view-drawing-locked' : 'view-drawing')
  if (page.type !== 'view' || page.view.phase !== 'drawing') throw Error('Expected a drawing')
  return page.view
}

function line(roomId = 'made-up') {
  const sent: ClientMsg[] = []
  let events!: Heard
  const link = connect({
    roomId, token: 'made-up', remember: false,
    dial: (_, heard) => {
      events = heard
      return { close() {}, send(msg) { if (msg.type !== 'hello') sent.push(msg) } }
    },
  })
  const greet = (role: 3 | 4 | 'coach' = 3) => {
    events.open()
    events.message({ type: 'welcome', role, token: 'made-up' })
  }
  return { sent, events, link, greet }
}

function coachRoom() {
  const room = line()
  const page = fixture('view-revealed')
  if (page.type !== 'view' || page.view.phase !== 'revealed') throw Error('Expected a reveal')
  const { now } = page.view
  const change = { type: 'coach-reading', roundId: now.id, coachReading: [2] } satisfies ClientMsg
  const corrected = { type: 'view' as const, view: { ...page.view, now: { ...now, coachReading: change.coachReading } } }
  room.greet('coach')
  room.events.message(page)
  return { ...room, change, page, corrected }
}

const goals = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }] as const

it('does not leave the reveal for a rewrite with no goal', () => {
  const { link, sent, change } = coachRoom()
  link.send({ type: 'seal', roundId: change.roundId, wording: 'Wait here.', goals: [] })
  expect(sent).toHaveLength(0)
  expect(link.get().fault).toContain('Pick')
})

it('cancels a waiting sentence before reconnecting', () => {
  const { link, events, greet, sent } = line()
  const page = fixture('view-writing')
  if (page.type !== 'view' || page.view.phase !== 'writing') throw Error('Expected writing')
  greet('coach')
  events.message(page)
  events.lost('left')
  link.send({ type: 'seal', roundId: page.view.roundId, wording: 'Wait here.', goals: [...goals] })
  expect(link.get().held).toBe(true)
  link.get().editWords!()
  expect(link.get().held).toBe(false)
  greet('coach')
  events.message(page)
  expect(sent).toHaveLength(0)
})

it('drops waiting words if only the habit changed while away', () => {
  const { link, events, greet, sent } = line()
  const page = fixture('view-writing')
  if (page.type !== 'view' || page.view.phase !== 'writing') throw Error('Expected writing')
  greet('coach')
  events.message(page)
  events.lost('left')
  link.send({ type: 'seal', roundId: page.view.roundId, wording: 'Wait here.', goals: [...goals] })
  expect(link.get().held).toBe(true)
  greet('coach')
  events.message({ type: 'view', view: { ...page.view, habit: { ...page.view.habit, id: 'different' } } })
  expect(link.get().held).toBe(false)
  expect(sent).toHaveLength(0)
})

it('sends the rewrite only after the room names the new round', () => {
  const { link, events, sent, change } = coachRoom()
  const next = fixture('view-writing-again')
  if (next.type !== 'view' || next.view.phase !== 'writing') throw Error('Expected writing')
  link.send({ type: 'seal', roundId: change.roundId, wording: 'Wait here.', goals: [...goals] })
  expect(sent.map(m => m.type)).toEqual(['next'])
  events.message(next)
  expect(sent[1]).toEqual({ type: 'seal', roundId: next.view.roundId, wording: 'Wait here.', goals })
  expect(link.get().advancedFrom).toBe(change.roundId)
  const other = coachRoom()
  other.events.message(next)
  expect(other.link.get().advancedFrom).toBeUndefined()
})

it('keeps the rewrite when another view of the same round comes first', () => {
  const { link, events, sent, change, page } = coachRoom()
  link.send({ type: 'seal', roundId: change.roundId, wording: 'Wait here.', goals: [...goals] })
  events.message(page) // a second coach tab made a new seat code
  expect(link.get()).toMatchObject({ waiting: true, advancedFrom: change.roundId })
  events.message(fixture('view-writing-again'))
  expect(sent.map(m => m.type)).toEqual(['next', 'seal'])
  expect(link.get().advancedFrom).toBe(change.roundId)
})

it('waits for the habit it picked, also when a player joins first', () => {
  const { link, events, greet, sent } = line()
  const page = fixture('view-writing')
  if (page.type !== 'view' || page.view.phase !== 'writing') throw Error('Expected writing')
  greet('coach')
  events.message(page)
  link.send({ type: 'pick', habitId: 'different' })
  events.message({ type: 'view', view: { ...page.view, seats: [1] } })
  expect(link.get().waiting).toBe(true)
  events.message({ type: 'view', view: { ...page.view, habit: { ...page.view.habit, id: 'different' } } })
  expect(link.get().waiting).toBe(false)
  link.send({ type: 'pick', habitId: 'gone' })
  events.message({ type: 'refused', field: 'habitId', why: 'No round.', fix: 'Pick another one.' })
  events.message(page)
  expect(link.get().waiting).toBe(false)
  link.send({ type: 'pick', habitId: 'different' })
  events.lost('left')
  greet('coach')
  events.message(page)
  expect(link.get().waiting).toBe(false)
  expect(sent).toHaveLength(3)
})

it('waits until the room has the sentence, also when a player joins first', () => {
  const { link, events, greet } = line()
  const page = fixture('view-writing')
  if (page.type !== 'view' || page.view.phase !== 'writing') throw Error('Expected writing')
  greet('coach')
  events.message(page)
  link.send({ type: 'seal', roundId: page.view.roundId, wording: 'Wait here.', goals: [...goals] })
  events.message({ type: 'view', view: { ...page.view, seats: [1] } })
  expect(link.get().waiting).toBe(true)
  events.message(fixture('view-coach-waiting'))
  expect(link.get().waiting).toBe(false)
})

it('recognizes its own advance after a lost writing reply without resending the words', () => {
  const { link, events, greet, sent, change } = coachRoom()
  link.send({ type: 'seal', roundId: change.roundId, wording: 'Wait here.', goals: [...goals] })
  events.lost('left')
  greet('coach')
  events.message(fixture('view-writing-again'))
  expect(sent.map(m => m.type)).toEqual(['next'])
  expect(link.get().advancedFrom).toBe(change.roundId)
})

it('never starts the next round after cancelling an offline rewrite', () => {
  const { link, events, greet, sent, page, change } = coachRoom()
  events.lost('left')
  link.send({ type: 'seal', roundId: change.roundId, wording: 'Wait here.', goals: [...goals] })
  link.get().editWords!()
  greet('coach')
  events.message(page)
  expect(sent).toHaveLength(0)
  expect(link.get().view?.phase).toBe('revealed')
})

it('warns a second tab with a draft even if it never tried to lock', () => {
  const id = 'd'.repeat(22)
  const { link, events, greet } = line(id)
  const view = drawing(true)
  const slot = `duck-draft-${id}-${view.round.id}-3-sample`
  keep(slot, { madeUp: true, hold: true, path: [] })
  greet()
  events.message({ type: 'view', view: { ...view, mine: null } })
  events.message({ type: 'view', view })
  expect(link.get().fault).toContain('Another tab')
  keep(slot, null)
})

function correcting() {
  const room = coachRoom()
  room.link.send(room.change)
  return room
}

it('keeps the reason that the room has when an older page comes back', () => {
  const { link, events, greet, sent } = line()
  const reason = { word: 'the turret', basis: 'chose-it', feel: 'guessing' } as const
  greet()
  events.message({ type: 'view', view: drawing(true) })
  events.lost('left')
  link.send({ type: 'reason', roundId: drawing().round.id, reason })
  greet()
  events.message({ type: 'view', view: { ...drawing(true), myReason: { ...reason, feel: 'sure' } } })
  expect(sent).toEqual([])
  expect(link.get().held).toBe(false)
  expect(link.get().fault).toContain('already sent a word')
})

it('only connects a live card to the reveal it followed', () => {
  const { link, events, greet } = line()
  greet()
  const page = fixture('view-revealed-feel')
  if (page.type !== 'view' || page.view.phase !== 'revealed') throw Error('Expected a reveal')
  events.message(page)
  events.message(fixture('view-finished'))
  expect(link.get().view).toMatchObject({ roundId: page.view.now.id })
  events.lost('left')
  greet()
  events.message(fixture('view-finished'))
  expect(link.get().view).not.toHaveProperty('roundId')
})

it('says a waiting word missed the reveal without sending it again', () => {
  const { link, events, greet, sent } = line()
  greet()
  events.message({ type: 'view', view: { ...drawing(true), myReason: null } })
  events.lost('left')
  link.send({ type: 'reason', roundId: drawing().round.id, reason: { word: 'Someone', basis: 'chose-it', feel: 'sure' } })
  expect(link.get().held).toBe(true)
  greet()
  const reveal = fixture('view-revealed-feel')
  if (reveal.type !== 'view' || reveal.view.phase !== 'revealed') throw Error('Expected a reveal')
  reveal.view.now.id = drawing().round.id
  reveal.view.now.reasons = reveal.view.now.reasons.filter(r => r.seat !== 3)
  events.message(reveal)
  expect(sent).toEqual([])
  expect(link.get().held).toBe(false)
  expect(link.get().fault).toMatch(/word came too late.*not counted/)
  events.lost('left')
  greet()
  events.message(reveal)
  expect(link.get().fault).toMatch(/word came too late/)
  events.message({ type: 'view', view: { phase: 'waiting-for-coach' } })
  expect(link.get().fault).toBeNull()
})

it('does not send a guess after the arrows open', () => {
  const { link, events, greet, sent } = line('made-up-late-guess')
  const { round } = drawing()
  greet()
  events.message({ type: 'view', view: { phase: 'guessing', round, aboutSeat: 4, myGuess: null } })
  events.lost('left')
  link.send({ type: 'guess', roundId: round.id, aboutSeat: 4, draft: locking().draft })
  greet()
  events.message(fixture('view-revealed'))
  expect(sent).toEqual([])
  expect(link.get().fault).toContain('before your guess was sent')
})

it('sends a waiting reason when the room has none', () => {
  const { link, events, greet, sent } = line()
  const reason = { word: 'the turret', basis: 'chose-it', feel: 'guessing' } as const
  const view = { ...drawing(true), myReason: null }
  greet()
  events.message({ type: 'view', view })
  events.lost('left')
  link.send({ type: 'reason', roundId: drawing().round.id, reason })
  greet()
  events.message({ type: 'view', view })
  expect(sent).toEqual([{ type: 'reason', roundId: drawing().round.id, reason }])
})

it('keeps a queued finish still through unrelated news and releases it on refusal', () => {
  const { link, events, greet, sent, page, change } = coachRoom()
  const finish = { type: 'finish', roundId: change.roundId, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' } as const
  events.lost('left')
  link.send(finish)
  greet('coach')
  events.message(page)
  events.message(page)
  expect(sent).toEqual([finish])
  expect(link.get()).toMatchObject({ held: false, waiting: true })
  events.message({ type: 'refused', field: 'when', why: 'Choose a time.', fix: 'Try again.' })
  expect(link.get()).toMatchObject({ held: false, waiting: false, fault: 'Choose a time. Try again.' })
})

it.each(['finish', 'next', 'coach-reading'] as const)('checks the reading before a waiting %s', type => {
  const { link, events, greet, sent, corrected, change } = coachRoom()
  const { roundId } = change
  const decision: ClientMsg = type === 'finish'
    ? { type, roundId, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
    : type === 'next' ? { type, roundId } : { type, roundId, coachReading: [1] }
  events.lost('left')
  link.send(decision)
  expect(sent).toEqual([])
  greet('coach')
  events.message(corrected)
  expect.soft(sent).toEqual([])
  expect(link.get()).toMatchObject({ waiting: false, held: false, fault: 'The reading changed. Check it again.' })
  events.lost('left')
  greet('coach')
  events.message(corrected)
  expect(sent).toEqual([])
  link.send({ type: 'next', roundId })
  expect(sent).toEqual([{ type: 'next', roundId }])
})

it.each([true, false])('rechecks a queued next round after a correction, undone = %s', undone => {
  const { link, events, greet, sent, page, corrected, change } = correcting()
  events.message(corrected)
  events.lost('left')
  const next = { type: 'next' as const, roundId: change.roundId }
  link.send(next)
  greet('coach')
  events.message(undone ? page : structuredClone(corrected))
  expect(sent).toEqual(undone ? [change] : [change, next])
  expect(link.get().held).toBe(false)
})

it('waits for the reading and undo, even across another view of the same round', () => {
  const { link, events, sent, change, page, corrected } = correcting()
  events.message(page)
  link.send(change)
  expect(sent).toEqual([change])
  expect(link.get()).toMatchObject({ waiting: true, view: page.view })
  events.message(corrected)
  expect(link.get()).toMatchObject({ waiting: false, view: corrected.view })
  const undo = { ...change, coachReading: null }
  link.send(undo)
  link.send(undo)
  expect(sent).toEqual([change, undo])
  expect(link.get()).toMatchObject({ waiting: true, view: corrected.view })
  events.message(page)
  expect(link.get()).toMatchObject({ waiting: false, view: page.view })
})

it.each(['role', 'phase', 'roundId', 'coachReading'])('can retry a correction refused for %s', field => {
  const { link, events, sent, change, page, corrected } = correcting()
  events.message({ type: 'refused', field, why: 'The room said no.', fix: 'Try again.' })
  events.message(page)
  expect(link.get()).toMatchObject({ waiting: false, fault: 'The room said no. Try again.', view: page.view })
  link.send(change)
  expect(sent).toEqual([change, change])
  events.message(corrected)
  expect(link.get()).toMatchObject({ waiting: false, fault: null, view: corrected.view })
})

it.each([true, false])('checks the greeting after a lost answer, saved = %s', saved => {
  const { link, events, sent, change, page, corrected, greet } = correcting()
  events.lost('left')
  greet('coach')
  events.message(saved ? corrected : page)
  expect(sent).toEqual([change])
  expect(link.get().waiting).toBe(false)
  if (saved) expect(link.get().fault).toBeNull()
  else {
    expect(link.get().fault).toContain('Try again')
    link.send(change)
    expect(sent).toEqual([change, change])
  }
})

it.each(['view-writing-again', 'view-finished'])('leaves an old correction behind on %s', name => {
  const { link, events, sent, change, greet } = correcting()
  events.lost('left')
  greet('coach')
  events.message(fixture(name))
  link.send(change)
  expect(sent).toEqual([change])
  expect(link.get()).toMatchObject({ waiting: false, fault: null })
})

it('accepts the room seat order and lets the coach retry a lost undo', () => {
  const { link, events, sent, change, corrected, greet, page } = correcting()
  events.message({ type: 'refused', field: 'coachReading', why: 'Try again.', fix: 'Pick seats.' })
  link.send({ ...change, coachReading: [3, 1] })
  const both = { ...corrected, view: { ...corrected.view, now: { ...corrected.view.now, coachReading: [1, 3] as const } } }
  events.message(parseServerMsg(both))
  expect(link.get().waiting).toBe(false)
  const undo = { ...change, coachReading: null }
  link.send(undo)
  events.lost('left')
  greet('coach')
  events.message(parseServerMsg(both))
  expect(link.get().fault).toContain('Try again')
  expect(sent).toHaveLength(3)
  link.send(undo)
  events.message(page)
  expect(sent.at(-1)).toEqual(undo)
  expect(link.get()).toMatchObject({ waiting: false, fault: null, view: page.view })
})

it.each(['offline', 'sent', 'still drawing', 'counted', 'refused'] as const)('reload before the reveal: %s', scenario => {
  const id = 'made-up-reload-' + scenario
  const first = line(id)
  const view = drawing()
  const roundId = view.round.id
  const { path, leaveAt, stamp, endLevel } = drawing(true).mine!
  const draft = { path, leaveAt, stamp, endLevel }
  first.greet()
  first.events.message({ type: 'view', view })
  if (scenario !== 'sent' && scenario !== 'refused') first.events.lost('left')
  first.link.send({ type: 'lock', roundId, draft })
  if (scenario === 'refused') first.events.message({ type: 'refused', field: 'draft', why: 'Too short.', fix: 'Draw again.' })
  first.link.close()
  const reveal = fixture('view-revealed')
  if (reveal.type !== 'view' || reveal.view.phase !== 'revealed') throw Error('Expected a reveal')
  reveal.view.now.id = roundId
  reveal.view.now.answers = reveal.view.now.answers.filter(a => a.seat !== 3)
  if (scenario === 'counted') reveal.view.now.answers.push({ seat: 3, roundId, ...draft })
  const back = line(id)
  back.greet()
  if (scenario === 'still drawing') back.events.message({ type: 'view', view })
  back.events.message(reveal)
  expect(back.sent).toEqual([])
  const expected = scenario === 'counted' || scenario === 'refused' ? null : LATE_LOCK
  expect(back.link.get().fault).toBe(expected)
  const last = fixture('view-finished')
  if (last.type !== 'view' || last.view.phase !== 'finished') throw Error('Expected a card')
  // A continuous connection saw which reveal came before the card.
  Object.assign(last.view, { roundId })
  back.events.message(last)
  expect(back.link.get().fault).toBe(expected)
  back.link.close()
  const again = line(id)
  again.greet()
  again.events.message(last)
  expect(again.link.get().fault).toBe(expected)
})

it('drops the waiting arrow when another tab has already locked the seat', () => {
  const { link, events, sent, greet } = line('made-up-other-tab')
  const view = drawing()
  greet()
  events.message({ type: 'view', view })
  events.lost('left')
  const { path, leaveAt, stamp, endLevel } = drawing(true).mine!
  link.send({ type: 'lock', roundId: view.round.id, draft: { path, leaveAt, stamp, endLevel } })
  greet()
  events.message({ type: 'view', view: drawing(true) })
  expect(sent).toEqual([])
  expect(link.get()).toMatchObject({ held: false, waiting: false, fault: null })
})

const locking = (change: Partial<Extract<ClientMsg, { type: 'lock' }>['draft']> = {}) => {
  const { path, leaveAt, stamp, endLevel } = drawing(true).mine!
  return { type: 'lock' as const, roundId: drawing().round.id, draft: { path, leaveAt, stamp, endLevel, ...change } }
}

it('lets the player take back an unsent lock without a retry or a late warning', () => {
  const { link, events, sent, greet } = line('made-up-edit')
  greet()
  events.message({ type: 'view', view: drawing() })
  events.lost('left')
  link.send(locking())
  expect(link.get().held).toBe(true)
  link.get().editLock!()
  expect(link.get()).toMatchObject({ held: false, waiting: false })
  greet()
  events.message({ type: 'view', view: drawing() })
  expect(sent).toEqual([])
  events.message(fixture('view-finished'))
  expect(link.get().fault).toBeNull()
})

it('keeps the first waiting arrow through a drop and lets the player retry a refusal', () => {
  const { link, events, sent, greet } = line('made-up-refusal')
  const page = { type: 'view' as const, view: drawing() }
  greet()
  events.message(page)
  events.lost('left')
  link.send(locking())
  const changed = locking({ leaveAt: locking().draft.leaveAt + 1 })
  link.send(changed)
  greet()
  events.message(page)
  expect(sent).toEqual([locking()])
  expect(link.get().editLock).toBeUndefined()
  events.lost('left')
  expect(link.get().waiting).toBe(true)
  greet()
  events.message(page)
  events.message({ type: 'refused', field: 'draft', why: 'Too short.', fix: 'Draw again.' })
  expect(link.get()).toMatchObject({ held: false, waiting: false, fault: 'Too short. Draw again.' })
  link.send(changed)
  expect(sent).toEqual([locking(), locking(), changed])
})

it('explains an unsent lock during guessing and checks the arrow at reveal', () => {
  const { link, events, sent, greet } = line('made-up-guess-return')
  const { round } = drawing()
  greet()
  events.message({ type: 'view', view: drawing() })
  events.lost('left')
  link.send(locking({ stamp: { ability: 'Drone', at: 0 } }))
  greet()
  const guess = { phase: 'guessing', round, aboutSeat: 4, myGuess: null } satisfies View
  events.message({ type: 'view', view: guess })
  expect(sent).toEqual([])
  expect(link.get()).toMatchObject({ held: false, waiting: false })
  expect.soft(link.get().fault).toMatch(/another tab.*counts/i)
  const reveal = fixture('view-revealed')
  if (reveal.type !== 'view' || reveal.view.phase !== 'revealed') throw Error('Expected a reveal')
  const { now } = reveal.view
  now.id = round.id
  const mine = { ...drawing(true).mine!, stamp: null }
  now.answers = [...now.answers.filter(a => a.seat !== 3), mine]
  events.message(reveal)
  expect(link.get().fault).toBe(OTHER_LOCK)
})

it.each(['drawing', 'reveal'])('says so when another screen locked a different arrow, first seen in the %s', seen => {
  for (const other of [false, true]) {
    const { link, events, sent, greet } = line(`made-up-two-arrows-${seen}-${other}`)
    greet()
    events.message({ type: 'view', view: drawing() })
    events.lost('left')
    link.send(locking(other ? { path: [locking().draft.path[0]!], hold: true } : {}))
    greet()
    if (seen === 'drawing') events.message({ type: 'view', view: drawing(true) })
    else {
      const reveal = fixture('view-revealed')
      if (reveal.type !== 'view' || reveal.view.phase !== 'revealed') throw Error('Expected a reveal')
      const { now } = reveal.view
      now.id = drawing().round.id
      now.answers = [...now.answers.filter(a => a.seat !== 3), { ...locking().draft, seat: 3, roundId: now.id }]
      events.message(reveal)
    }
    expect(sent).toEqual([])
    expect(link.get()).toMatchObject({ held: false, waiting: false, fault: other ? OTHER_LOCK : null })
  }
})

it('keeps saying that the room has a different arrow until that round is over', () => {
  const { link, events, greet } = line('made-up-two-arrows-stay')
  greet()
  events.message({ type: 'view', view: drawing() })
  link.send(locking())
  events.lost('left')
  // One screen only: the room has its first arrow, and this is a second one.
  link.send(locking({ leaveAt: locking().draft.leaveAt + 1 }))
  greet()
  const reveal = fixture('view-revealed')
  if (reveal.type !== 'view' || reveal.view.phase !== 'revealed') throw Error('Expected a reveal')
  const { now } = reveal.view
  now.id = drawing().round.id
  now.answers = [...now.answers.filter(a => a.seat !== 3), { ...locking().draft, seat: 3, roundId: now.id }]
  for (const page of [{ type: 'view' as const, view: drawing(true) }, reveal, fixture('view-finished')]) {
    events.message(page)
    expect(link.get().fault).toBe(OTHER_LOCK)
  }
  expect(OTHER_LOCK).not.toMatch(/screen|tab|phone/i)
})

it.each([
  ['another way to the same place', { path: [locking().draft.path[0]!, { x: 40, y: 40 }, locking().draft.path.at(-1)!] }],
  ['another level at the end', { endLevel: locking().draft.endLevel + 1 }],
])('knows a different arrow by %s', (name, change) => {
  const { link, events, greet } = line(`made-up-other-${name}`)
  greet()
  events.message({ type: 'view', view: drawing() })
  events.lost('left')
  link.send(locking(change))
  greet()
  events.message({ type: 'view', view: drawing(true) })
  expect(link.get().fault).toBe(OTHER_LOCK)
})

it('does not compare with a note that has no arrow in it', () => {
  const id = 'made-up-old-note'
  keep(`duck-late-${id}-${seasonId}-3`, { roundId: drawing().round.id })
  const { link, events, greet } = line(id)
  greet()
  events.message({ type: 'view', view: drawing(true) })
  expect(link.get().fault).toBeNull()
})

it.each(['sent, then pressed again', 'reloaded'])('does not guess at the last line about an arrow that was %s', how => {
  const id = 'made-up-unsure-' + how
  let tab = line(id)
  tab.greet()
  tab.events.message({ type: 'view', view: drawing() })
  if (how === 'reloaded') tab.events.lost('left')
  tab.link.send(locking())
  if (how === 'reloaded') { tab.link.close(); tab = line(id) }
  else { tab.events.lost('left'); tab.link.send(locking()) }
  tab.greet()
  tab.events.message(fixture('view-finished'))
  expect(tab.link.get()).toMatchObject({ held: false, fault: UNSURE_LOCK })
})

it('is not sure about an unsent arrow when the last line has no round ID', () => {
  const roomId = 'made-up-finished'
  const { sent, events, link, greet } = line(roomId)
  const page = { type: 'view' as const, view: drawing() }
  greet(3)
  events.message(page)
  events.lost('left')
  link.send({ type: 'lock', roundId: page.view.round.id, draft: { path: [{ x: 1, y: 1 }], leaveAt: 0, stamp: null, endLevel: 0 } })
  expect(sent).toEqual([])
  greet(3)
  events.message(fixture('view-finished'))
  expect(sent).toEqual([])
  expect.soft(link.get()).toMatchObject({ held: false, fault: UNSURE_LOCK })
  link.close()
  const back = line(roomId)
  back.greet()
  back.events.message(fixture('view-finished'))
  expect(back.link.get().fault).toBe(UNSURE_LOCK)
})

it.each(['lost', 'saved', 'refused', 'answered', 'new round', 'moved on', 'newer lock', 'other seat'])('a sent lock on return: %s', scenario => {
  const { sent, events, link, greet } = line()
  const page = { type: 'view' as const, view: drawing() }
  const lock = { type: 'lock' as const, roundId: page.view.round.id, draft: {
    path: [{ x: 2, y: 6 }], leaveAt: 0, stamp: null, endLevel: 0, hold: true as const,
  } }
  const newer = { ...lock, draft: { path: [{ x: 2, y: 6 }, { x: 3, y: 6 }], leaveAt: 0, stamp: null, endLevel: 0 } }
  greet()
  events.message(page)
  link.send(lock)
  if (scenario === 'refused') events.message({ type: 'refused', field: 'draft', why: 'Too short.', fix: 'Draw again.' })
  if (scenario === 'answered') events.message(page)
  events.lost('left')
  if (scenario === 'newer lock') link.send(newer)
  greet(scenario === 'other seat' ? 4 : 3)
  expect(sent).toEqual([lock])
  const next = drawing(scenario === 'saved')
  if (scenario === 'new round') next.round.id = 'made-up-round-2'
  if (scenario === 'moved on') events.message({ type: 'view', view: { phase: 'waiting-for-coach' } })
  else events.message({ type: 'view', view: next })
  const expected = scenario === 'lost' ? [lock, lock] : scenario === 'newer lock' ? [lock, newer] : [lock]
  expect(sent).toEqual(expected)
  expect(link.get().waiting).toBe(expected.length === 2)
  if (scenario === 'newer lock') events.message(page)
  events.lost('left')
  greet()
  events.message(page)
  expect(sent).toEqual(expected)
})

it.each(['missing', 'still drawing', 'counted', 'other seat', 'other round', 'refused'])('after a second drop the retry is %s', scenario => {
  const { sent, events, link, greet } = line('made-up-' + scenario)
  const page = { type: 'view' as const, view: drawing() }
  const roundId = page.view.round.id
  const { path, leaveAt, stamp, endLevel } = drawing(true).mine!
  const lock = { type: 'lock' as const, roundId, draft: { path, leaveAt, stamp, endLevel } }
  greet()
  events.message(page)
  link.send(lock)
  events.lost('left')
  greet()
  events.message(page)
  expect(sent).toEqual([lock, lock])
  if (scenario === 'refused') events.message({ type: 'refused', field: 'draft', why: 'Too short.', fix: 'Draw again.' })
  events.lost('left')
  greet(scenario === 'other seat' ? 4 : 3)
  if (scenario === 'still drawing') events.message(page)
  const reveal = fixture('view-revealed')
  if (reveal.type !== 'view' || reveal.view.phase !== 'revealed') throw Error('Expected a reveal')
  const { now } = reveal.view
  now.id = scenario === 'other round' ? 'made-up-round-2' : roundId
  now.answers = now.answers.filter(a => a.seat !== 3 && a.seat !== 4)
  if (scenario === 'counted') now.answers.push({ ...lock.draft, seat: 3, roundId })
  events.message(reveal)
  expect(sent).toHaveLength(2)
  const late = scenario === 'missing' || scenario === 'still drawing'
  expect(link.get().fault).toBe(late ? 'Your answer came too late. It is not in this round.' : null)
  if (late) {
    events.lost('left')
    greet(4)
    expect(link.get().fault).toBeNull()
    events.message(reveal)
    expect(link.get().fault).toBeNull()
  }
})

it.each(['a'.repeat(139) + '-b', '...', '\u0301'])('keeps a sentence with no buttons on the coach page: %s', wording => {
  const { sent, events, link, greet } = line()
  greet('coach')
  events.message({ type: 'view', view: { phase: 'waiting-for-coach' } })
  const seal: ClientMsg = { type: 'seal', roundId: 'made-up', wording, goals: [{ who: 'one', how: 'clear-with-ability', grade: 'best' }] }
  link.send(seal)
  expect(sent).toEqual([])
  expect(link.get().fault).toBeTruthy()
  const fixed = { ...seal, wording: 'Go!' }
  link.send(fixed)
  expect(sent).toEqual([fixed])
})

it('keeps a lock that misses a closing wire and sends it once after the next greeting view', () => {
  const sent: ClientMsg[] = []
  let wireClosing = false
  let events!: Heard
  const link = connect({
    roomId: 'ab2cd', token: 'test-key', remember: false,
    dial: (_id, heard) => {
      events = heard
      return { close() {}, send(msg) {
        if (wireClosing) return false
        sent.push(msg)
      } }
    },
  })
  const view: View = { phase: 'waiting-for-coach' }
  const welcome = () => events.message({ type: 'welcome', role: 1, token: 'test-key' })
  const show = () => events.message({ type: 'view', view })
  const lock: ClientMsg = { type: 'lock', roundId: 'made-up', draft: { path: [{ x: 1, y: 1 }], leaveAt: 0, stamp: null, endLevel: 0 } }
  events.open()
  welcome()
  show()
  wireClosing = true
  link.send(lock)
  expect(link.get()).toMatchObject({ held: true, waiting: false })
  events.lost('left')
  wireClosing = false
  events.open()
  welcome()
  expect(sent).not.toContainEqual(lock)
  wireClosing = true
  show()
  expect(link.get()).toMatchObject({ held: true, waiting: false })
  events.lost('left')
  wireClosing = false
  events.open()
  welcome()
  show()
  expect(link.get()).toMatchObject({ held: false, waiting: true })
  show()
  events.lost('left')
  events.open()
  welcome()
  show()
  expect(sent.filter(msg => msg.type === 'lock')).toEqual([lock])
})
