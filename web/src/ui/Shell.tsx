// Ask Vite for a standalone entry with its own dependencies. Only configured HTML runs it.
import entryUrl from '../source/season-start.tsx?worker&url'
import { madeUp } from '../content.ts'
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { Link, useLocation, useNavigationType } from 'react-router'
import { onLent, showsMatch } from '../local/lent.ts'
import { introduce } from './focus.ts'
import { SourceTag } from './SourceTag.tsx'
import { Bar } from './Bar.tsx'
import { usePaused } from './loops.ts'
import { useOnline } from './motion.ts'
import { useCoach } from '../art/Coach.tsx'

export type Tone = 'sun' | 'sky' | 'night' | 'paper' | 'mint'
const TONES: Record<Tone, string> = {
  sun: 'bg-sun', sky: 'bg-pale-sky', night: 'bg-night text-white on-night', paper: 'bg-paper', mint: 'bg-pale-mint',
}

/** The loud frame round every page: the ground, the bar on top and the small print below. The first screen is always one full screen. `above` stands over the small print. */
export function Shell({ madeUpRound, context, tone, title, bare = false, loops = false, className = '', above, children }: { madeUpRound?: boolean; context?: string; tone: Tone; title: string; bare?: boolean; loops?: boolean; className?: string; above?: ReactNode; children: ReactNode }) {
  const { key, hash, pathname } = useLocation()
  const again = useNavigationType() === 'POP' || hash !== ''
  const initial = useRef({ moved: key !== 'default', again })
  useEffect(() => {
    // Where the page stands is up to RouteScroll. After Back, or to a part of a page, the focus moves and the page does not.
    if (initial.current.moved && document.activeElement === document.body) introduce(document.querySelector('main')!, 'h1', initial.current.again)
  }, [])
  const paused = usePaused()
  const match = useSyncExternalStore(onLent, showsMatch, () => false)
  useCoach()
  useEffect(() => { document.title = title === 'I Said Duck' ? title : `${title} | I Said Duck` }, [title])
  const solo = pathname === '/'
  const offline = !useOnline() && <p className="fault mt-0 mb-3" role="status">{solo
    ? 'You are offline. Rooms need the internet.'
    : 'You are offline. Keep this tab open until you reconnect.'}</p>
  if (offline && solo && window.duckSeason) return <main className="min-h-screen bg-sun p-4">{offline}</main>
  return (
    <div className={`page ${TONES[tone]} ${className}`} data-loops={loops || undefined} data-paused={paused || undefined}>
      <div className="page-first">
        <Bar bare={bare} loops={loops} />
        <main>{offline}{madeUpRound && <SourceTag from="counted" madeUp />}{context && <p className="mt-0 mb-3 text-lg font-bold print:hidden">{context}</p>}{children}</main>
      </div>
      <footer className="foot" data-source-entry={entryUrl}>
        {above}
        <Link className="inline-flex min-h-12 items-center underline print:hidden" to="/privacy">Privacy</Link>
        <Link className="inline-flex min-h-12 items-center underline print:hidden" to="/judges">For judges</Link>
        <p>{madeUp.madeUp && !match ? 'This copy runs on a made-up map with made-up teams. No real match is shown.' : 'Match data: GRID'}</p>
        <p>I Said Duck isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.</p>
      </footer>
    </div>
  )
}
