import type { Load } from './useHabits.ts'

/** The same shape and size as the finished page, so nothing jumps when the counts arrive. */
export function Waiting({ load, again }: { load: Exclude<Load, { is: 'ready' }>; again: () => void }) {
  return (
    <section className="card" aria-busy={load.is === 'waiting'}>
      <div className="hb-filters" aria-hidden="true">{[0, 1, 2, 3].map((n) => <div key={n} className="hb-pick hb-blank" />)}<span className="button quiet hb-more invisible">More filters</span></div>
      <div className="hb-main">
        <div className="hb-words" role={load.is === 'waiting' ? 'status' : 'alert'}>
          {load.is === 'waiting' && <><h2 className="hb-who">Getting the counts</h2>{load.slow && <p className="m-0">Your connection is slow. We are still trying.</p>}</>}
          {load.is === 'offline' && <><h2 className="hb-who">You are offline.</h2><p className="m-0">The counts come as soon as you are back online.</p><button type="button" className="button justify-self-start" onClick={again}>Try again now</button></>}
          {load.is === 'broken' && <><h2 className="hb-who">The counts did not load.</h2><p className="m-0">{load.why} Try again, or come back in a minute.</p><button type="button" className="button justify-self-start" onClick={again}>Try again</button></>}
        </div>
        <div className="hb-side" aria-hidden="true"><div className="hb-map hb-blank" /><div className="hb-foot" /></div>
      </div>
    </section>
  )
}
