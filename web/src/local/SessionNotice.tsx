import { useEffect, useState } from 'react'
import { watchCleanup } from './session.ts'

export function SessionNotice({ roomId }: { roomId: string }) {
  const [notice, setNotice] = useState('')
  useEffect(() => watchCleanup(roomId, setNotice), [roomId])
  return notice && <p role="alert" className="card fault m-0 print:hidden">{notice}</p>
}
