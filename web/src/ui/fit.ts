// A long word gets smaller letters before it splits in the middle. Nothing is cut off or hidden.
const SMALLEST = 14

/** The words of an element's own text. One word can be several pieces of text, such as a quote mark and a name. */
function words(e: Element) {
  const found: Range[] = []
  let run: Text[] = []
  const read = () => {
    // A line may end after a hyphen, so the two sides of it are two words.
    for (const word of run.map((node) => node.data).join('').matchAll(/[^\s-]{2,}/g)) {
      const range = document.createRange()
      let before = 0
      for (const node of run) {
        const from = word.index - before
        const to = from + word[0].length
        if (from >= 0 && from < node.length) range.setStart(node, from)
        if (to > 0 && to <= node.length) range.setEnd(node, to)
        before += node.length
      }
      found.push(range)
    }
    run = []
  }
  for (const node of e.childNodes) {
    if (node instanceof Text) run.push(node)
    else if (node instanceof Element) read()
  }
  read()
  return found
}

/** On two lines. The pieces of one line on a tilted card differ a little in height, so a little does not count. */
function split(word: Range) {
  const [first, ...rest] = [...word.getClientRects()].filter((box) => box.width >= 1)
  return rest.some((box) => box.top - first!.top > first!.height / 3)
}

function fit() {
  // Start again from the letters the style sheet asks for: there may be more room now.
  for (const e of document.querySelectorAll<HTMLElement>('[data-fit]')) {
    e.style.fontSize = e.dataset.fit!
    delete e.dataset.fit
  }
  for (const e of document.body.querySelectorAll<HTMLElement>('*')) {
    // Words for a screen reader alone sit in a box one pixel wide.
    if (e.closest('svg, select, textarea') || e.closest('.sr-only')?.clientWidth === 1) continue
    const own = words(e)
    if (!own.some(split)) continue
    e.dataset.fit = e.style.fontSize
    let size = parseFloat(getComputedStyle(e).fontSize)
    while (size > SMALLEST && own.some(split)) e.style.fontSize = `${(size = Math.max(SMALLEST, size - 1))}px`
  }
}

/** Once for the whole site: after the words, the room or the text size change. */
export function fitWords() {
  let waiting = 0
  const later = () => { waiting ||= requestAnimationFrame(() => { waiting = 0; fit() }) }
  new ResizeObserver(later).observe(document.body)
  new MutationObserver(later).observe(document.body, { subtree: true, childList: true, characterData: true, attributeFilter: ['open', 'hidden', 'class'] })
  document.fonts.addEventListener('loadingdone', later)
}
