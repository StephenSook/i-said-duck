import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { introduce } from './focus.ts'
import { Bar } from './Bar.tsx'
import { usePaused } from './loops.ts'
import { useOnline } from './motion.ts'

export type Tone = 'sun' | 'sky' | 'night' | 'paper' | 'mint'
const TONES: Record<Tone, string> = {
  sun: 'bg-sun', sky: 'bg-pale-sky', night: 'bg-night text-white on-night', paper: 'bg-paper', mint: 'bg-pale-mint',
}

/** Says it once, in words, and only while it is true. Nothing on these pages needs the network after they open. */
function Offline() {
  return useOnline() ? null : <p className="fault mt-0 mb-3" role="status">You are offline. This page keeps working, and what you drew is still here.</p>
}

/** The loud frame round every page: the ground, the bar on top and the small print below. The first screen is always one full screen. */
export function Shell({ tone, title, bare = false, loops = false, children }: { tone: Tone; title: string; bare?: boolean; loops?: boolean; children: ReactNode }) {
  const initial = useRef(useLocation().key !== 'default')
  useEffect(() => {
    if (initial.current && document.activeElement === document.body) {
      window.scrollTo(0, 0)
      introduce(document.querySelector('main')!)
    }
  }, [])
  const paused = usePaused()
  useEffect(() => { document.title = title === 'I Said Duck' ? title : `${title} | I Said Duck` }, [title])
  return (
    <div className={`page ${TONES[tone]}`} data-loops={loops || undefined} data-paused={paused || undefined}>
      <div className="page-first">
        <Bar bare={bare} loops={loops} />
        <main><Offline />{children}</main>
      </div>
      <footer className="foot">
        <p>This copy runs on a made-up map with made-up teams. No real match is shown.</p>
        <p>I Said Duck isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.</p>
      </footer>
    </div>
  )
}
