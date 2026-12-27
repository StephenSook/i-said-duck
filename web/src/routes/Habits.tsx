import { useSearchParams } from 'react-router'
import { HowCounted } from '../habits/HowCounted.tsx'
import { Page, OwnPage } from '../habits/Page.tsx'
import { Waiting } from '../habits/Waiting.tsx'
import { useHabits } from '../habits/useHabits.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import '../habits/habits.css'

export function Habits() {
  const [query, setQuery] = useSearchParams()
  const us = query.get('view') === 'us'
  const own: Record<string, string> = query.has('own') ? { own: query.get('own')! } : {}
  const [load, again] = useHabits()
  const ready = load.is === 'ready' ? load.data : null
  return (
    <Shell tone="sky" title={us ? 'Our own habits' : 'Habit map'}>
      <div className="hb-head">
        <Title lines={us ? ['Our own', 'habits'] : ['Habit map']} size="md" live />
        <div className="hb-swap hb-view" role="group" aria-label="Whose habits">
          <button type="button" aria-pressed={!us} onClick={() => us && setQuery(own)}>Them</button>
          <button type="button" aria-pressed={us} onClick={() => !us && setQuery({ view: 'us', ...own })}>Us</button>
        </div>
        {ready?.madeUp && !us && <span className="tag hb-wide">Made-up season</span>}
        <HowCounted />
      </div>
      {ready ? (us ? <OwnPage data={ready} /> : <Page data={ready} />) : <Waiting load={load as Exclude<typeof load, { is: 'ready' }>} again={again} />}
    </Shell>
  )
}
