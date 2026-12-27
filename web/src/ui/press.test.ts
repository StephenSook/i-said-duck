import { expect, it } from 'vitest'
import { pressOnce } from './once.ts'

// Feed the same document listeners as the browser, including focus moving between clicks.
function device() {
  const listeners = new Map<string, EventListener[]>()
  const root = {
    documentElement: { dataset: {} },
    addEventListener(type: string, fn: EventListener) { listeners.set(type, [...(listeners.get(type) ?? []), fn]) },
  }
  pressOnce(root as unknown as Document)
  const event = (name: string, props: object, target?: object) => {
    const e = Object.assign(new Event(name, { cancelable: true }), props)
    Object.defineProperty(e, 'target', { value: { closest: () => target } })
    listeners.get(name)?.forEach(fn => fn(e))
    return !e.defaultPrevented
  }
  const press = (target: object, key = 'Enter') => {
    if (!event('keydown', { key }, target)) return false
    return event('click', { detail: 0, clientX: 0, clientY: 0 }, target)
  }
  return { press, event, tab: () => event('keydown', { key: 'Tab' }) }
}

it('Enter cannot open and immediately close a dialog or confirm a deletion', () => {
  const first = { hasAttribute: () => true }
  const next = { hasAttribute: () => false }
  const { press, tab } = device()
  expect(press(first)).toBe(true)
  expect(press(next)).toBe(false)
  tab()
  expect(press(next)).toBe(true)
  expect(press(next)).toBe(false)
})

it('the second Enter cannot edit a sentence that just took focus', () => {
  const { press, event } = device()
  expect(press({})).toBe(true)
  expect(event('keydown', { key: 'Enter' })).toBe(false)
  event('input', {})
  expect(event('keydown', { key: 'Enter' })).toBe(true)
})

it('the second click cannot toggle a checkbox under the old button', () => {
  const { event } = device()
  const at = { clientX: 80, clientY: 50 }
  expect(event('click', { ...at, detail: 1 }, {})).toBe(true)
  expect(event('click', { ...at, detail: 2 })).toBe(false)
  expect(event('click', { ...at, detail: 1, clientX: 120 })).toBe(true)
})

it.each(['mouse', 'touch'])('%s cannot hit a replacement button at the same spot', pointerType => {
  const { event } = device()
  const tap = (x: number, detail: number) => {
    const target = { contains: () => false }
    const point = { clientX: x, clientY: 50 }
    event('pointerdown', { ...point, pointerType }, target)
    event('pointerup', { ...point, pointerType }, target)
    // Older browsers send a MouseEvent with no pointerType after a tap.
    return event('click', { ...point, detail }, target)
  }
  expect(tap(50, 1)).toBe(true)
  expect(tap(51, pointerType === 'mouse' ? 2 : 1)).toBe(false)
  expect(tap(120, 1)).toBe(true)
})
