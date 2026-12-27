import { readSeason } from './read.ts'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Duck } from '../art/Duck.tsx'
import { Poster } from '../ui/Poster.tsx'
import { FIRST_WORDS, PickGoals, useSentence } from '../ui/Sentence.tsx'
import { Title } from '../ui/Title.tsx'
import type { Season } from './season.ts'

type Choice = Season | null
type Props = { address: string; choose: (value: Choice) => void }

// The coach can start writing before we even ask for a file. Keep focus until she finishes.
function Gate({ address, choose }: Props) {
  const [result, setResult] = useState<Season | 'failed' | 'slow' | null>(null)
  const [editing, edit] = useState(false)
  const [id] = useState(() => crypto.randomUUID())
  const { text, setText, picked, setPicked, saved } = useSentence(`duck-words-${id}-start`, FIRST_WORDS)
  function finish(season: Choice) {
    if (editing) window.duckDraft = { id, text, picked }
    choose(season)
  }
  useEffect(() => {
    const stop = new AbortController()
    let active = true
    const timer = setTimeout(() => {
      active = false
      stop.abort()
      setResult('slow')
    }, 8000)
    void readSeason(address, stop).then(
      season => { if (active) setResult(season) },
      () => { if (active) setResult('failed') },
    ).finally(() => clearTimeout(timer))
    return () => { active = false; clearTimeout(timer); stop.abort() }
  }, [address])

  const ready = typeof result === 'object' ? result : null
  useEffect(() => { if (ready && !editing) choose(ready) }, [choose, editing, ready])
  const failed = result === 'failed' || result === 'slow'
  return <div className="page bg-sun">
    <div className="page-first">
      <header className="bar"><b className="logo"><svg viewBox="-64 -122 140 140" aria-hidden="true"><Duck logo /></svg>I Said Duck</b></header>
      <main className="start">
        <Poster title={<Title lines={['Same words.', 'Five', 'ways.']} size="xl" stack="narrow" />} coach="rewrites">
          <div className="grid gap-4">
            {failed ? <div role="alert">
              <h2 className="m-0 text-2xl font-black">Season unavailable</h2>
              <p className="mt-2 mb-0">{result === 'slow' ? 'The connection took too long.' : 'We could not load the match files.'} Try again or practise with made-up teams.</p>
            </div> : <p className="m-0 text-2xl font-black" role="status">{ready ? 'The round is ready.' : 'Getting the match files'}</p>}
            {editing && <><label className="grid gap-1"><b>Your sentence</b>
              <textarea className="field" rows={3} maxLength={200} value={text} onChange={e => setText(e.target.value)} />
            </label><PickGoals picked={picked} onChange={setPicked} /></>}
            {!saved && <p role="alert" className="fault m-0">Not saved. Keep this tab open.</p>}
            <div className="flex flex-wrap gap-2">
              {ready ? <button className="button" onClick={() => finish(ready)}>See the round</button> : <>
                {!failed && !editing && location.pathname === '/' && <button className="button" onClick={() => edit(true)}>Use my words</button>}
                <button className={failed ? 'button' : 'button quiet'} onClick={() => finish(null)}>Use the made-up season</button>
                {failed && <button className="button quiet" onClick={() => location.reload()}>Try again</button>}
              </>}
            </div>
          </div>
        </Poster>
      </main>
    </div>
  </div>
}

// The existing routes read their content synchronously, including module-level table defaults.
// Mount only this choice while their imports are pending, then release the complete snapshot once.
async function select(address: string) {
  const root = createRoot(document.getElementById('root')!)
  const result = await new Promise<Choice>(choose => root.render(<Gate address={address} choose={choose} />))
  root.unmount()
  return result
}

// In configured HTML this is the entry script. Load the unchanged app only after a choice.
async function start(script: HTMLScriptElement) {
  const address = script.dataset.source?.trim()
  if (address) {
    const result = await select(address)
    if (result) window.duckSeason = { address, season: result }
  }
  const app = document.createElement('script')
  app.type = 'module'
  app.src = script.dataset.app!
  document.head.append(app)
}

const entry = document.querySelector<HTMLScriptElement>('script[data-app][data-source]')
if (entry) void start(entry)
