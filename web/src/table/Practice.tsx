import { describe } from '../map/describe.ts'
import type { Shown } from '@duck/contracts'
import { useState } from 'react'
import { madeUp } from '../content.ts'
import { SEATS } from '../local/room.ts'
import { MapView, Spot } from '../map/MapView.tsx'
import { introduce } from '../ui/focus.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { useStill } from '../ui/motion.ts'
import { practice, places, record } from './practice.ts'
import { TableView } from './TableView.tsx'

export default function Practice() {
  const [shown, setShown] = useState<Shown>()
  const [holding, setHolding] = useState<Record<number, boolean>>({})
  const [at, setAt] = useState(0)
  const still = useStill()
  const change = () => {
    setShown(undefined)
    introduce(document.querySelector('main')!)
  }
  return <Shell tone="sky" title="Table view">
    <div className="practice mx-auto w-full max-w-5xl" onKeyDown={e => { if (shown && e.key === 'Escape') change() }}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Title lines={['Table view']} size="md" />
        <p className="tag m-0">{madeUp.world.madeUp ? 'Made-up round. All five are you.' : 'All five are you.'}</p>
      </div>
      <form className={shown ? 'hidden' : 'card'} onSubmit={e => {
        e.preventDefault()
        const round = practice(new FormData(e.currentTarget))
        setAt(round.entryAt + round.reading.uncoveredFor / 2)
        setShown(round)
        introduce(document.querySelector('main')!)
        window.scrollTo(0, 0)
      }}>
        <p className="mb-4 text-2xl font-black">Cover the corner before we go in at {record.entryAt} s.</p>
        <div className="grid items-start gap-4 md:grid-cols-[1.4fr_1fr]">
          <MapView world={madeUp.world} scene={record.scene} label={describe(madeUp.world, record.scene, record.spot)} clear={record.spot}>
            <Spot points={record.spot} word="The corner" />
          </MapView>
          <div className="destinations grid grid-cols-[auto_1fr_auto] items-center gap-2">
            <b>Seat</b><div className="destination-labels"><b>Destination</b><b>Leave at</b></div>
            {SEATS.map(n => <div className="contents" key={n}>
              <b>{n}</b>
              <select className="pick min-w-0" name={'place' + n} aria-label={'Seat ' + n + ' destination'} required defaultValue=""
                onChange={e => setHolding({ ...holding, [n]: e.target.value === 'Stay here' })}>
                <option value="" disabled>Choose</option>
                {places.map(p => <option key={p.name}>{p.name}</option>)}
                <option>Stay here</option>
              </select>
              {holding[n] ? <span>Stays</span> : <select className="pick" name={'leave' + n} aria-label={'Seat ' + n + ' leave at'}>
                {Array.from({ length: record.entryAt + 1 }, (_, i) => <option value={i} key={i}>{i} s</option>)}
              </select>}
            </div>)}
            <button className="button col-span-full mt-2">Open table</button>
          </div>
        </div>
      </form>
      {shown && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-extrabold">Higher means later. Yellow dots show the same second.</p>
          <button className="button quiet" onClick={change}>Change paths</button>
        </div>
        <TableView world={madeUp.world} shown={shown} at={at} onAt={setAt} still={still} mine={1} />
      </>}
    </div>
  </Shell>
}
