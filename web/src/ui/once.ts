// Pressing a button twice does its action once. One listener for the whole site, so no screen can forget it.
const SAME_PLACE = 16
const SAME_PRESS = 400

export function pressOnce(root: Document = document) {
  let last: { button: Element | null; x: number; y: number; at: number } = { button: null, x: 0, y: 0, at: -Infinity }
  const button = (e: Event) => (e.target as Element | null)?.closest?.('button, a, summary, [role=button], [type=submit]') ?? null
  let key = ''
  const reset = () => { key = ''; last.button = null; last.at = -Infinity }
  root.addEventListener('input', reset, true)
  root.addEventListener('keydown', e => {
    root.documentElement.dataset.keyboard = ''
    if (e.key !== 'Enter' && e.key !== ' ') return reset()
    // A dialog can move focus to Close or even Delete between the two key presses.
    if ((e.repeat && button(e)) || (key === e.key && last.button && e.timeStamp - last.at < SAME_PRESS)) {
      e.preventDefault()
      key = ''
    } else key = button(e) ? e.key : ''
  }, true)
  // Safari can leave a focused control off the screen, and Firefox half off. After a key it comes into view.
  // Headings that a new step focuses have their own rule, and a hand needs none: a page that moves under a finger loses the press.
  root.addEventListener('focusin', e => {
    const on = e.target as HTMLElement
    if (on.tabIndex >= 0 && !down && 'keyboard' in root.documentElement.dataset) on.scrollIntoView({ block: 'nearest' })
  })
  let down = false
  let touch = false
  root.addEventListener('pointerdown', e => { down = true; touch = e.pointerType === 'touch'; key = '' }, true)
  for (const end of ['pointerup', 'pointercancel']) root.addEventListener(end, () => { down = false }, true)
  // At the end of a press, not at its start: the page may move here, and a press that starts on a button must end on it.
  const byHand = () => { delete root.documentElement.dataset.keyboard }
  root.addEventListener('pointercancel', byHand, true)
  const near = (point: MouseEvent | Touch) => Math.hypot(point.clientX - last.x, point.clientY - last.y) < SAME_PLACE
  root.addEventListener('click', (e) => {
    if (e.detail) byHand()
    const on = button(e)
    const soon = last.button && e.timeStamp - last.at < SAME_PRESS
    // A browser counts quick mouse clicks for us, even when the first one put another button under the pointer.
    // Fingers we count by place. A key, a switch or a script has no place, so there it is the same button again.
    const second = e.detail > 1 && on || (soon && (e.detail === 0 ? on === last.button
      : (e.detail > 1 || touch || (e as PointerEvent).pointerType === 'touch') && near(e)))
    if (second) { e.preventDefault(); e.stopPropagation() }
    else if (on) last = { button: on, x: e.clientX, y: e.clientY, at: e.timeStamp }
  }, { capture: true })
  // The second press can also land on what took the button's place: a slider, a list or the map. Those answer the first touch, not the click.
  const stray = (e: MouseEvent | TouchEvent) => {
    const at = 'touches' in e ? e.touches[0] : e
    if (!at || e.timeStamp - last.at >= SAME_PRESS || last.button?.contains(e.target as Node)) return
    if (near(at)) { if (e.cancelable && e.type !== 'pointerdown') e.preventDefault(); e.stopPropagation() }
  }
  for (const kind of ['pointerdown', 'mousedown', 'touchstart'] as const) root.addEventListener(kind, stray, { capture: true, passive: false })
}
