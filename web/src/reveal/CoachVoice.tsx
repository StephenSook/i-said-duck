import { useEffect, useRef, useState } from 'react'
import type { Voice } from '../content.ts'
import { date, type Run } from '../local/recordings.ts'
import { voiceFor } from '../local/voices.ts'
import { pauseVoice, playVoice } from './sound.ts'

export default function DrawingVoice({ run }: { run: Run }) {
  return <CoachVoice key={run.id} voice={voiceFor(run)} />
}

export function CoachVoice({ voice }: { voice?: Voice }) {
  if (!voice || !date(voice.consent) || !/^[a-f0-9]{64}\.(mp3|m4a)$/.test(voice.file)) return null
  return <Clip key={voice.file} {...voice} />
}

function Clip({ file, caption }: Voice) {
  const ref = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const clip = ref.current!
    const stop = () => pauseVoice(clip)
    window.addEventListener('pagehide', stop)
    return () => {
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [])
  const press = () => {
    const clip = ref.current!
    if (!clip.paused) return pauseVoice(clip)
    if (!clip.src || failed) clip.src = '/voices/' + file
    setFailed(false)
    playVoice(clip).catch(error => {
      if (error.name !== 'AbortError') {
        pauseVoice(clip)
        setFailed(true)
      }
    })
  }
  return <>
    {caption && <span className="typed wrap-anywhere">Coach said "{caption}"</span>}
    <button type="button" className="toggle justify-self-start print:hidden" aria-pressed={playing} onClick={press}>
      Hear the coach{playing && <span className="ml-2" aria-hidden="true">Ⅱ</span>}
    </button>
    <audio ref={ref} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
    {failed && <span role="status">Could not play the sound.</span>}
  </>
}
