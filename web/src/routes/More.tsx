import constants from '@duck/contracts/constants.json'
import { range } from './reader-range.json'
import { seasonTable } from '../../../scripts/test_table.ts'
import { selected } from '../source/index.ts'
import { depth } from '../../../content/made-up/tried.json'
import { habits, landings } from '../../../content/made-up/season/habits.json'
import { maps } from '../../../content/made-up/maps.json'
import type { HabitData } from '../habits/join.ts'
import { SeasonEvidence } from '../habits/Evidence.tsx'
import { LandingChecks } from '../habits/LandingChecks.tsx'
import type { Seat } from '@duck/contracts'
import { Link } from 'react-router'
import { Standing, type Doing } from '../art/Figures.tsx'
import { Quiet } from '../art/Quiet.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import '../ui/how.css'

// One file for the small pages, so the first page has fewer names to carry.
export { Privacy } from './Privacy.tsx'

declare const __BUILD_ID__: string | null
declare const __MADE_UP_HABIT_RESULT__: string
declare const __TEST_TABLE__: ReturnType<typeof import('../../../scripts/judges.ts')['publicTests']>

const season = selected?.data ?? {
  madeUp: true, depth: depth as HabitData['depth'], habits: habits as HabitData['habits'],
  landings: landings as HabitData['landings'],
  worlds: Object.fromEntries(maps.map(w => [w.name, w])),
}
const ANSWERS: { seat: Seat; doing: Doing; ground: string; ask: string; say: string }[] = [
  { seat: 1, doing: 'draws', ground: 'bg-deep-sky', ask: 'Who reaches the spot?', say: 'We use each path and start time to check who gets there in time.' },
  { seat: 5, doing: 'waits', ground: 'bg-night', ask: 'Can anyone peek early?', say: 'Each player sees only their own arrow until the coach shows them all.' },
  { seat: 3, doing: 'sees', ground: 'bg-mint', ask: 'Is this habit real?', say: 'We count how often the team uses the same spot. Then we check again in later matches.' + (season.madeUp ? ' These counts are made up.' : '') },
  { seat: 4, doing: 'waits', ground: 'bg-sun', ask: 'What we do not claim', say: 'We compare the paths players draw. We cannot tell what they understood. On your own, you draw every seat.' },
]

declare const __MARKED_READER_RESULT__: string
declare const __READER_GUESSES__: string
declare const __PEEK_SCREEN_RESULT__: string

const RESULTS: Partial<Record<Seat, { text: string; guesses?: string; command: string; method: string }>> = {
  1: { text: __MARKED_READER_RESULT__, guesses: __READER_GUESSES__, command: 'pnpm -s reader:count',
    method: `We test small shifts in the paths up to ${constants.shakes.toLocaleString('en-US')} times. If the answer changes more than 1 time in ${1 / constants.unsureAbove}, we say "Too close to call".` },
  5: { text: __PEEK_SCREEN_RESULT__, command: 'pnpm -s peek:count',
    method: "In this browser, we check each screen for another player's arrow, the coach's good answers and the later count. The command counts the screens. web/e2e/peek.spec.ts opens each one." },
  // This counts the made-up habits, so it only stands beside them.
  ...(season.madeUp && { 3: { text: __MADE_UP_HABIT_RESULT__, command: 'pnpm -s habits:count',
    method: 'We count one team, on one map, on one side, in every round where they could have done it.' } }),
}

function score(text: string) {
  const count = text.match(/\d+ (?:(?:out )?of \d+(?: made-up \w+ habits)?|screens)/)?.[0]
  const dates = text.match(/(?: on |matches, )([^.]+)/)?.[1]
  const goal = text.match(/We aimed for (\d+) and missed it/)?.[1]
  if (!count) return text
  return count.replace('out of', 'of') + (dates ? ', ' + dates : '') + (goal ? `. We missed our goal of ${goal}.` : '')
}

