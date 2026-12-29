import type { Shown } from '@duck/contracts'
import { useEffect, useState } from 'react'
import { sealHolds, sealMessage } from '../local/seal.ts'
import { CARD_USE } from '../ui/words.ts'

export function SealLine({ room, shown, locked = '', solo = false }: { room: string; shown: Shown; locked?: string; solo?: boolean }) {
  const [check, setCheck] = useState<{ room: string; shown: Shown; holds: boolean }>()
  useEffect(() => {
    let current = true
    void sealHolds(room, shown).catch(() => false).then(holds => {
      if (current) setCheck({ room, shown, holds })
    })
    return () => { current = false }
  }, [room, shown])

  // Reserve the line while checking, without carrying a previous round's claim forward.
  if (check?.room !== room || check.shown !== shown)
    return <span className="invisible">{CARD_USE} {locked}Checking the coach's answers against the seal.</span>
  const message = sealMessage(room, shown, check.holds, { solo })
  if (typeof message !== 'string') return <strong role="alert">{message.warning}</strong>
  return <>{CARD_USE} {locked}<span>{message}</span></>
}
