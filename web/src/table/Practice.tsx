import type { Shown } from '@duck/contracts'
import { useState } from 'react'
import { madeUp } from '../content.ts'
import { SEATS } from '../local/room.ts'
import { MapView, Spot } from '../map/MapView.tsx'
import { Duck } from '../ui/Shell.tsx'
import { useStill } from '../ui/motion.ts'
import { practice, places, record } from './practice.ts'
import { TableView } from './TableView.tsx'

export default function Practice() {
  const [shown, setShown] = useState<Shown>()
  const [holding, setHolding] = useState<Record<number, boolean>>({})
  const [at, setAt] = useState(0)
  const still = useStill()
  return <main className="min-h-screen bg-pale-sky px-4 py-4 md:px-12 md:py-8">
    <div className="mx-auto max-w-5xl">
      <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h1 className="title title-lg max-md:mb-3">Table view</h1>
        <div className="flex items-center gap-2 font-black"><Duck className="w-10" />Made-up round. All five are you.</div>
      </header>
      <form hidden={!!shown} onSubmit={e => {
        e.preventDefault()
        const round = practice(new FormData(e.currentTarget))
        setAt(round.entryAt + round.reading.uncoveredFor / 2)
        setShown(round)
        window.scrollTo(0, 0)
      }}>
        <p className="mb-4 text-2xl font-black">Cover the corner before we go in at {record.entryAt} s.</p>
        <div className="grid items-start gap-4 md:grid-cols-[1.4fr_1fr]">
          <MapView world={madeUp.world} scene={record.scene} label="Made-up map with five starts and the corner" clear={record.spot}>
            <Spot points={record.spot} word="The corner" />
          </MapView>
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
            <b>Seat</b><b>Destination</b><b>Leave at</b>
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
          <button className="button quiet" onClick={() => setShown(undefined)}>Change paths</button>
        </div>
        <TableView world={madeUp.world} shown={shown} at={at} onAt={setAt} still={still} mine={1} />
      </>}
    </div>
  </main>
}
