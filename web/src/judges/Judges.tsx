import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Head } from '../art/Figures.tsx'
import { Finding } from '../habits/Finding.tsx'
import { firstNote } from '../habits/say.ts'
import { switchVisit } from '../local/liveTicket.ts'
import { selected } from '../source/index.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import './judges.css'
import '../ui/how.css'

// Read from the log, the records and JUDGES.md when the site is built.
declare const __JUDGE_GUIDE__: ReturnType<typeof import('../../../scripts/judges.ts')['judgeGuide']>
declare const __LEAK_COUNTS__: ReturnType<typeof import('./leaks.ts')['leakCounts']>
declare const __MARKED_READER_RESULT__: string
declare const __BUILD_ID__: string | null
const guide = __JUDGE_GUIDE__
const leakCounts = __LEAK_COUNTS__
const repo = 'https://github.com/StephenSook/i-said-duck'

const date = (day: string) => new Date(day).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
const { tasks, total, dates, missing } = guide
export const featuredTaskHashes = ['15ccccda2c0b', '4d877b4bffbc', '04347901bac1', '0c00feec90df', '6f12beee'] as const
const featuredTasks = featuredTaskHashes.map(hash => {
  const matches = tasks.filter(task => task.commit.startsWith(hash))
  if (matches.length !== 1) throw new Error(`Expected one guide task for commit ${hash}`)
  return matches[0]!
})
const featuredCommits = new Set(featuredTasks.map(task => task.commit))
const otherTasks = tasks.filter(task => !featuredCommits.has(task.commit))
const taskItem = ({ tool, ask, result, change, commit, record, date: day }: (typeof tasks)[number], ref: string) => (
  <li key={commit}>
    <div>
      <h3 className="m-0 text-lg font-black">{tool} <span className="note">{date(day)}</span></h3>
      <a className="inline-flex min-h-12 items-center underline" href={`${repo}/blob/${ref}/docs/agent-tasks/${record}`}
        aria-label={`Read the record for ${result}`}>Read record</a>
    </div>
    <div>
      <p className="m-0"><b>Asked for </b>{ask}</p>
      <p className="mt-2 mb-0"><b>Result </b>{result}</p>
    </div>
    <p className="m-0"><b>What changed </b>{change}</p>
  </li>
)

const examples = [
  ['/habits', 'Habit map', 'See where a team sets traps and how often.'],
  ['/?example=reveal', 'Finished round', 'See five paths and the box nobody cleared.'],
  ['/peek', 'Try to peek', "Try to see another seat's arrow before the reveal."],
  ['/together', 'Play together', 'Play two rounds, then compare them side by side.'],
] as const

const points = [
  [1, 'Use of JetBrains tools', `Air or Junie ran ${tasks.length} of ${total} tasks logged from ${date(dates[0]!)} to ${date(dates.at(-1)!)}.`, '/judges#built', 'See the tasks'],
  [2, 'Product experience', 'A whole round plays by itself in about a minute. You can also play it alone.', '/#tour', 'Watch a round'],
  [3, 'Real problem and audience', 'A coach can give five players one sentence to act on.', '/coach', 'Try coaching'],
  [4, 'Creativity and originality', 'The table shows where each arrow goes as time passes.', '/table?example', 'Try the table'],
  [5, 'Video demonstration', 'No film yet. The story shows the round in pictures.', '/story', 'See the story'],
] as const

