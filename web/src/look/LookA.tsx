import { lazy, Suspense, useState, useRef, useLayoutEffect } from 'react'
import { useSearchParams } from 'react-router'
import { madeUp } from '../content.ts'
import { MapView, Spot } from '../map/MapView.tsx'
import { useRoom } from '../local/useRoom.ts'
import { roundEnds, SEATS } from '../local/room.ts'
import { DrawPad } from '../draw/DrawPad.tsx'
import { useStill } from '../ui/motion.ts'
import { gsap } from 'gsap'
import './look.css'

const Person = lazy(() => import('./people/Person.tsx'))
const Result = lazy(() => import('./Result.tsx'))
const sentence = 'Somebody clear the alarm box before we go in.'
const first = madeUp.scenes[0]!
const similar = madeUp.scenes.find((s) => s.scene.id === first.similarId)!
const retry = { ...madeUp, scenes: [similar, ...madeUp.scenes.filter((s) => s !== similar)] }

export default function LookA() {
  const [params] = useSearchParams()
  const step = params.get('step') ?? 'start'
  return <Proposal key={step} step={step} />
}

function Proposal({ step }: { step: string }) {
  const example = step === 'reveal'
  const sheet = step === 'people'
  const { room, view, send } = useRoom(example ? retry : madeUp)
  const [editing, edit] = useState(false)
  const [words, setWords] = useState(sentence)
  const [fault, setFault] = useState<string | null>(null)
  const [paused, pause] = useState(false)
  const [instant, setInstant] = useState(false)
  const [menu, toggle] = useState(false)
  const still = useStill()
  const root = useRef<HTMLElement>(null)
  const coach = view('coach')
  const result = coach.phase === 'revealed' ? coach.now : undefined
  const reveal = !!result || (example && !editing && coach.phase === 'writing')
  const seat = SEATS[room.now.answers.length]
  const player = seat ? view(seat) : null
  const drawing = coach.phase === 'coach-waiting'
  const start = !sheet && !drawing && !reveal
  const roundId = room.now.id
  const play = async (...args: Parameters<typeof send>) => {
    try {
      const error = await send(...args)
      setFault(error)
      if (!error) edit(args[1].type === 'next')
    } catch {
      setFault('Could not start this round. Try again.')
    }
  }
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
    if (drawing || editing || result) root.current?.querySelector('main')?.focus({ preventScroll: true })
  }, [reveal, drawing, seat, editing, result])
  useLayoutEffect(() => {
    if (!start || still || editing) return
    const intro = gsap.from(root.current!.querySelectorAll('h1 span'), {
      scaleY: 0.2,
      transformOrigin: 'left center',
      duration: 0.9,
      ease: 'power4.out',
    })
    const finish = () => {
      intro.progress(1)
    }
    window.addEventListener('pointerdown', finish)
    window.addEventListener('keydown', finish)
    return () => {
      intro.revert()
      window.removeEventListener('pointerdown', finish)
      window.removeEventListener('keydown', finish)
    }
  }, [start, still, editing])
  return (
    <section
      ref={root}
      className={`look ${reveal ? 'night on-night' : ''} ${paused ? 'paused' : ''}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') toggle(false)
      }}
    >
      <header>
        <a href="/look/a">I Said Duck</a>
        {!drawing && !sheet && !still && (
          <button aria-label={paused ? 'Resume motion' : 'Pause motion'} onClick={() => pause(!paused)}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
              <path d={paused ? 'M3 1L17 9L3 17Z' : 'M2 2H7V16H2ZM11 2H16V16H11Z'} />
            </svg>
          </button>
        )}
        <button aria-expanded={menu} onClick={() => toggle(!menu)}>
          Menu{' '}
          <svg width="20" height="16" aria-hidden="true">
            <path stroke="currentColor" strokeWidth="4" d="M0 4H20M0 12H16" />
          </svg>
        </button>
        <nav inert={!menu}>
          <a href="/look/a">First round</a>
          <a href="?step=reveal">Example reveal</a>
          <a href="?step=people">Meet the six</a>
        </nav>
      </header>
      <main tabIndex={-1}>
        {start && coach.phase === 'writing' && (
          <>
            <h1>
              <span>SAME</span> <span>WORDS.</span> <span>FIVE WAYS.</span>
            </h1>
            <form
              className="card opening"
              onSubmit={(e) => {
                e.preventDefault()
                void play('coach', {
                  type: 'seal',
                  roundId,
                  wording: words,
                  goals: [{ who: 'one', how: 'clear-with-ability', grade: 'best' }],
                })
              }}
            >
              <div className="coach">
                <Suspense>
                  <Person id={0} animate={!editing && !still} paused={paused} />
                </Suspense>
              </div>
              <div className="copy">
                <small>Made-up round</small>
                {editing ? (
                  <label>
                    Change the words
                    <textarea
                      className="field"
                      required
                      maxLength={200}
                      value={words}
                      onChange={(e) => setWords(e.target.value)}
                    />
                  </label>
                ) : (
                  <blockquote>"{words}"</blockquote>
                )}
                {fault && <p role="alert">{fault}</p>}
              </div>
              <MapView
                world={madeUp.world}
                scene={coach.scene}
                viewBox="0 0 54 42"
                showNames={false}
                label="Made-up round. The notes ring marks the alarm box."
              >
                <Spot points={coach.notes.spot} word="Notes" />
              </MapView>
              <button className="button">Draw what you would do</button>
            </form>
          </>
        )}
        {drawing && (
          <div className="card practice">
            <p>
              Made-up round. <b>All five are you</b>
            </p>
            {seat && player?.phase === 'drawing' ? (
              <DrawPad
                key={seat}
                seat={seat}
                world={madeUp.world}
                places={madeUp.places[player.round.scene.id]!}
                round={player.round}
                roundEndsAt={roundEnds(room.now.record)}
                abilities={['Drone', 'Flash', 'Smoke']}
                fault={fault}
                onLock={(draft) => play(seat, { type: 'lock', draft, roundId })}
              >
                <h1>Seat {seat} of 5</h1>
                <blockquote>"{words}"</blockquote>
              </DrawPad>
            ) : (
              <button
                className="button"
                onClick={(e) => {
                  setInstant(e.detail === 0)
                  void play('coach', { type: 'reveal', roundId })
                }}
              >
                Show all five
              </button>
            )}
          </div>
        )}
        {reveal && (
          <Suspense fallback={<div className="card answer">Getting the five answers</div>}>
            <Result
              instant={instant}
              paused={paused}
              shown={result}
              change={() => {
                if (result) void play('coach', { type: 'next', roundId })
                else edit(true)
              }}
            />
          </Suspense>
        )}
        {sheet && (
          <div className="sheet">
            <h1>Made-up cast</h1>
            <Suspense>
              {[0, ...SEATS].map((id) => (
                <section key={id}>
                  <h2>{id ? 'Player ' + id : 'Coach'}</h2>
                  {[0, 1, 2].map((pose) => (
                    <Person key={pose} id={id} pose={pose} />
                  ))}
                </section>
              ))}
            </Suspense>
          </div>
        )}
      </main>
    </section>
  )
}
