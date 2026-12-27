import { HowCounted } from '../habits/HowCounted.tsx'
import { Page } from '../habits/Page.tsx'
import { Waiting } from '../habits/Waiting.tsx'
import { useHabits } from '../habits/useHabits.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import '../habits/habits.css'

export function Habits() {
  const [load, again] = useHabits()
  const ready = load.is === 'ready' ? load.data : null
  return (
    <Shell tone="sky" title="Habit map">
      <div className="hb-head">
        <Title lines={['Habit map']} size="md" />
        {ready?.madeUp && <span className="tag hb-wide">Made-up season</span>}
        <HowCounted />
      </div>
      {ready ? <Page data={ready} /> : <Waiting load={load as Exclude<typeof load, { is: 'ready' }>} again={again} />}
    </Shell>
  )
}
