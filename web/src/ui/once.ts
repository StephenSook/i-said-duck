// Pressing a button twice does its action once. One listener for the whole site, so no screen can forget it.
const SAME_PLACE = 16
const SAME_PRESS = 400

export function pressOnce(root: Document = document) {
  root.addEventListener('keydown', e => {
    root.documentElement.dataset.keyboard = ''
    if (e.key !== 'Enter' && e.key !== ' ') last.button = null
  }, true)
  root.addEventListener('pointerdown', () => { delete root.documentElement.dataset.keyboard }, true)
  let last: { button: Element | null; x: number; y: number; at: number } = { button: null, x: 0, y: 0, at: -Infinity }
  const button = (e: Event) => (e.target as Element | null)?.closest?.('button, a, [type=submit]') ?? null
  root.addEventListener('click', (e) => {
    const on = button(e)
    if (!on) return
    const soon = e.timeStamp - last.at < SAME_PRESS
    // A browser counts quick mouse clicks for us, even when the first one put another button under the pointer.
    // Fingers we count by place. A key, a switch or a script has no place, so there it is the same button again.
    const second = e.detail > 1 || (soon && (e.detail === 0 ? on === last.button && !on.hasAttribute('aria-haspopup')
      : (e as PointerEvent).pointerType === 'touch' && Math.hypot(e.clientX - last.x, e.clientY - last.y) < SAME_PLACE))
    if (second) { e.preventDefault(); e.stopPropagation() } else last = { button: on, x: e.clientX, y: e.clientY, at: e.timeStamp }
  }, { capture: true })
  // Holding Enter down sends the press again and again.
  root.addEventListener('keydown', (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ') && button(e)) e.preventDefault() }, { capture: true })
}
