import { useLayoutEffect } from 'react'

/** Focus a short introduction, never the whole page. A room can have three independent views. */
export function introduce(scope: HTMLElement, selector = 'h1', keepPlace = false) {
  const target = scope.querySelector<HTMLElement>(selector)
  if (!target || target.closest('[inert], [data-tour]') || document.querySelector('dialog[open]')) return
  if (!target.matches('button, input, textarea, select')) target.tabIndex = -1
  target.focus({ preventScroll: true })
  if (!keepPlace) target.scrollIntoView({ block: 'nearest' })
}

export function useRoomFocus(step: string, tile?: 'coach' | 'phone') {
  useLayoutEffect(() => {
    const scope = document.querySelector<HTMLElement>(tile ? '[data-viewer=' + tile + ']' : 'main')
    if (!scope) return
    if (tile) {
      // A seat switch keeps the seat selector. Other views must not interrupt this one.
      if (!scope.matches('[data-active]')) return
    } else window.scrollTo(0, 0)
    introduce(scope, 'h1, textarea, .big-words, .tile p')
  }, [step, tile])
}
