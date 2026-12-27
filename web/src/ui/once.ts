// Pressing a button twice does its action once. One listener for the whole site, so no screen can forget it.
const SAME_PLACE = 16
const SAME_PRESS = 400

export function pressOnce(root: Document = document) {
  let last = { x: 0, y: 0, at: -Infinity }
  const button = (e: Event) => (e.target as Element | null)?.closest?.('button, a, [type=submit]')
  root.addEventListener('click', (e) => {
    if (!button(e)) return
    const near = Math.hypot(e.clientX - last.x, e.clientY - last.y) < SAME_PLACE && e.timeStamp - last.at < SAME_PRESS
    // A browser counts quick mouse clicks for us. For fingers we count them here.
    const second = e.detail > 1 || ((e as PointerEvent).pointerType === 'touch' && near)
    if (second) { e.preventDefault(); e.stopPropagation() } else last = { x: e.clientX, y: e.clientY, at: e.timeStamp }
  }, { capture: true })
  // Holding Enter down sends the press again and again.
  root.addEventListener('keydown', (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ') && button(e)) e.preventDefault() }, { capture: true })
}