const codeIn = (hash: string) => hash.match(/^#([\w-]{22})$/)?.[1]
/** What came behind the #. index.html has already taken a code out of the address. The address still has one when somebody opens a link in a page that is already here, and that one is the newer. */
const given = (hash: string) => hash[9] ? hash : globalThis.window?.duckCode ?? ''
/** The private link is /judges#<code>. The code leaves the address at once and goes to the server in the body, so no address with it is ever asked for. */
export async function openLink(code: string, ask: typeof fetch = fetch): Promise<'open' | 'closed' | 'lost'> {
  try {
    const { status } = await ask('/solo/judge', { method: 'POST', body: code, cache: 'no-store', signal: AbortSignal.timeout(8000) })
    return status === 204 ? 'open' : status === 403 ? 'closed' : 'lost'
  } catch { return 'lost' }
}

const leave = '/solo/judge/leave'
export async function leaveLink(ask: typeof fetch = fetch) {
  try {
    const reply = await ask(leave, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (reply.type !== 'opaqueredirect') return false
    switchVisit('open')
    return true
  } catch { return false }
}

export function Judges() {
  const ref = __BUILD_ID__ && __BUILD_ID__ !== 'dirty' ? __BUILD_ID__ : 'main'
  const real = selected && !selected.data.madeUp
  const note = real && firstNote(selected!.data)
  const { hash } = useLocation()
  const navigate = useNavigate()
  const [entry, setEntry] = useState<'none' | 'asking' | 'closed' | 'lost' | 'cut'>(() => !given(hash) ? 'none' : codeIn(given(hash)) ? 'asking' : 'cut')
  useEffect(() => {
    const link = given(hash)
    if (!link) return
    delete window.duckCode
    if (hash) void navigate('/judges', { replace: true })
    const code = codeIn(link)
    setEntry(code ? 'asking' : 'cut')
    if (!code) return
    // The first page loads again, because a page picks its season when it opens.
    void openLink(code).then(said => {
      if (said !== 'open') return setEntry(said)
      switchVisit('judge')
      location.replace('/')
    })
  }, [hash, navigate])
  // Only the server knows how this browser got in. Scripts cannot read the cookie.
  const [failed, setFailed] = useState(false)
  const [link, setLink] = useState(false)
  useEffect(() => { void window.duckNow?.then(now => setLink(!!now.judge)) }, [])
  return (
    <Shell tone="paper" title="For judges" className="judges">
      <Title lines={['For judges']} size="xl" />
      <p>
        <strong className="block">Cloud9 x JetBrains: Sky's The Limit Hackathon 2026, Category 1</strong>
        I Said Duck lets a VALORANT coach and their five players test one sentence. {real ? 'These rounds come from real matches. "Finished round", "Try the table", "Try to peek" and "Try to cheat" are made up.' : 'These rounds are made up.'}
      </p>
      {entry === 'asking' && <p className="card" role="status">Opening the private link.</p>}
      {entry === 'closed' && <p className="card" role="alert">That private link does not work any more. {real ? 'You are still in with an earlier one.' : 'Everything here still works with made-up rounds.'}</p>}
      {entry === 'cut' && <p className="card" role="alert">That private link is not whole. Copy all of it and open it again.</p>}
      {entry === 'lost' && <p className="card" role="alert">We could not reach the site. Open the private link again.</p>}
      {link && <div className="card">
        <p className="m-0">You opened the private link. One cookie keeps real matches open in this browser until judging ends. Please do not share the link. A phone that joins gets the room's rounds and the floor plans for every map in the season.</p>
        <a className="toggle justify-self-start" href={leave} onClick={event => {
          event.preventDefault()
          void leaveLink().then(ok => { if (ok) location.replace('/'); else setFailed(true) })
        }}>Go back to made-up rounds</a>
        {failed && <p role="alert">Could not leave. Try again.</p>}
      </div>}
      {note && <div className="my-4"><Finding note={note} data={selected!.data}>
        <Link className="button justify-self-start" to={`/habits?habit=${note.habit.id}&later=1`}>Show it on the map</Link>
      </Finding></div>}
      <nav aria-label="Examples" className="mb-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {examples.map(([path, label, line]) => (
          <div key={path} className="card content-start">
            <Link className="button" to={path}>{label}</Link>
            <p className="m-0">{line}</p>
          </div>
        ))}
      </nav>
      <ol className="card">
        {points.map(([seat, title, claim, path, action]) => (
          <li key={path}>
            <Head seat={seat} />
            <div>
              <h2 className="m-0 text-2xl leading-tight font-black">{title}</h2>
              <p className="m-0">{claim}</p>
            </div>
            {path.endsWith('#built') ? <a className="button" href={path}>{action}</a> : <Link className="button" to={path}>{action}</Link>}
          </li>
        ))}
      </ol>
      <p className="my-4 flex flex-wrap items-center gap-x-4 gap-y-2"><b>On a phone</b>
        <a className="toggle" href="https://testflight.apple.com/join/Z1QVZPKu">iPhone app</a>
        <a className="toggle" href="https://github.com/StephenSook/i-said-duck/releases">Android app</a>
        <span>TestFlight opens the iPhone app. Both have made-up rounds.</span>
      </p>
      <section aria-labelledby="secret">
        <h2 id="secret" className="text-3xl font-black">Can a player peek?</h2>
        <p>No player may see another arrow before the coach shows them all. The test first plants a leak and must catch it. Then it plays a real room and reads every message each seat got.</p>
        <p>The table covers the first {leakCounts.first.overall.total} planted privacy faults. The same agent chose the leaks and ran them. We fixed the checks, not the product. <code>pnpm leaks:plant</code> runs all 131 planted faults.</p>
        <table className="how-tests" aria-label="Planted leak checks">
          <thead><tr><th scope="col">Our checks caught</th><th scope="col">Leaks</th><th scope="col">Broken views</th><th scope="col">All</th></tr></thead>
          <tbody>
            <tr>
              <th scope="row">First, {leakCounts.date}</th>
              <td>{leakCounts.first.leaks.caught} of {leakCounts.first.leaks.total}</td>
              <td>{leakCounts.first.views.caught} of {leakCounts.first.views.total}</td>
              <td>{leakCounts.first.overall.caught} of {leakCounts.first.overall.total}</td>
            </tr>
            <tr>
              <th scope="row">Second, {leakCounts.date}</th>
              <td>{leakCounts.second.leaks.caught} of {leakCounts.second.leaks.total}</td>
              <td>{leakCounts.second.views.caught} of {leakCounts.second.views.total}</td>
              <td>{leakCounts.second.overall.caught} of {leakCounts.second.overall.total}</td>
            </tr>
          </tbody>
        </table>
        <pre><code className="block">pnpm install</code><code className="block">pnpm --filter server exec vitest run test/secrecy.test.ts</code></pre>
        <p><a className="inline-flex min-h-12 items-center underline" href={`${repo}/blob/${ref}/server/test/secrecy.test.ts`}>Read the test</a></p>
        <p>You can also cheat yourself. Six devices play one made-up round in your browser, on the code of our room with no internet. It stops four cheats. One it cannot stop, and the page says so.</p>
        <p><Link className="button" to="/cheat">Try to cheat</Link></p>
      </section>
      <section aria-labelledby="built">
        <h2 id="built" tabIndex={-1} className="text-3xl font-black">Built with JetBrains tools</h2>
        <ul className="card">{featuredTasks.map(task => taskItem(task, ref))}</ul>
        <details className="card codes">
          <summary>See the other {otherTasks.length} tasks</summary>
          <ul className="card">{otherTasks.map(task => taskItem(task, ref))}</ul>
        </details>
      </section>
      <section aria-labelledby="missing">
        <h2 id="missing" className="text-3xl font-black">Not done yet</h2>
        <p className="m-0"><b>A goal we missed. </b>{__MARKED_READER_RESULT__} <Link className="inline-flex min-h-12 items-center underline" to="/how#marked-reader">See the test</Link></p>
        <ul>{missing.map(item => <li key={item}>{item}</li>)}</ul>
        <p><a className="inline-flex min-h-12 items-center underline" href={`${repo}/tree/${ref}`}>View code</a></p>
      </section>
    </Shell>
  )
}
