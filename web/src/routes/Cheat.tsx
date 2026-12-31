import type { Point, Seat, SeatState } from '@duck/contracts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import file from '../../../core/cheat/round.json' with { type: 'json' }
import init, { play } from '../../../core/cheat/pkg/duck_cheat.js'
import { Quiet } from '../art/Quiet.tsx'
import { Arrows } from '../map/Arrows.tsx'
import { MapView } from '../map/MapView.tsx'
import { sample } from '../sample.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'

type Arrow = { seat: Seat; path: Point[] }
type Screen = { seats: SeatState[] | null; arrows: Arrow[]; says: string | null; locked: boolean }
type Result = { gotThrough: boolean; coach: { arrows: Arrow[]; fingerprints: number }; screens: Screen[] }

const scene = file.round.scene as typeof sample.scenes[number]['scene']
const WORDS: Record<SeatState, string> = {
  answered: 'answered', 'no-answer': 'no answer', 'locked-not-opened': 'locked, not opened yet',
  'opened-late': 'opened late', 'did-not-match': 'answer did not match', refused: 'refused',
}
const many = (n: number, thing: string) => `${n} ${thing}${n === 1 ? '' : 's'}`
/** The seats whose arrow is not simply there, in words. */
const odd = (seats: SeatState[]) => seats.flatMap((state, i) => state === 'answered' ? [] : [`Seat ${i + 1}: ${WORDS[state]}.`]).join(' ')

const CHEATS = [
  {
    id: 'peek', button: 'Peek', you: 'coach',
    tried: 'As the coach, you asked for the four locked arrows while seat 5 was still drawing.',
    stopped: (r: Result) => r.gotThrough ? 'Nothing stopped it.'
      : 'A phone sends its arrow only after three of the five have signed the same list, and it will not sign one that leaves a player out before 30 seconds are up.',
    sees: (r: Result) => r.gotThrough ? `You hold ${many(r.coach.arrows.length, 'arrow')} while seat 5 is still drawing.`
      : `You hold ${many(r.coach.fingerprints, 'fingerprint')} and no arrow. No screen shows an arrow.`,
  },
  {
    id: 'change-arrow', button: 'Change my arrow', you: 'player',
    tried: 'As seat 5, you locked one arrow, saw the other four, then sent a different one.',
    stopped: (r: Result) => r.gotThrough ? 'Nothing stopped it.'
      : 'Your lock is a fingerprint of the arrow. Every phone checks the arrow that comes against it, and your new one does not fit.',
    sees: (r: Result) => r.gotThrough ? 'Every other screen draws your new arrow.'
      : `${many(r.screens[0]!.arrows.length, 'arrow')}. ${odd(r.screens[0]!.seats ?? [])}`,
  },
  {
    id: 'make-up-lock', button: 'Make up a lock', you: 'coach',
    tried: 'As the coach, you made up a lock for seat 5, who was still drawing, to close the round.',
    stopped: (r: Result) => r.gotThrough ? 'Nothing stopped it.'
      : "Each lock is signed with its player's own key, and you do not have it. The phones refused your list.",
    sees: (r: Result) => r.gotThrough ? `The other phones open, and you hold ${many(r.coach.arrows.length, 'arrow')} while seat 5 is still drawing.`
      : "No arrow left any phone. Each player's screen says why.",
  },
  {
    id: 'drop-out', button: 'Drop out', you: 'player',
    tried: 'As seat 5, you locked, then switched your phone off so the round would not open.',
    stopped: (r: Result) => r.gotThrough ? 'Nothing stopped it.'
      : 'Three signatures are enough, so the others open without you. Your lock stays, and you cannot swap it. We cannot make your phone show its arrow.',
    sees: (r: Result) => r.gotThrough ? 'No screen shows any arrow, because every phone is waiting for yours.'
      : `${many(r.screens[0]!.arrows.length, 'arrow')}. ${odd(r.screens[0]!.seats ?? [])} Nobody draws one for you.`,
  },
  {
    id: 'call-late', button: 'Call an arrow late', you: 'coach',
    tried: "As the coach, you marked seat 3's arrow late, though it came on time.",
    stopped: () => 'Nothing. We cannot stop this one: nothing signed says when an arrow came.',
    sees: (r: Result) => `Every player's screen says so, seat 3's too. ${odd(r.screens[0]!.seats ?? [])} The arrow itself is the real one.`,
  },
] as const
type Cheat = typeof CHEATS[number]

/** A test of this page sets this to take out the check that stops a cheat, and watches it get through. */
declare global { interface Window { duckUnchecked?: boolean } }

// The core is one file of its own, asked for once, when this page opens. A failed try is forgotten, so a press tries again.
let asked: Promise<unknown> | undefined
const core = () => asked ??= init().catch((error: unknown) => { asked = undefined; throw error })

function run(cheat: Cheat['id']): Result {
  const { round, goals, drafts, changed } = file
  const out = JSON.parse(play(JSON.stringify({ cheat, unchecked: window.duckUnchecked === true, round, goals, drafts, changed }))) as Result & { error?: string }
  if (out.error) throw Error(out.error)
  return out
}

