import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

/** Show all replaces its own button. Land on the first new choice in the same list. */
export function useMore(firstNew: string) {
  const [all, setAll] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const returning = useRef(false)
  useLayoutEffect(() => {
    if (all || returning.current) list.current?.querySelector<HTMLElement>(all ? firstNew : '[data-more]')?.focus()
    returning.current = false
  }, [all, firstNew])
  const close = (e: KeyboardEvent) => {
    if (!all || e.defaultPrevented || e.key !== 'Escape') return
    returning.current = true
    setAll(false)
  }
  return { all, expand: () => setAll(true), list, close }
}
