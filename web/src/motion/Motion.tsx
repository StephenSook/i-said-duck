import { createContext, useContext, useState, type ReactNode } from 'react'
import { gsap } from 'gsap'
import { useGSAP } from '@gsap/react'
import './motion.css'
import { useStill } from '../ui/motion.ts'

gsap.registerPlugin(useGSAP)
gsap.config({ autoSleep: 1 })

// Each provider owns its animations, including those inside modal dialogs.
class Director {
  keyboard = false
  slow: boolean
  constructor(slow: boolean) { this.slow = slow }
  still = false
  active = new Set<gsap.core.Animation>()
  loops = new Set<gsap.core.Animation>()

  finish = () => {
    for (const move of this.active) move.totalProgress(1)
  }

  play(move: gsap.core.Animation, done?: () => void) {
    const release = () => { this.active.delete(move) }
    move.eventCallback('onInterrupt', release)
    move.eventCallback('onComplete', () => { release(); done?.() })
    this.active.add(move)
    if (this.still || this.keyboard) move.totalProgress(1)
    else move.timeScale(this.slow ? 0.25 : 1).play()
  }
}

const Motion = createContext<{ director: Director; still: boolean; idle: boolean } | null>(null)
export function useMotion() {
  const policy = useContext(Motion)
  if (!policy) throw new Error('Wrap motion components in MotionProvider')
  return policy
}

export function MotionProvider({ drawing = false, paused = false, slow = false, children }: {
  drawing?: boolean; paused?: boolean; slow?: boolean; children: ReactNode
}) {
  const [director] = useState(() => new Director(slow))
  const reduced = useStill()
  const [hidden, setHidden] = useState(document.hidden)
  const still = reduced || drawing
  useGSAP(() => {
    director.still = still || hidden
    director.slow = slow
    if (director.still) director.finish()
    for (const loop of director.loops) loop.timeScale(slow ? 0.25 : 1)
  }, [still, slow, hidden])
  useGSAP(() => {
    const controller = new AbortController()
    const options = { capture: true, signal: controller.signal }
    document.addEventListener('visibilitychange', () => setHidden(document.hidden), options)
    window.addEventListener('keydown', () => { director.keyboard = true; director.finish() }, options)
    window.addEventListener('pointerdown', () => { director.keyboard = false; director.finish() }, options)
    window.addEventListener('pointermove', () => { director.keyboard = false }, options)
    window.addEventListener('click', e => { director.keyboard = !e.detail; director.finish() }, options)
    return () => controller.abort()
  })
  return <Motion value={{ director, still, idle: !still && !paused && !hidden }}>{children}</Motion>
}

export function watch(node: Element, change: (visible: boolean) => void) {
  const observer = new IntersectionObserver(entries => change(entries.at(-1)!.isIntersecting))
  observer.observe(node)
  return () => observer.disconnect()
}
