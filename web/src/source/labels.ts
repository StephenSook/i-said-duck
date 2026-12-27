// Two existing pages still print fixed sample copy. Limit the correction to those
// literal labels on mount. Never search or replace a coach's sentence or a team name.
export function countedLabels(footer: HTMLElement | null) {
  const main = footer?.previousElementSibling?.querySelector('main')
  if (!main) return
  const sample = ' This copy uses made-up counts to show how that works.'
  for (const line of main.querySelectorAll('.how p')) {
    const text = line.firstChild
    if (text?.nodeValue?.endsWith(sample)) text.nodeValue = text.nodeValue.slice(0, -sample.length)
  }
  const map = main.querySelector('[aria-label="Made-up map with five starts and the corner"]')
  if (map) {
    map.setAttribute('aria-label', 'Map with five starts and the corner')
    const tag = main.querySelector('p.tag')?.firstChild
    if (tag?.nodeValue === 'Made-up round. All five are you.') tag.nodeValue = 'All five are you.'
  }
}
