import type { HabitData } from './join.ts'
import { nice, span } from './say.ts'

const reason = {
  few: 'Too few throws',
  coverage: 'Too many misses',
  wide: 'Ring too wide',
  aim: 'Aim helped too little',
}

export function LandingChecks({ data }: { data: Pick<HabitData, 'madeUp' | 'landings'> }) {
  if (!data.landings) return null
  return <section className="card mt-12" aria-labelledby="throw-checks">
    <h2 id="throw-checks" className="m-0 text-2xl font-black">Where do throws land?</h2>
    {data.madeUp && <p className="note">Made-up throws and hits.</p>}
    <p>We estimate from the aim and the floor ahead. We check whether the first player hurt was inside the ring.
      If an estimate falls off the floor, we move it to the nearest place somebody walked.</p>
    <p>Smokes, traps and flashes hurt nobody, so we cannot check them.</p>
    <details>
      <summary className="min-h-12 cursor-pointer py-3 font-bold">See all 11 checks</summary>
      <table className="how-tests" aria-labelledby="throw-checks">
        <thead><tr><th scope="col">Ability</th><th scope="col">Result</th><th scope="col">Radius</th><th scope="col">Newer throws inside</th></tr></thead>
        <tbody>{data.landings.tests.map(t => <tr key={t.ability}>
          <th scope="row">{nice(t.ability)}</th>
          <td>{t.reason ? reason[t.reason] : 'Passed'}</td>
          <td>{t.ring === null ? 'No ring' : `${t.ring} m radius`}</td>
          <td>{t.held === null || !t.casts ? `${t.casts} newer throws` : `${t.held} of ${t.casts} inside`}{t.from && `, ${span(t)}`}</td>
        </tr>)}</tbody>
      </table>
    </details>
  </section>
}
