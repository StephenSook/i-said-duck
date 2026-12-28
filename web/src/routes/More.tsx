import constants from '@duck/contracts/constants.json'
import { range } from './reader-range.json'
import { world } from '../ground.ts'
import type { Seat } from '@duck/contracts'
import { Link } from 'react-router'
import { Standing, type Doing } from '../art/Figures.tsx'
import { Quiet } from '../art/Quiet.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'

declare const __BUILD_ID__: string | null
declare const __MADE_UP_HABIT_RESULT__: string

const ANSWERS: { seat: Seat; doing: Doing; ground: string; ask: string; say: string }[] = [
  { seat: 1, doing: 'draws', ground: 'bg-deep-sky', ask: 'Who reaches the spot?', say: `We use each path and start time to check who gets there in time. We test small shifts in the paths up to ${constants.shakes.toLocaleString('en-US')} times. If the answer changes more than 1 time in ${1 / constants.unsureAbove}, we say "Too close to call".` },
  { seat: 5, doing: 'waits', ground: 'bg-night', ask: 'Can anyone peek early?', say: 'In this browser, one function decides what each screen may see. Tests read every screen before the reveal and look for another player\'s arrow, the coach\'s good answers and the later count.' },
  { seat: 3, doing: 'sees', ground: 'bg-mint', ask: 'Is this habit real?', say: 'We count one team, on one map, on one side, in every round where they could have done it. Then we count again in later matches.' + (world.madeUp ? ' This copy uses made-up counts to show how that works.' : '') },
  { seat: 4, doing: 'waits', ground: 'bg-sun', ask: 'What we do not claim', say: 'Arrows show what a player would do, not what a player understood. We test the words, not the movement. Nobody has answered these rounds yet except you.' },
]

declare const __MARKED_READER_RESULT__: string
declare const __READER_GUESSES__: string
declare const __PEEK_SCREEN_RESULT__: string

const RESULTS: Partial<Record<Seat, { text: string; guesses?: string; command: string }>> = {
  1: { text: __MARKED_READER_RESULT__, guesses: __READER_GUESSES__, command: 'pnpm -s reader:count' },
  5: { text: __PEEK_SCREEN_RESULT__, command: 'pnpm -s peek:count' },
  // This counts the made-up habits, so it only stands beside them.
  ...(world.madeUp && { 3: { text: __MADE_UP_HABIT_RESULT__, command: 'pnpm -s habits:count' } }),
}

export function How() {
  return (
    <Shell tone="paper" title="How it works" loops>
      <Title lines={['How it works']} size="xl" />
      <div className="how">
        {ANSWERS.map(({ seat, doing, ground, ask, say }) => {
          const result = RESULTS[seat]
          return (
            <section key={ask}>
              <div className={`how-art ${ground}`} aria-hidden="true"><Standing seat={seat} doing={doing} /></div>
              <div>
                <h2 className="mt-0 mb-2 text-2xl leading-tight font-black">{ask}</h2>
                <p className="m-0">{say}</p>
                {result && (
                  <div className="mt-2">
                    <p className="m-0 font-bold">{result.text}</p>
                    {result.guesses && <p className="m-0">{result.guesses}</p>}
                    {result.guesses && <p className="m-0">{range}</p>}
                    {result.guesses && <p className="note">The same AI agent drew and marked the cases. No person has checked the marks. The first report gave away some answers.</p>}
                    <p className="note"><code>{result.command}</code></p>
                  </div>
                )}
              </div>
            </section>
          )
        })}
      </div>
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
