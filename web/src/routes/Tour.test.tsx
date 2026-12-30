import { inRouter } from '../local/recorded.testing.ts'
import { expect, it, vi } from 'vitest'
import type { ClientMsg, Role } from '@duck/contracts'
import { SEATS, viewFor } from '../local/room.ts'
import type { Side, Step } from '../local/useSteps.ts'
import { suggestedLine } from '../ui/CoachForms.tsx'
import { ExampleAnswers } from '../ui/SourceTag.tsx'
import { FIRST_WORDS } from '../ui/Sentence.tsx'
import { GOALS } from '../ui/words.ts'
import { advance, Steps } from './Steps.tsx'
import { cues, destinations, start } from './Tour.tsx'

it('schedules nine short lines and reaches the card in the allotted time', () => {
  let elapsed = 0
  const lines = new Set<string>()
  for (const cue of cues) {
    elapsed += cue.seconds
    if (cue.line) {
      expect(cue.line.split(/\s+/).length).toBeLessThanOrEqual(12)
      lines.add(cue.line)
    }
  }
  expect(lines.size).toBe(9)
  expect(elapsed).toBeGreaterThanOrEqual(60)
  expect(elapsed).toBeLessThanOrEqual(75)
})

it('accepts both sets of example routes and offers the named actions through the card', async () => {
  let step: Step = { room: start(null), side: '' }
  expect(step.room.content.madeUp).toBe(true)
  const send = (role: Role, msg: ClientMsg) => advance(role, msg, {
    step, link: null, go: next => { step = next }, entry: () => '#tour',
    setWaiting: vi.fn(), setFault: why => { throw Error(why) }, failed: 'Loading failed',
  })
  function screen(side: Side = '', mode: 'watch' | 'try' = 'watch') {
    const { room } = step
    const html = inRouter(<ExampleAnswers value={mode}><Steps room={room} side={side} seat={null}
      coach={viewFor('coach', room)} fault={null} saved tell={vi.fn()} show={vi.fn()}
      restart={vi.fn()} onRead={vi.fn()} chooseRecording={vi.fn()} /></ExampleAnswers>)
    expect(html).not.toMatch(/Answered by you|All five are you/)
    return html
  }
  for (const second of [false, true]) {
    const { id: roundId, sceneId } = step.room.now
    const wording = second ? 'Seat 2, clear the alarm box before we go in.' : FIRST_WORDS
    await send('coach', { type: 'seal', roundId, wording, goals: [GOALS[0]!.goal] })
    for (const seat of SEATS) {
      const name = destinations(second)[seat - 1]
      const place = step.room.content.places[sceneId]!.find(p => p.name === name)
      const from = step.room.content.places[sceneId]![0]!.routeFrom[seat][0]!
      const stamp = second && seat === 2 ? { ability: 'Drone', at: 1 } : null
      await send(seat, { type: 'lock', roundId, draft: place ? { path: place.routeFrom[seat], endLevel: place.level, leaveAt: 0, stamp } : { path: [from], hold: true, endLevel: 0, leaveAt: 0, stamp } })
    }
    expect(screen()).toContain('>Skip</button>')
    await send('coach', { type: 'reveal', roundId })
    expect(screen()).toContain(second ? 'Put both side by side' : 'Change the words')
    // The sentences on the bar say these two counts.
    expect(step.room.shown.at(-1)!.reading.groups).toHaveLength(second ? 2 : 5)
    if (!second) {
      await send('coach', { type: 'next', roundId })
      expect(screen()).toContain('Try it on a similar round')
    }
  }
  expect(screen('compare')).toContain('Write the last line')
  expect(screen('last')).toContain('Make the card')
  const line = suggestedLine(step.room.shown[1]!)
  expect(line.who).toBe('Seat 2')
  await send('coach', { type: 'finish', roundId: step.room.now.id, ...line })
  expect(screen()).toContain('print result-card')
  expect(screen()).not.toContain('Copy for team chat')
  expect(screen('', 'try')).toContain('Copy for team chat')
})
