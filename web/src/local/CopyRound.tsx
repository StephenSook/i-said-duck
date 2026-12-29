import { useEffect, useState } from 'react'
import type { Room } from './room.ts'
import { roundLink } from './roundLink.ts'
import { tooLong } from './share.ts'

export function CopyRound({ room }: { room: Room }) {
  const [ready, setReady] = useState<{ room: Room; link: string }>()
  const link = ready?.room === room ? ready.link : ''
  const [notice, setNotice] = useState('')
  const [manual, setManual] = useState(false)
  // Safari needs the clipboard write in the key press, after compression has finished.
  useEffect(() => {
    let here = true
    void roundLink(room, location.origin).then(link => { if (here) setReady({ room, link }) }, error => {
      if (here) setNotice(error instanceof Error && error.message === tooLong ? tooLong : 'Could not make the link.')
    })
    return () => { here = false }
  }, [room])
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setManual(false)
      setNotice('Link copied.')
    } catch {
      setManual(true)
      setNotice('This browser could not copy the link. Copy it from the field below.')
    }
  }
  return <>
    <button className="toggle" type="button" disabled={!link} onClick={copy}>Copy a link to this round</button>
    {notice && <span role="status">{notice}</span>}
    {manual && <label className="grid gap-1"><b>Round link</b>
      <textarea className="field" rows={3} readOnly value={link} onFocus={e => e.currentTarget.select()} />
    </label>}
  </>
}
