import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import '../art/life.css'
import { Duck } from '../art/Duck.tsx'
import { Scene } from '../art/Scene.tsx'
import { MotionProvider, useMotion } from '../motion/Motion.tsx'
import { CardThrow, DoubleFrame, Drift, OpenTitle, SceneWheel } from '../motion/Story.tsx'
import { Picture as RevealMap } from '../reveal/Picture.tsx'
import { resultLines, summary } from '../reveal/say.ts'
import { usePaused } from '../ui/loops.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { Hang } from './Hang.tsx'
import { Untangle } from './Untangle.tsx'
import { useWheel } from './useWheel.ts'
import { useWide } from './wide.ts'
import { after, before, world } from './example.ts'
import alone from './shots/alone.webp'
import list from './shots/shots.json' with { type: 'json' }
import together from './shots/together.webp'
import './story.css'

// Sentences we made up, with the question each one leaves open.
const Card = ({ say, ask }: { say: string; ask: string }) => <><q>{say}</q><b>{ask}</b></>
const CARDS: [ReactNode, ReactNode, ReactNode, ReactNode] = [
  <Card say="Somebody watch the corner." ask="Who is somebody?" />,
  <Card say="Go when it is safe." ask="Safe for who?" />,
  <Card say="Go in soon." ask="How soon is soon?" />,
  <><Card say="Duck!" ask="The bird?" /><svg viewBox="-60 -112 130 114" aria-hidden="true"><Duck /></svg></>,
]

const Cloud = () => <svg viewBox="0 0 180 76"><path fill="#ffffff" d="M25 75a24 24 0 1 1 8-46A40 40 0 0 1 109 35a28 28 0 0 1 49 6Q197 66 158 75Z" /></svg>

/** What is painted on the big disc: a dotted arrow from each scene to the next, and a dark edge. It turns with the scenes. */
const Ground = () => (
  <svg className="ground" viewBox="-500 -500 1000 1000" aria-hidden="true">
    <circle r="500" fill="#0a1a33" /><circle r="490" fill="#ffc93c" />
    {[0, 90, 180, 270].map((turn) => (
      <g key={turn} transform={`rotate(${turn + 45})`} >
        <path d="M-105 -422A435 435 0 0 1 -38 -433" fill="none" stroke="#ff5a36" strokeWidth="14" strokeLinecap="round" strokeDasharray="2 32" />
        <path d="M-38 -461L14 -434L-36 -405Z" fill="#ff5a36" stroke="#ff5a36" strokeWidth="10" strokeLinejoin="round" />
      </g>
    ))}
  </svg>
)

function Picture({ name, src }: { name: 'alone' | 'together'; src: string }) {
  const shot = list.shots.find(s => s.name === name)!
  const description = name === 'alone' ? shot.says : `All five are you. ${summary(before)}`
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!failed) return
    const reconnect = () => retry(n => n + 1)
    addEventListener('online', reconnect)
    return () => removeEventListener('online', reconnect)
  }, [failed])
  return (
    <DoubleFrame>
      <img key={attempt} src={src} width={shot.width} height={shot.height} loading="lazy" decoding="async"
        alt={description} onError={() => setFailed(true)} onLoad={() => setFailed(false)} />
      {failed && <span className="crop-description" aria-hidden="true">{description}</span>}
    </DoubleFrame>
  )
}

function Page() {
  const { still } = useMotion()
  const wide = useWide()
  const { title, count } = resultLines(after)
  useWheel(!still)
  return (
    <>
      <section className="part open">
        <Scene name="coach" className="shouter" />
        <div className="open-say">
          <OpenTitle className="shout">Duck!</OpenTitle>
          <p className="lead">A coach says one sentence. Five players each draw what they would do. Who took the job?</p>
          <Link to="/" className="button big">Play a round</Link>
        </div>
      </section>

      <section className="part fall" data-slope="up">
        <Hang />
        <p className="lead">Five paths can all be right. But who checks the spot?</p>
      </section>

      <section className="part real" data-slope="down">
        <Drift><Cloud /><Cloud /></Drift>
        <h2><Title as="span" lines={['Who clears the box?']} size="lg" /></h2>
        <p className="lead">Two made-up rounds. Five plans each time.</p>
        <ul className="screens">
          <li>
            <Picture name="alone" src={alone} />
            <h3>Drawn alone</h3><p>Nobody sees another arrow yet.</p>
          </li>
          <li>
            <Picture name="together" src={together} />
            <h3>Shown together</h3><p>"{before.wording}"</p>
            <p><b>Nobody clears the box.</b></p>
          </li>
          <li>
            <DoubleFrame>
              <RevealMap world={world} shown={after} description={`Seat 2 goes to the corner with a drone. ${summary(after)}`} />
              <Title as="span" lines={title.split(/(?<=,) /)} stack />
              {count && <p>{count}</p>}
            </DoubleFrame>
            <h3>Said again</h3><p>"{after.wording}"</p>
            <p><b>In our made-up example, we also gave Seat 2 a new path and a drone.</b></p>
          </li>
        </ul>
        <Scene name="player" className="three" />
      </section>

      <Untangle />

      <section className="part turn" data-slope="down">
        <h2><Title as="span" lines={['How a round goes']} size="lg" /></h2>
        <SceneWheel label="How a round goes" face={<Ground />} scenes={[
          { name: 'Say it', line: 'The coach writes one sentence.', art: <Scene name="hero-wire" /> },
          { name: 'Draw it', line: 'Draw one arrow for each seat.', art: <Scene name="doorway-tall" /> },
          { name: 'See it split', line: 'All five arrows show at once.', art: <Scene name={wide ? 'joke-wide' : 'joke-tall'} /> },
          { name: 'Fix it', line: 'New words, and a similar round.', art: <Scene name={wide ? 'straight-wires' : 'straight-wires-tall'} /> },
        ]} />
      </section>

      <section className="part throw" data-slope="down">
        <div className="throw-in">
          <div className="throw-head">
            <h2><Title as="span" lines={['Sounds clear.', 'Is it?']} size="lg" stack /></h2>
            <p className="lead">Four made-up sentences. Each one leaves something open.</p>
          </div>
          <div className="cards"><CardThrow cards={CARDS} /></div>
        </div>
      </section>

      <section className="part next" data-slope="up">
        <Drift><Cloud /><Cloud /></Drift>
        <p className="lead">Next stop</p>
        <h2><Title as="span" lines={['Your words,', 'your round']} size="xl" /></h2>
        <Link to="/" className="button big">Play a round</Link>
        <p>On your own, you play the coach. All five are you.</p>
        <Scene name="five-heads" className="peekers" />
      </section>
    </>
  )
}

const Goodbye = () => <strong className="goodbye" aria-hidden="true"><span>I said duck</span></strong>

/** The page that explains it to a stranger. It has its own file, so no other page gets heavier. */
export default function Story() {
  const paused = usePaused()
  return (
    <MotionProvider paused={paused}>
      <Shell tone="sun" title="The story" loops className="tale" above={<Goodbye />}><Page /></Shell>
    </MotionProvider>
  )
}
