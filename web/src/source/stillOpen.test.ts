import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { watchStillOpen } from './stillOpen.ts'

const say = (body: unknown, status = 200) => ({ status, json: () => Promise.resolve(body) })
const none = say({ address: null })
const open = say({ address: '/solo/v1/', judge: true })
let page: EventTarget & { visibilityState: string }

beforeEach(() => {
  vi.useFakeTimers()
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const win = new EventTarget()
  vi.stubGlobal('document', page)
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win))
  vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const comeBack = async () => {
  page.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(3000)
  await vi.advanceTimersByTimeAsync(15_000)
}

it('ends once after the site says three times that there are no match files', async () => {
  const end = vi.fn()
  const ask = vi.fn(() => Promise.resolve(none))
  watchStillOpen(end, ask)
  await comeBack()
  expect(ask).toHaveBeenCalledTimes(3)
  expect(end).toHaveBeenCalledOnce()
  await comeBack()
  await vi.advanceTimersByTimeAsync(20 * 60_000)
  expect(ask).toHaveBeenCalledTimes(3)
  expect(end).toHaveBeenCalledOnce()
})

it('asks every five minutes on a page that nobody leaves, and never on a hidden one', async () => {
  const end = vi.fn()
  const ask = vi.fn(() => Promise.resolve(open))
  watchStillOpen(end, ask)
  await vi.advanceTimersByTimeAsync(5 * 60_000)
  expect(ask).toHaveBeenCalledOnce()
  page.visibilityState = 'hidden'
  await vi.advanceTimersByTimeAsync(10 * 60_000)
  expect(ask).toHaveBeenCalledOnce()
  expect(end).not.toHaveBeenCalled()
})

it('keeps the round when the answer is open, unclear, a fault, or "none" only once', async () => {
  for (const answers of [
    [open], [say({ address: null }, 503)], [say({})], [say(null)], [Error('no network')], [none, open], [none, Error('no network')],
    [none, none, open], [none, none, Error('no network')],
  ]) {
    const end = vi.fn()
    const left = [...answers]
    const stop = watchStillOpen(end, () => {
      const next = left.shift()!
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
    })
    await comeBack()
    expect(left).toEqual([])
    expect(end).not.toHaveBeenCalled()
    stop()
  }
})
