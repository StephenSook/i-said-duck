import { expect, it, vi } from 'vitest'
import { idlePlayback } from './idle.ts'

it('cancels idle playback on input and unmount', () => {
  vi.useFakeTimers()
  try {
    const target = new EventTarget()
    const play = vi.fn()
    const stop = idlePlayback(target, play)
    vi.advanceTimersByTime(59_999)
    expect(play).not.toHaveBeenCalled()
    target.dispatchEvent(new Event('mousemove'))
    for (const event of ['mousemove', 'pointermove', 'pointerdown', 'touchstart', 'keydown', 'scroll', 'wheel']) {
      vi.advanceTimersByTime(19_000)
      target.dispatchEvent(new Event(event))
      expect(play).not.toHaveBeenCalledWith(true)
    }
    vi.advanceTimersByTime(59_999)
    expect(play).not.toHaveBeenCalledWith(true)
    vi.advanceTimersByTime(1)
    expect(play).toHaveBeenLastCalledWith(true)
    const key = new Event('keydown', { cancelable: true })
    target.dispatchEvent(key)
    expect(key.defaultPrevented).toBe(true)
    expect(play).toHaveBeenLastCalledWith(false)
    vi.advanceTimersByTime(60_000)
    expect(play).toHaveBeenLastCalledWith(false)
    stop()
    play.mockClear()
    vi.advanceTimersByTime(90_000)
    expect(play).not.toHaveBeenCalled()
  } finally { vi.useRealTimers() }
})

it('checks at the deadline and leaves twenty quiet seconds after a finish or a touch', () => {
  vi.useFakeTimers()
  try {
    const target = new EventTarget()
    const play = vi.fn()
    let blocked = true
    const stop = idlePlayback(target, play, true, () => blocked)
    vi.advanceTimersByTime(20_000)
    expect(play).not.toHaveBeenCalled()
    blocked = false
    target.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(20_000)
    expect(play).toHaveBeenLastCalledWith(true)
    vi.advanceTimersByTime(20_999)
    expect(play.mock.calls.flat()).toEqual([true])
    vi.advanceTimersByTime(1)
    expect(play).toHaveBeenLastCalledWith(false)
    vi.advanceTimersByTime(19_999)
    expect(play).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(1)
    const touch = new Event('touchstart', { cancelable: true })
    target.dispatchEvent(touch)
    expect(touch.defaultPrevented).toBe(true)
    vi.advanceTimersByTime(19_999)
    expect(play.mock.calls.flat()).toEqual([true, false, true, false])
    stop()
    vi.advanceTimersByTime(30_000)
    expect(play).toHaveBeenCalledTimes(4)
  } finally { vi.useRealTimers() }
})

it('allows the answers to load before timing every recorded round', async () => {
  vi.useFakeTimers()
  try {
    const target = new EventTarget()
    const play = vi.fn()
    let resolve!: (duration: number) => void
    const load = new Promise<number>(done => { resolve = done })
    const stop = idlePlayback(target, play, false, () => false, () => load)
    await vi.advanceTimersByTimeAsync(77_000)
    expect(play.mock.calls.flat()).toEqual([true])
    resolve(24_000)
    await vi.advanceTimersByTimeAsync(23_999)
    expect(play.mock.calls.flat()).toEqual([true])
    await vi.advanceTimersByTimeAsync(1)
    expect(play.mock.calls.flat()).toEqual([true, false])
    stop()
  } finally { vi.useRealTimers() }
})

it('cancels an unfinished load when a visitor comes back', async () => {
  vi.useFakeTimers()
  try {
    const target = new EventTarget()
    let signal: AbortSignal | undefined
    const stop = idlePlayback(target, vi.fn(), true, () => false, async current => {
      signal = current
      return 8_000
    })
    vi.advanceTimersByTime(20_000)
    target.dispatchEvent(new Event('keydown'))
    expect(signal?.aborted).toBe(true)
    stop()
  } finally { vi.useRealTimers() }
})