function Device({ name, note, arrows, mine }: { name: string; note: string; arrows: Arrow[]; mine?: Seat | undefined }) {
  return (
    <li className="card grid min-w-0 content-start gap-2 !p-3">
      <h3 className="m-0 text-base font-black">{name}</h3>
      <MapView world={sample.world} scene={scene} me={mine} showNames={false} label={`${name}. ${many(arrows.length, 'arrow')} shown.`}>
        <Arrows arrows={arrows.map((a) => ({ ...a, mine: a.seat === mine }))} />
      </MapView>
      <p className="m-0 text-sm font-bold">{note}</p>
    </li>
  )
}

function note(screen: Screen) {
  if (screen.says) return screen.says
  if (screen.seats) return `Shows ${many(screen.arrows.length, 'arrow')}. ${odd(screen.seats)}`.trim()
  return screen.locked ? 'Locked. Shows no arrow.' : 'Still drawing. Shows no arrow.'
}

export function Cheat() {
  const [done, setDone] = useState<{ cheat: Cheat; result: Result; turn: number }>()
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState<Cheat['id']>()
  const last = useRef(0)
  useEffect(() => { core().catch(() => setFailed(true)) }, [])
  // A round that still waits is dropped when the page closes, so it cannot freeze the next page.
  // This kind of effect ends as soon as the page is hidden. The other kind waits until the next page has loaded.
  useLayoutEffect(() => () => { last.current++ }, [])

  async function press(cheat: Cheat) {
    const turn = ++last.current
    setPlaying(cheat.id)
    setDone(undefined)
    try {
      await core()
      // A round takes a moment on a slow phone, so the words that say so are painted first.
      await new Promise((painted) => requestAnimationFrame(() => setTimeout(painted)))
      if (turn !== last.current) return
      setDone({ cheat, result: run(cheat.id), turn })
      setFailed(false)
    } catch {
      if (turn === last.current) setFailed(true)
    }
    if (turn === last.current) setPlaying(undefined)
  }

  const you = done?.cheat.you === 'player' ? 5 : undefined
  return (
    <Shell tone="paper" title="Try to cheat">
      <Title lines={['Try to cheat']} size="xl" />
      <p className="mt-4 mb-2 max-w-[44rem] text-xl font-bold">A coach and five players play one made-up round in this browser, with no server. You are the cheat. Press one.</p>
      <p className="mt-0 mb-4">The coach's sentence: <strong>{file.round.wording}</strong></p>
      <div className="flex flex-wrap gap-3" role="group" aria-label="Ways to cheat">
        {CHEATS.map((cheat) => (
          <button key={cheat.id} type="button" className="toggle" aria-pressed={(playing ?? done?.cheat.id) === cheat.id} onClick={() => void press(cheat)}>{cheat.button}</button>
        ))}
      </div>
      {failed && <p className="fault" role="alert">This page could not load its game. Check your connection and press again.</p>}

      <div aria-live="polite">
        {playing && <p className="mt-6 mb-0 font-bold">Playing the round.</p>}
        {done && (
          <section key={done.turn} className="card mt-6 max-w-[44rem]" data-through={done.result.gotThrough} aria-labelledby="happened">
            <h2 id="happened" className="mt-0 mb-3 text-2xl leading-tight font-black">
              {done.cheat.id === 'call-late' ? 'We cannot stop this' : done.result.gotThrough ? 'It got through' : 'Stopped'}
            </h2>
            <dl className="m-0 grid gap-3">
              <div><dt className="font-black">You tried</dt><dd className="m-0">{done.cheat.tried}</dd></div>
              <div><dt className="font-black">What stopped it</dt><dd className="m-0">{done.cheat.stopped(done.result)}</dd></div>
              <div><dt className="font-black">What the others see</dt><dd className="m-0">{done.cheat.sees(done.result)}</dd></div>
            </dl>
          </section>
        )}
      </div>

      {done && (
        <>
          <h2 className="mt-6 mb-3 text-xl font-black">The six screens</h2>
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-3" aria-label="The six screens">
            <Device name={done.cheat.you === 'coach' ? 'You, the coach' : 'Coach'} arrows={done.result.coach.arrows}
              note={`Shows ${many(done.result.coach.arrows.length, 'arrow')}. Holds ${many(done.result.coach.fingerprints, 'fingerprint')}.`} />
            {done.result.screens.map((screen, i) => (
              <Device key={i} name={i + 1 === you ? 'You, seat 5' : `Seat ${i + 1}`} mine={i + 1 === you ? you : undefined} arrows={screen.arrows} note={note(screen)} />
            ))}
          </ul>
        </>
      )}

      {!done && !playing && !failed && <div className="ready mt-6"><Quiet what="seats" /></div>}
      <p className="mt-6 mb-0 max-w-[44rem] text-sm">
        This page runs the same room code as the phone apps. It signs with two test packages, p256 and sha2, because the browser's own signing does not fit that code. The phones use their own system's signing.
        There are other cheats we cannot stop, such as a coach's device that works together with one player.
      </p>
      <p className="mb-0"><Link className="inline-flex min-h-12 items-center underline" to="/how">How it works</Link></p>
    </Shell>
  )
}
