import { bundled, roomAddress, switchSeason } from '../source/pin.ts'
import { Poster } from '../ui/Poster.tsx'
import { Title } from '../ui/Title.tsx'

export function SeasonChange({ wanted, invite }: { wanted: string; invite?: string | undefined }) {
  const base = document.querySelector<HTMLScriptElement>('script[data-app][data-source]')?.dataset.source?.trim()
  const available = wanted === bundled || (base && roomAddress(base, wanted))
  return <div className="start flex"><Poster coach="listens" title={<Title lines={['Change', 'seasons']} size="xl" stack />}>
    <div className="grid gap-4 justify-items-start">
      <p className="m-0 text-xl font-black" role="alert">{available ? 'This room uses a different season.' : 'This room uses a season that is no longer available.'}</p>
      {available ? <button className="button" onClick={() => switchSeason(wanted, invite)}>Use the room season</button>
        : <a className="toggle" href="/coach">Open a new room</a>}
    </div>
  </Poster></div>
}
