import { lazy, useState, type ComponentType } from 'react'

/** A part in its own file. Once `first` has loaded it, it shows at once, without an empty screen in between. */
export function later<P extends object>(load: () => Promise<ComponentType<P>>) {
  let ready: ComponentType<P> | null = null
  const first = () => load().then((C) => { ready = C; return { default: C } })
  const Later = lazy(first) as unknown as ComponentType<P>
  // Chosen once, when it opens. Changing it later would start the page again and lose what is on it.
  function Page(props: P) {
    const [Now] = useState<ComponentType<P>>(() => ready ?? Later)
    return <Now {...props} />
  }
  return { first, Page }
}
