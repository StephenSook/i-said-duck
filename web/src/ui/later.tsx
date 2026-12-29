import { createContext, lazy, useContext, useEffect, useState, type ComponentType } from 'react'
import { Quiet } from '../art/Quiet.tsx'
import { hasUnsavedDraft } from '../local/keep.ts'
import { Title } from './Title.tsx'

const Again = createContext(() => Promise.resolve())

/** A part in its own file. Once `first` has loaded it, it shows at once, without an empty screen in between. */
export function later<P extends object>(load: () => Promise<ComponentType<P>>, canReload: (props: P) => boolean = () => true) {
  let ready: ComponentType<P> | null = null
  const first = () => load().then((C) => { ready = C; return C })
  // One question at a time. React starts a page that waits again and again, and each start must find the same answer.
  let asked: ComponentType<P> | null = null
  const NotHere = () => { useEffect(() => { asked = null }, []); return <Lost /> }
  const ask = () => (asked ??= lazy(() => first().catch((): ComponentType<P> => NotHere).then((C) => ({ default: C }))) as unknown as ComponentType<P>)
  function Page(props: P) {
    // Chosen once, when it opens. Changing it later would start the page again and lose what is on it.
    const [Now, setNow] = useState<ComponentType<P>>(() => ready ?? ask())
    // Some browsers remember that a file did not come, and only a new start of the page asks for it again.
    const again = () => first().then((C) => setNow(() => C), () => {
      if (canReload(props) && navigator.onLine && !window.duckDraft && !hasUnsavedDraft()) location.reload()
    })
    return <Again value={again}><Now {...props} /></Again>
  }
  return { first, here: () => ready !== null, Page }
}

/** The file of this page did not come. It asks for it again in place, so nothing that somebody wrote or drew is lost. */
function Lost() {
  const again = useContext(Again)
  const [waiting, setWaiting] = useState(false)
  const retry = async () => {
    if (waiting) return
    setWaiting(true)
    await again()
    setWaiting(false)
  }
  return (
    <main className="min-h-screen bg-pale-sky p-4 md:p-12">
      <div className="card grid max-w-[34rem] gap-4">
        <Title lines={['This page', 'did not load']} />
        <p className="m-0" role="alert">Check your connection. Your sentence and your arrow are still in this tab.</p>
        <button type="button" className="button justify-self-start" aria-disabled={waiting} onClick={retry}>{waiting ? 'One moment' : 'Try again'}</button>
      </div>
      <div className="mt-6 max-w-[34rem]"><Quiet what="plug" /></div>
    </main>
  )
}
