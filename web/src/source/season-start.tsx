import { bundled, isRoundLink, pin, roomAddress } from './pin.ts'
import { clearMatchData, mayShow, releaseSeason, sawMatch, watchMatchEnd } from './matchEnd.ts'
import { MatchOver } from '../ui/MatchOver.tsx'
import { readSeason } from './read.ts'
import { watchStillOpen } from './stillOpen.ts'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Duck } from '../art/Duck.tsx'
import { Poster } from '../ui/Poster.tsx'
import { firstWords, PickGoals, useSentence } from '../ui/Sentence.tsx'
import { GOALS } from '../ui/words.ts'
import { Title } from '../ui/Title.tsx'
import type { Season } from './season.ts'

type Choice = Season | null
type Props = { wanted?: string | undefined; address: string; choose: (value: Choice) => void }

// The coach can start writing before we even ask for a file. Keep focus until she finishes.
function Gate({ address, choose, wanted }: Props) {
  const [result, setResult] = useState<Season | 'failed' | 'slow' | null>(null)
  const [attempt, retry] = useState(0)
  const [editing, edit] = useState(false)
  const [id] = useState(() => crypto.randomUUID())
  const ready = typeof result === 'object' ? result : null
  const round = ready?.content.scenes[0]
  const habit = ready?.content.habits.find(h => h.id === round?.habitId)
  const plan = ready?.pairs?.find(p => p.rounds[0] === round?.scene.id)
  const first = plan?.words ?? (habit ? firstWords(habit) : '')
  const index = plan ? GOALS.findIndex(g => g.goal.how === plan.how) : 0
  const { text, typed, setText, picked, setPicked, saved } = useSentence(`duck-words-${id}-start`, first, index)
  function tryAgain() {
    setResult(null)
    retry(attempt + 1)
  }
  function finish(season: Choice) {
    if (editing) window.duckDraft = { id, ...(typed ? { text } : {}), picked }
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
      season => { if (active) setResult(wanted && pin(address, season.data.madeUp) !== wanted ? 'failed' : season) },
      () => { if (active) setResult('failed') },
    ).finally(() => clearTimeout(timer))
    return () => { active = false; clearTimeout(timer); stop.abort() }
  }, [address, wanted, attempt])

  useEffect(() => { if (ready && !editing) choose(ready) }, [choose, editing, ready])
  useEffect(() => {
    if (ready && !ready.data.madeUp) return watchMatchEnd(() => choose(ready))
  }, [choose, ready])
  // Somebody can write here for a while after the files came. The words stay when the files go.
  useEffect(() => {
    if (ready && !ready.data.madeUp) return watchStillOpen(() => setResult('failed'))
  }, [ready])
  const failed = result === 'failed' || result === 'slow'
  return <div className="page bg-sun">
    <div className="page-first">
      <header className="bar"><b className="logo"><svg viewBox="-64 -122 140 140" aria-hidden="true"><Duck logo /></svg>I Said Duck</b></header>
      <main className="start">
        <Poster title={editing ? <Title lines={['Your', 'call']} size="md" /> :
          <Title lines={wanted ? ['Room', 'on hold'] : ['Same words.', 'Five', 'ways.']} size="xl" stack="narrow" />} coach="rewrites">
          <div className="grid gap-3">
            {failed ? <div role="alert">
              <h2 className="m-0 text-2xl font-black">Season unavailable</h2>
              {wanted ? <p className="mt-2 mb-0">We could not load this room's season.</p> : <p className="mt-2 mb-0">{result === 'slow' ? 'The connection took too long.' : 'We could not load the match files.'} Try again or practise with made-up teams.</p>}
            </div> : <p className="m-0 text-2xl font-black" role="status">{ready ? 'The round is ready.' : 'Getting the match files'}</p>}
            {editing && <><label className="grid gap-1"><b>Your sentence</b>
              <textarea className="field" rows={2} maxLength={200} value={text} onChange={e => setText(e.target.value)} />
            </label><PickGoals picked={picked} onChange={setPicked} /></>}
            {!saved && <p role="alert" className="fault m-0">Not saved. Keep this tab open.</p>}
            <div className="flex flex-wrap gap-2">
              {wanted ? failed && <>
                <button className="button" onClick={tryAgain}>Try again</button>
                <a className="toggle" href="/coach">Open a new room</a>
              </> : ready ? <button className="button" onClick={() => finish(ready)}>See the round</button> : <>
                {!failed && !editing && location.pathname === '/' && <button className="toggle" onClick={() => edit(true)}>Use my words</button>}
                <button className="button quiet" onClick={() => finish(null)}>Use the made-up season</button>
                {failed && <button className="button" onClick={tryAgain}>Try again</button>}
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
async function select(address: string, wanted?: string) {
  const root = createRoot(document.getElementById('root')!)
  const result = await new Promise<Choice>(choose => root.render(<Gate wanted={wanted} address={address} choose={choose} />))
  root.unmount()
  return result
}

// The page opens only after a choice.
async function start(configured: string) {
  if (!mayShow(false, Date.now())) clearMatchData()
  // Also on a page that shows made-up rounds: it can hold what an earlier visit kept.
  else if (sawMatch()) watchMatchEnd()
  const wanted = history.state?.duckPin as string | undefined
  const address = wanted ? roomAddress(configured, wanted) : configured
  const practice = location.pathname === '/' && location.search === '?practice'
  // A match room or match session brings its own floors. So its page does not hold the match season, and a made-up room there goes on after the end.
  const room = new URLSearchParams(location.search).get('room') ?? location.hash.slice(1).split('.')[0]
  const guest = ['/play', '/screen', '/saved'].includes(location.pathname) && /^[\w-]{22}$/.test(room ?? '')
  if (address && mayShow(false, Date.now()) && wanted !== bundled && !practice && !isRoundLink(location)) {
    const result = await select(address, wanted)
    if (result && (result.data.madeUp || !guest)) {
      window.duckSeason = { address, season: result }
      // A suspended tab may come back with a season the server has since switched off.
      addEventListener('pageshow', e => {
        if (e.persisted && window.duckSeason && mayShow(result.data.madeUp, Date.now())) location.reload()
      })
      if (!result.data.madeUp) {
        watchStillOpen(() => location.reload())
        window.duckGuard = app => {
          watchMatchEnd(() => {
            app.unmount()
            window.duckSeason?.forget?.(/^duck-(?:(?:draft|table)-match-|(?:draft|late|seen|room)-.*,false\])/)
            delete window.duckSeason
            delete window.duckGuard
            releaseSeason(result)
            createRoot(document.getElementById('root')!).render(<MatchOver />)
          })
          return !window.duckSeason
        }
      }
    }
  }
  if (wanted) history.replaceState({ ...history.state, duckPin: undefined }, '')
}

if (window.duckSource !== undefined) window.duckOpen = start(window.duckSource)
