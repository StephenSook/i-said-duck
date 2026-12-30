// One soft note as each player reaches the spot. Made here with plain tones. Off until somebody presses for it.
const NOTES = [392, 440, 523.25, 587.33, 659.25]
let audio: AudioContext | null = null
let voice: HTMLAudioElement | undefined
let silence: (() => void) | undefined
const ringing = new Set<OscillatorNode>()

export function pauseVoice(clip: HTMLAudioElement) {
  clip.pause()
  if (voice === clip) voice = undefined
}

export function playVoice(clip: HTMLAudioElement) {
  if (voice) pauseVoice(voice)
  silence?.()
  stopNotes()
  voice = clip
  return clip.play()
}

export function stopNotes() {
  silence = undefined
  for (const tone of ringing) tone.disconnect()
  ringing.clear()
}

/** Browsers only allow sound after a press, so call this from the press. */
export function wakeSound(off: () => void) {
  if (voice) pauseVoice(voice)
  silence = off
  try { audio ??= new AudioContext(); void audio.resume() } catch { /* no sound here, and nothing else changes */ }
}
export function softNote(order: number) {
  if (!audio || !silence) return
  const now = audio.currentTime
  const tone = audio.createOscillator()
  const loud = audio.createGain()
  tone.type = 'sine'
  tone.frequency.value = NOTES[order % NOTES.length]!
  loud.gain.setValueAtTime(0, now)
  loud.gain.linearRampToValueAtTime(0.12, now + 0.03)
  loud.gain.exponentialRampToValueAtTime(0.0001, now + 0.7)
  tone.connect(loud).connect(audio.destination)
  ringing.add(tone)
  tone.onended = () => ringing.delete(tone)
  tone.start(now)
  tone.stop(now + 0.75)
}
