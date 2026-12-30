import { expect, it, vi } from 'vitest'
import { readArrows } from '@duck/reader'
import { madeUp } from '../content.ts'
import { apply, newRoom, recordOf, SEATS, type Room } from './room.ts'
import { unpackRoom } from './pack.ts'
import { practice } from '../table/practice.ts'
import { goalResult } from './lines.ts'
import { GOALS } from '../ui/words.ts'
import { linkOf, readLink, saveStep, stepName, storedStep, unfinishedPass } from './useSteps.ts'

const room = newRoom(madeUp)
it('shares the marked answers, including more than one, without sharing a drawing', () => {
  const data = new FormData()
  for (const seat of SEATS) data.set('place' + seat, 'Stay here')
  const held = practice(data, madeUp)
  expect(held.scene.madeUp).toBe(true)
  for (const goals of [[GOALS[2]!.goal], GOALS.map(g => g.goal)]) {
    const now = { ...room.now, wording: 'Save your abilities.', goals, answers: held.answers }
    const hash = linkOf({ room: { ...room, phase: 'revealed', now }, side: '' })
    const link = readLink(hash)!
    expect(link.goals).toEqual(goals)
    expect([...new URLSearchParams(hash.slice(1)).keys()].sort()).toEqual(['goals', 'round', 'step', 'words'])
    if (goals.length === 1) {
      const reading = readArrows(held.answers, held.notes.spot, link.goals, held.entryAt)
      expect(goalResult({ ...held, goals: link.goals, reading }).team).toBe('ignore')
    }
  }
  expect(readLink('#round=pond-1&words=Stay.')).toMatchObject({ goals: [GOALS[0]!.goal] })
})

it('protects the latest shared practice until the card is done', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  })
  try {
    const shared = { ...room, passing: true }
    saveStep('first', { room: shared, side: '' })
    expect(unfinishedPass()).toBeUndefined()
    data.set('duck-words-' + shared.id + '-start', JSON.stringify({ text: 'Wait here.' }))
    expect(unfinishedPass()?.step).toBe('first')
    saveStep('card', { room: { ...shared, phase: 'finished' }, side: '' })
    expect(unfinishedPass()).toBeUndefined()
  } finally { vi.unstubAllGlobals() }
})

it('removes choices from earlier pads in Back history at reveal', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  })
  try {
    const form = new FormData()
    for (const seat of SEATS) form.set('place' + seat, 'Stay here')
    const held = practice(form, madeUp)
    const reasons = [{ seat: 1, reason: { word: 'stay', basis: 'chose-it', feel: 'guessing' } } as const]
    const now = { ...room.now, id: held.id, answers: held.answers }
    const pad = { room: { ...room, phase: 'drawing' as const, now: { ...now, reasons } }, side: '' as const }
    const live = new Map<string, import('./useSteps.ts').Step>([['pad', pad]])
    expect(saveStep('pad', pad)).toBe(true)
    expect(data.get('duck-step-pad')).toContain('"feel":')
    const shown = [{ ...held, feelCount: { sure: 0, guessing: 1 } }]
    expect(saveStep('result', { room: { ...room, phase: 'revealed', shown, now }, side: '' }, 'pad', false, live)).toBe(true)
    expect(storedStep('pad')?.room.now.reasons[0]?.reason.word).toBe('stay')
    expect(data.get('duck-step-pad')).not.toContain('"feel":')
    expect(live.get('pad')?.room.now.reasons[0]?.reason.feel).toBeUndefined()
  } finally { vi.unstubAllGlobals() }
})

it('shows no count after Back into a pad whose choices were wiped, and stores no totals that could name a seat', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  })
  const roundId = room.now.id
  const step = (r: Room, role: Parameters<typeof apply>[1], msg: Parameters<typeof apply>[2]) => {
    const next = apply(r, role, msg, { now: 1, hash: 'hash', salt: 'salt' })
    if ('refused' in next) throw Error(next.refused.why)
    return next.room
  }
  const answer = (r: Room, seat: typeof SEATS[number], feel?: 'sure' | 'guessing') => {
    const { x, y, level } = recordOf(r).scene.players.find(p => p.seat === seat)!
    const locked = step(r, seat, { type: 'lock', roundId, draft: { path: [{ x, y }], leaveAt: 0, stamp: null, hold: true, endLevel: level } })
    return step(locked, seat, { type: 'reason', roundId, reason: { word: 'stay', basis: 'chose-it', ...(feel && { feel }) } })
  }
  const reveal = (r: Room) => step(r, 'coach', { type: 'reveal', roundId })
  const play = (first?: 'guessing') => {
    data.clear()
    let pad = step(room, 'coach', { type: 'seal', roundId, wording: 'Stay here.', goals: [GOALS[0]!.goal] })
    for (const seat of SEATS) {
      saveStep(String(seat), { room: pad, side: '' })
      pad = answer(pad, seat, seat === 5 ? 'guessing' : first)
    }
    const result = reveal(pad)
    saveStep('shown', { room: result, side: '' })
    return result.shown[0]!
  }
  const again = () => reveal(answer(unpackRoom(storedStep('5')!.room, madeUp), 5, 'sure')).shown[0]!
  try {
    expect(play('guessing').feelCount).toEqual({ sure: 0, guessing: 5 })
    expect(again().feelCount).toBeUndefined()
    expect(JSON.stringify(again())).not.toContain('"feel":')
    const pads = SEATS.map(s => data.get('duck-step-' + s)!).join('')
    expect(pads).not.toMatch(/guessing|"sure"|feelCount/)
    // Nothing was wiped when only the last seat was asked, so its new choice still counts.
    expect(play().feelCount).toEqual({ sure: 0, guessing: 1 })
    expect(again().feelCount).toEqual({ sure: 1, guessing: 0 })
  } finally { vi.unstubAllGlobals() }
})