export function How() {
  const { headings, rows } = seasonTable(__TEST_TABLE__, selected)
  return (
    <Shell tone="paper" title="How it works" loops>
      <Title lines={['How it works']} size="xl" />
      <p className="mt-4 mb-0 text-xl font-bold">The coach writes one sentence. Players draw where they would go, then compare paths.</p>
      <div className="how">
        {ANSWERS.map(({ seat, doing, ground, ask, say }) => {
          const result = RESULTS[seat]
          return (
            <section key={ask}>
              <div className={`how-art ${ground}`} aria-hidden="true"><Standing seat={seat} doing={doing} /></div>
              <div>
                <h2 className="mt-0 mb-2 text-2xl leading-tight font-black">{ask}</h2>
                <p className="m-0">{say}</p>
                {seat === 5 && <div className="my-2 flex flex-wrap gap-3"><Link to="/peek" className="toggle">Try to peek</Link><Link to="/cheat" className="toggle">Try to cheat</Link></div>}
                {result && (
                  <details id={seat === 1 ? 'marked-reader' : undefined} className="print:[&::details-content]:[content-visibility:visible]">
                    <summary className="min-h-12 cursor-pointer py-3 font-bold print:hidden">See the test: {score(result.text)}</summary>
                    <div className="mt-2">
                      <p className="m-0 font-bold">{result.text}</p>
                      {result.guesses && <p className="m-0">{result.guesses}</p>}
                      {result.guesses && <p className="m-0">{range}</p>}
                      <p className="note"><code>{result.command}</code></p>
                      {result.guesses && <p className="note">The same AI agent drew and marked the cases. No person has checked the marks. The first report gave away some answers.</p>}
                      <p className="note">{result.method}</p>
                    </div>
                  </details>
                )}
              </div>
            </section>
          )
        })}
      </div>
      <section className="card mt-12" aria-labelledby="tested">
        <h2 id="tested" className="m-0 text-2xl font-black">What we tested</h2>
        <p className="note">{selected?.tests ? 'Season results say who counted them. Other numbers are made up.' : 'The numbers below come from made-up examples.'}</p>
        <table className="how-tests" aria-labelledby="tested">
          <thead><tr>{headings.map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
          <tbody>
            {rows.map(([question, answer, evidence, dates]) => (
              <tr key={question}>
                <th scope="row">{question}</th>
                <td className="font-bold text-night">{answer}</td>
                <td>{evidence}</td>
                <td>{dates}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!selected?.tests && <p className="note">Print the table with <code>pnpm -s tests:count</code></p>}
        <details className="mt-4">
          <summary className="min-h-12 cursor-pointer py-3 font-bold">What we tried and dropped</summary>
          <p>Our model beat both guesses for defence when we tested it on later private matches. You cannot rerun that test here.</p>
          <ul className="m-0 grid gap-2 pl-6">
            <li>We used just how often it happened in early rounds.</li>
            <li>We mixed in other teams' results. We kept this mix for attack.</li>
          </ul>
        </details>
      </section>
      <LandingChecks data={season} />
      <SeasonEvidence data={season} />
      <div className="mt-16 pt-6">
        <p className="note">
          {__BUILD_ID__ === 'dirty' ? 'This build has uncommitted changes.' : __BUILD_ID__ === null ? 'This is a local build.' : (
            <>This page was built from <a className="underline" href={`https://github.com/StephenSook/i-said-duck/commit/${__BUILD_ID__}`}>{__BUILD_ID__}</a></>
          )}
        </p>
      </div>
    </Shell>
  )
}

export function NotFound() {
  return (
    <Shell tone="mint" title="Page not found">
      <div className="lost">
        <div className="grid gap-6"><Title lines={['Nobody', 'went here']} size="xl" stack /><Link to="/" className="button justify-self-start">Back to the first page</Link></div>
        <Quiet what="plug" />
      </div>
    </Shell>
  )
}
