import { useEffect, useState } from 'react'

const query = '(min-aspect-ratio: 1/1)'
/** True on a screen that is wider than it is tall. Drawings that come in two shapes choose by this. */
export const useWide = () => useMedia(query)

export function useMedia(query: string) {
  const [wide, set] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query)
    const tell = () => set(m.matches)
    tell()
    m.addEventListener('change', tell)
    return () => m.removeEventListener('change', tell)
  }, [query])
  return wide
}
