import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router'

export type Tone = 'sun' | 'sky' | 'night' | 'paper' | 'mint'
const TONES: Record<Tone, string> = {
  sun: 'bg-sun', sky: 'bg-pale-sky', night: 'bg-night text-white on-night', paper: 'bg-paper', mint: 'bg-pale-mint',
}

export function Duck({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 34" className={className} aria-hidden="true">
      <path d="M4 20c0-3 3-6 8-6 1 0 2-1 1-3-2-6 2-10 8-10s9 4 8 9c-1 3 1 4 4 3l5-3c2-1 3 1 2 4-2 11-8 19-20 19C10 33 4 28 4 20z" fill="#ffc93c" stroke="#0a1a33" strokeWidth="1.5" />
      <path d="M13 7L5 8.500C4 10 7 12 13 11z" fill="#ff5a36" stroke="#0a1a33" strokeWidth="1.2" />
      <circle cx="19" cy="7" r="1.600" fill="#0a1a33" />
      <path d="M17 21c5 5 12 4 15-2" fill="none" stroke="#0a1a33" strokeWidth="1.500" strokeLinecap="round" />
    </svg>
  )
}

export function Shell({ tone, title, children }: { tone: Tone; title: string; children: ReactNode }) {
  useEffect(() => { document.title = title === 'I Said Duck' ? title : `${title} | I Said Duck` }, [title])
  return (
    <div className={`flex min-h-screen flex-col ${TONES[tone]}`}>
      <header className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 md:min-h-[72px] md:px-12">
        <Link to="/" className="flex min-h-12 items-center gap-2 text-inherit no-underline" aria-label="I Said Duck, first page">
          <Duck className="h-9 w-10" /><span className="hidden text-xl font-black sm:inline">I Said Duck</span>
        </Link>
        <nav aria-label="Main" className="flex rounded-full bg-white px-2 text-ink">
          {[['/habits', 'Habit map'], ['/together', 'Together'], ['/how', 'How it works']].map(([to, name]) => (
            <Link key={to} to={to!} className="flex min-h-12 items-center px-2 text-base font-extrabold whitespace-nowrap text-ink no-underline hover:underline sm:px-3">{name}</Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-12 md:px-12">{children}</main>
      <footer className="px-4 py-6 text-sm md:px-12">
        <p className="m-0 max-w-[80ch]">This copy runs on a made-up map with made-up teams. No real match is shown.</p>
        <p className="mt-2 mb-0 max-w-[80ch]">I Said Duck isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.</p>
      </footer>
    </div>
  )
}
