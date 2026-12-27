import type { ClientMsg, View } from '@duck/contracts'
import { expect, it } from 'vitest'
import { connect, type Heard } from './link.ts'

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
