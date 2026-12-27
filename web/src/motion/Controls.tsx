import { useId, useRef, type ComponentProps, type ReactNode } from 'react'
import { gsap } from 'gsap'
import { useGSAP } from '@gsap/react'
import { useLocation } from 'react-router'
import { useMotion } from './Motion.tsx'

export function BounceButton({ className = '', ...props }: ComponentProps<'button'>) {
  const { director, still } = useMotion()
  const scale = (node: HTMLButtonElement, value: number, duration: number) => {
    if (still || node.disabled) return
    gsap.killTweensOf(node)
    director.play(gsap.to(node, { scale: value, duration, ease: 'back.out(2)' }))
  }
  return <button type="button" className={'bounce ' + className} {...props}
    onPointerEnter={e => { if (e.pointerType === 'mouse') scale(e.currentTarget, 1.06, .4) }}
    onPointerDown={e => scale(e.currentTarget, .97, .12)}
    onPointerUp={e => scale(e.currentTarget, 1, .12)}
    onPointerCancel={e => scale(e.currentTarget, 1, .12)}
    onPointerLeave={e => scale(e.currentTarget, 1, .2)}
    style={{ ...props.style, ...(still ? { transform: 'none' } : {}) }} />
}

function Sheet({ menu, label, children }: { menu?: boolean; label: string; children: ReactNode }) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const { director } = useMotion()
  function show(open: boolean) {
    const node = dialog.current!
    if (open) node.showModal()
    const away = { y: -innerHeight, rotation: menu ? -12 : 0 }
    const here = { y: 0, rotation: 0 }
    director.play(gsap.fromTo(node, open ? away : here, {
      ...(open ? here : away), duration: open ? menu ? .5 : .4 : .2, ease: open ? 'power3.out' : 'power2.in',
    }), () => {
      if (!open) {
        node.close()
        trigger.current?.focus({ preventScroll: true })
      }
    })
  }
  return <>
    <BounceButton ref={trigger} aria-label={label} aria-controls={id} aria-haspopup="dialog" className={menu ? 'milk' : ''} onClick={() => show(true)}>{label}</BounceButton>
    <dialog id={id} ref={dialog} aria-label={label} className={'tilt-sheet ' + (menu ? 'menu-sheet' : '')}
      onClick={e => {
        if (e.target instanceof Element && e.target.closest('a')) show(false)
      }}
      onCancel={e => { e.preventDefault(); show(false) }}>
      <BounceButton onClick={() => show(false)}>Close</BounceButton>
      {children}
    </dialog>
  </>
}

export function MenuSheet({ children }: { children: ReactNode }) {
  return <Sheet menu label="Menu">{children}</Sheet>
}

export function TiltSheet({ label, children }: { label: string; children: ReactNode }) {
  return <Sheet label={label}>{children}</Sheet>
}

// Keep mounted outside the content boundary. A navigation never depends on the sweep.
export function Curtain() {
  const { key } = useLocation()
  const previous = useRef(key)
  const paint = useRef<SVGSVGElement>(null)
  const { director, still } = useMotion()
  useGSAP(() => {
    if (key !== previous.current && !still && !director.keyboard) {
      director.play(gsap.fromTo(paint.current, { x: 0, xPercent: -101 }, { xPercent: 101, duration: .7, ease: 'power1.inOut' }))
    }
    previous.current = key
  }, { dependencies: [key, still], revertOnUpdate: true })
  // Hand-cut scallops and two drops on a single moving plane.
  return <svg ref={paint} className="paint" aria-hidden="true" viewBox="0 0 140 100" preserveAspectRatio="none">
    <path data-layer="paint" fill="#00aeef" d="M8 0H124Q142 5 122 18Q150 24 124 45Q146 49 120 72Q150 86 126 100H6Q0 86 17 71Q-5 68 14 41Q-6 31 15 18Z"/>
    <g data-layer="drops" fill="#00aeef"><circle cx="136" cy="14" r="3"/><circle cx="4" cy="78" r="2"/></g>
  </svg>
}
