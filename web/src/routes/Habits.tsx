import { lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router'
import { HowCounted } from '../habits/HowCounted.tsx'
import { Page, OwnPage, useScore } from '../habits/Page.tsx'
import { ourHabits } from '../habits/own.ts'
import { Waiting } from '../habits/Waiting.tsx'
import { useHabits } from '../habits/useHabits.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import '../habits/habits.css'

const Both = lazy(() => import('../habits/Both.tsx').catch(() => ({
  default: () => <p role="alert">Both teams could not load. Reload to try again.</p>,
})))

export function Habits() {
  const [query, setQuery] = useSearchParams()
  const us = query.get('view') === 'us'
  const both = query.get('view') === 'both'
  const own: Record<string, string> = query.has('own') ? { own: query.get('own')! } : {}
  const [load, again] = useHabits()
  const score = useScore()
  const ready = load.is === 'ready' ? load.data : null
  function compare(show: boolean) {
    const next = us ? new URLSearchParams(own) : new URLSearchParams(query)
    next.delete('sheet')
    if (us && show && ready) {
      const list = ourHabits(ready, own.own)
      const h = list.find(item => item.id === query.get('habit')) ?? list[0]
      if (h) {
        const side = h.side === 'attack' ? 'defence' : 'attack'
        const others = ready.habits.filter(item => item.map === h.map && item.team !== h.team)
        const opponent = others.find(item => item.side === side) ?? others[0]
        if (opponent) next.set('team', opponent.team)
        next.set('map', h.map)
        next.set('side', side)
        if (query.get('on') === 'later') {
          next.set('later', '1')
          next.set('on', 'later')
        }
      }
    }
    if (show) next.set('view', 'both')
    else next.delete('view')
    setQuery(next)
  }
  return (
    <Shell tone="sky" title={us ? 'Our own habits' : 'Habit map'}>
      <div className="hb-head">
        <Title lines={us ? ['Our own', 'habits'] : ['Habit map']} size="md" live />
        <div className="hb-swap hb-view" role="group" aria-label="Whose habits">
          <button type="button" aria-pressed={!us && !both} onClick={() => (us || both) && compare(false)}>Them</button>
          <button type="button" aria-pressed={us} onClick={() => !us && setQuery({ view: 'us', ...own })}>Us</button>
          <button type="button" aria-pressed={both} onClick={() => !both && compare(true)}>Both</button>
        </div>
        {ready?.madeUp && !us && <span className="tag hb-wide">Made-up season</span>}
        <HowCounted chosen={!!(ready?.secondHabit || ready?.ownHabits)} />
      </div>
      {!ready ? <Waiting load={load as Exclude<typeof load, { is: 'ready' }>} again={again} />
        : both ? <Suspense fallback={<p role="status">Getting both teams</p>}><Both data={ready} /></Suspense>
        : us ? <OwnPage data={ready} /> : <Page data={ready} kept={score} />}
    </Shell>
  )
}
