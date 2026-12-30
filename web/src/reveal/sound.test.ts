import { expect, it, vi } from 'vitest'
import { pauseVoice, playVoice, softNote, stopNotes, wakeSound } from './sound.ts'

it('cuts a ringing note and stops later notes until someone turns sound back on', async () => {
  const disconnect = vi.fn()
  const start = vi.fn()
  const off = vi.fn()
  const first = { play: vi.fn(), pause: vi.fn() } as unknown as HTMLAudioElement
  const next = { play: vi.fn(), pause: vi.fn() } as unknown as HTMLAudioElement
  vi.stubGlobal('AudioContext', class {
    currentTime = 0
    resume = vi.fn()
    createOscillator = () => ({ frequency: {}, connect: (node: GainNode) => node, start, stop: vi.fn(), disconnect })
    createGain = () => ({ connect: vi.fn(), gain: {
      setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(),
    } })
  })
  try {
    wakeSound(off)
    softNote(0)
    expect(start).toHaveBeenCalledOnce()
    await playVoice(first)
    expect(disconnect).toHaveBeenCalledOnce()
    expect(off).toHaveBeenCalledOnce()
    softNote(1)
    expect(start).toHaveBeenCalledOnce()
    await playVoice(next)
    expect(first.pause).toHaveBeenCalledOnce()
    expect(next.play).toHaveBeenCalledOnce()
    wakeSound(off)
    expect(next.pause).toHaveBeenCalledOnce()
    softNote(2)
    expect(start).toHaveBeenCalledTimes(2)
  } finally {
    pauseVoice(next)
    stopNotes()
    vi.unstubAllGlobals()
  }
})
