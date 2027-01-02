import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React's test renderer
import { afterEach, expect, it, vi } from 'vitest'
import { lineWords } from './Join.tsx'
import { SeatCodes } from './SeatCodes.tsx'

afterEach(() => vi.unstubAllGlobals())

it('shows a live connection state and says when a step is still held', () => {
  const status = { held: false, saved: true }
  expect(lineWords({ ...status, at: 'joining' }, true)).toBe('Joining the room.')
  expect(lineWords({ ...status, at: 'left' }, true)).toBe('Trying to join again.')
  expect(lineWords({ ...status, at: 'no-room' }, true)).toBe('This room has closed.')
  expect(lineWords({ ...status, at: 'refused' }, true)).toBe('Could not connect.')
  expect(lineWords({ ...status, at: 'open' }, true)).toBe('')
  expect(lineWords({ ...status, at: 'open', waiting: true }, true)).toBe('Waiting for the room to answer.')
  expect(lineWords({ ...status, at: 'open', held: true }, true)).toContain('has not been sent yet')
  expect(lineWords({ ...status, at: 'left' }, false)).toContain('The coach left.')
})

it('offers QR and links for live invites and keeps the read out code for practice', () => {
  const origin = 'https://example.test'
  vi.stubGlobal('location', { origin })
  const roomId = 'Zk3-9aP_q1234567890123'
  const code = 'T0x-_8Yw01234567890123'
  const ticket = { roomId, seatCodes: [code], screenCode: code, coachToken: 'private-example', madeUp: true }
  const unknown = renderToStaticMarkup(<SeatCodes ticket={ticket} joined={null} />)
  expect(unknown).toContain('May be taken')
  expect(unknown).toContain('Show it anyway')
  expect(unknown).not.toContain('/play#')
  expect(unknown).not.toContain('Code for Seat 1')
  const live = renderToStaticMarkup(<SeatCodes ticket={ticket} joined={[]} />)
  expect(live).toContain(`${origin}/play#${roomId}.${code}`)
  expect(live).toContain('aria-label="Code for Seat 1"')
  expect(live).not.toContain('door-code')
  expect(live).not.toContain(ticket.coachToken)
  const practice = renderToStaticMarkup(<SeatCodes ticket={{ ...ticket, roomId: 'ab2cd', seatCodes: ['x7qk'] }} joined={null} />)
  expect(practice).toContain('ab2cd-x7qk')
  expect(practice).toContain('Other devices cannot join.')
})

it('stops asking the coach to wait once new rooms can open again', () => {
  vi.stubGlobal('location', { origin: 'https://example.test' })
  const ticket = { roomId: 'ab2cd', seatCodes: ['x7qk'], screenCode: 'x7qk', coachToken: 'private-example', madeUp: true }
  const said = (limit: number) => renderToStaticMarkup(<SeatCodes ticket={ticket} joined={null} fallback limit={limit} />)
  expect(said(Date.now() + 60_000)).toContain('No more live rooms can open here until ')
  for (const limit of [0, Date.now()]) expect(said(limit)).toContain('The live room did not open.')
})