it('replacing a reveal retires the later form and card but keeps the pad', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  })
  try {
    for (const id of ['pad', 'reveal', 'form', 'card']) expect(saveStep(id, { room, side: '' })).toBe(true)
    expect(storedStep('card')).toBeTruthy()
    const other = newRoom(madeUp)
    expect(saveStep('other', { room: other, side: '' })).toBe(true)
    const live = new Map(['pad', 'reveal', 'form', 'card', 'unsaved'].map(id => [id, { room, side: '' as const }]))
    live.set('other', { room: other, side: '' })
    expect(saveStep('undo', { room, side: '' }, 'reveal', true, live)).toBe(true)
    expect([...live.keys()]).toEqual(['pad', 'other'])
    expect([...data.keys()].sort()).toEqual(['duck-step-other', 'duck-step-pad', 'duck-step-undo', 'duck-steps'])
  } finally { vi.unstubAllGlobals() }
})

it('the link holds the round, the words and the step, and comes back the same', () => {
  const step = { room: { ...room, phase: 'drawing' as const, now: { ...room.now, wording: 'Seat 2 & 3: go, now? 100%', salt: 'very-secret' } }, side: '' as const }
  const hash = linkOf(step)
  expect(readLink(hash)).toEqual({ round: room.now.sceneId, words: 'Seat 2 & 3: go, now? 100%', step: 'draw', goals: [GOALS[0]!.goal] })
  expect(hash).not.toContain('secret')
})
it('the first page has no link of its own, and a broken link opens the first page', () => {
  expect(linkOf({ room, side: '' })).toBe('')
  expect(stepName({ room, side: 'compare' })).toBe('compare')
  for (const hash of ['', '#', '#round=pond-1', '#words=x', '#round=pond-1&words=%20']) expect(readLink(hash)).toBeNull()
  expect(readLink(`#round=pond-1&words=${'a'.repeat(500)}`)!.words.length).toBe(200)
})

for (const retry of [true, false]) it(`a full store retries once and keeps Back, retry succeeds = ${retry}`, () => {
  const ids = Array.from({ length: 30 }, (_, i) => String(i))
  const store = new Map(ids.map(id => ['duck-step-' + id, id]))
  store.set('duck-steps', JSON.stringify(ids))
  let tries = 0
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    removeItem: (key: string) => store.delete(key),
    setItem(key: string, text: string) {
      if (key === 'duck-step-new') {
        tries++
        if (store.has('duck-step-0') || !retry) throw new DOMException('full', 'QuotaExceededError')
      }
      store.set(key, text)
    },
  })
  try {
    expect(saveStep('new', { room, side: '' }, '29')).toBe(retry)
    expect(tries).toBe(2)
    expect(store.get('duck-step-29')).toBe('29')
    expect(store.has('duck-step-new')).toBe(retry)
    expect(JSON.parse(store.get('duck-steps')!)).toEqual(retry ? [...ids.slice(1), 'new'] : ids)
    if (!retry) expect(store.get('duck-step-0')).toBe('0')
  } finally { vi.unstubAllGlobals() }
})

it('retries a full index and protects the current step even when it is oldest', () => {
  const ids = ['back', 'old']
  const store = new Map([['duck-step-back', 'keep'], ['duck-step-old', 'remove'], ['duck-steps', JSON.stringify(ids)]])
  const writes: string[] = []
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    removeItem: (key: string) => store.delete(key),
    setItem(key: string, text: string) {
      writes.push(key)
      if (key === 'duck-steps' && store.has('duck-step-old')) throw new DOMException('full', 'QuotaExceededError')
      store.set(key, text)
    },
  })
  try {
    expect(saveStep('new', { room, side: '' }, 'back')).toBe(true)
    expect(writes[0]).toBe('duck-step-new')
    expect(store.get('duck-step-back')).toBe('keep')
    expect(JSON.parse(store.get('duck-steps')!)).toEqual(['back', 'new'])
  } finally { vi.unstubAllGlobals() }
})
