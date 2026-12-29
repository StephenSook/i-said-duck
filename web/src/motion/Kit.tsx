import { lazy, Suspense, useState } from 'react'
import { useSearchParams } from 'react-router'
import { setPaused, usePaused } from '../ui/loops.ts'
import { MotionProvider } from './Motion.tsx'
import { BounceButton, Curtain, MenuSheet, TiltSheet } from './Controls.tsx'
import { CardThrow, DoubleFrame, Drift, OpenTitle, PeekFooter, SceneWheel, SplitWord } from './Story.tsx'

const Sky = lazy(() => import('./Sky.tsx').catch(() => ({
  default: () => <p role="alert">Clouds could not load. Reload to try again.</p>,
})))

const sample = { madeUp: true, scenes: ['Say it', 'Draw it', 'See it split', 'Fix it'] as const }

// Original placeholders built from circles, a rounded bill and a single cut wing.
function Figure({ turn = 0 }) {
  return <svg viewBox="0 0 300 240" aria-hidden="true">
    <g data-layer="duck" transform={'rotate(' + turn + ' 150 130)'}>
      <path fill="#ffc93c" d="M37 113Q24 93 46 103Q88 126 133 105H267Q282 221 163 221Q57 220 37 113"/>
      <circle fill="#ffc93c" cx="198" cy="89" r="72"/>
      <path fill="#ff5a36" d="M250 85L288 76Q311 101 258 112Q244 107 250 85"/>
      <circle fill="#0a1a33" cx="220" cy="71" r="10"/>
      <path fill="#fff1bf" d="M76 125Q200 103 194 154C189 201 101 197 76 125"/>
    </g>
  </svg>
}

function Cloud() {
  return <svg viewBox="0 0 180 76"><path data-layer="cloud" fill="white" d="M25 75a24 24 0 1 1 8-46A40 40 0 0 1 109 35a28 28 0 0 1 49 6Q197 66 158 75Z"/></svg>
}

function Demo() {
  const [query, setQuery] = useSearchParams()
  const sky = query.has('sky')
  return <>
    <Curtain/>
    <main>
      <div id="wheel" className={'stage' + (sky ? ' sky-stage' : '')}>
        <div>
          <OpenTitle>Motion kit</OpenTitle>
          <p>Everything here is made up.</p>
          <div className="actions">
            <BounceButton onClick={e => { if (e.detail < 2) setQuery(sky ? {} : { sky: '1' }) }}>{sky ? 'Show sun' : 'Show sky'}</BounceButton>
            <TiltSheet label="Details"><h2>One sentence</h2><p>Five people draw what they would do.</p><p>The words left this open.</p></TiltSheet>
          </div>
        </div>
        {sky && <aside className="sky-edge">
          <Suspense fallback={<p role="status">Getting clouds</p>}><Sky/></Suspense>
        </aside>}
        <SceneWheel scenes={[
          { name: sample.scenes[0], art: <Figure/> },
          { name: sample.scenes[1], art: <Figure turn={20}/> },
          { name: sample.scenes[2], art: <><Figure/><Figure/></> },
          { name: sample.scenes[3], art: <Figure turn={-20}/> },
        ]}/>
      </div>
      <section id="story" className="story">
        <Drift><Cloud/><Cloud/></Drift>
        <DoubleFrame><Figure turn={-10}/></DoubleFrame>
        <CardThrow cards={['Write one sentence.', 'Draw a path.', 'Compare the paths.', 'Try new words.']}/>
      </section>
      <section id="split"><SplitWord/></section>
    </main>
    <PeekFooter figures={<><Figure/><Figure turn={-12}/><Figure/></>}>I Said Duck</PeekFooter>
  </>
}

export default function Kit() {
  const [slow, speed] = useState(() => { try { return sessionStorage.getItem('kit-slow') === 'true' } catch { return false } })
  const paused = usePaused()
  const [drawing, draw] = useState(false)
  return <MotionProvider slow={slow} paused={paused} drawing={drawing}>
    <div className="kit" data-made-up={sample.madeUp}>
      <header>
        <MenuSheet>
          <h2>Motion kit</h2>
          <nav aria-label="Kit">
            <a href="#wheel">Scene wheel</a>
            <a href="#story">Frame and cards</a>
            <a href="#split">Split word</a>
          </nav>
          <BounceButton aria-pressed={drawing} onClick={() => draw(!drawing)}>{drawing ? 'Stop drawing' : 'Start drawing'}</BounceButton>
        </MenuSheet>
        <BounceButton role="switch" aria-checked={slow} onClick={() => {
          try { sessionStorage.setItem('kit-slow', String(!slow)) } catch { /* no storage: it still works until the page closes */ }
          speed(!slow)
        }}>Slow motion</BounceButton>
        <BounceButton aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? 'Resume loops' : 'Pause loops'}</BounceButton>
      </header>
      <Demo/>
    </div>
  </MotionProvider>
}
