// One soft note as each player reaches the spot. Made here with plain tones. Off until somebody presses for it.
const NOTES = [392, 440, 523.25, 587.33, 659.25]
let audio: AudioContext | null = null

/** Browsers only allow sound after a press, so call this from the press. */
export function wakeSound() {
  try { audio ??= new AudioContext(); void audio.resume() } catch { /* no sound here, and nothing else changes */ }
}
export function softNote(order: number) {
  if (!audio) return
  const now = audio.currentTime
  const tone = audio.createOscillator()
  const loud = audio.createGain()
  tone.type = 'sine'
  tone.frequency.value = NOTES[order % NOTES.length]!
  loud.gain.setValueAtTime(0, now)
  loud.gain.linearRampToValueAtTime(0.12, now + 0.03)
  loud.gain.exponentialRampToValueAtTime(0.0001, now + 0.7)
  tone.connect(loud).connect(audio.destination)
  tone.start(now)
  tone.stop(now + 0.75)
}
