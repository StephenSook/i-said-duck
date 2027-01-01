import { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- Run a form submission in memory
import { expect, it, vi } from 'vitest'
import { check, read } from './count.ts'
import { OldNote } from './OldNote.tsx'
import { shipped } from './testing.ts'

const data = shipped()
const look = read(new URLSearchParams(), data)
const verdicts = (html: string) => [...html.matchAll(/data-note="([^"]+)"/g)].map(m => m[1])

function render(text: string) {
  function Submitted() {
    const [submitted, setSubmitted] = useState(false)
    const form = OldNote({ look, data, onShow: vi.fn() })
    if (!submitted) {
      const label = form.props.children[0]
      const textarea = label.props.children[1]
      textarea.props.onChange({ target: { value: text } })
      form.props.onSubmit({ preventDefault() {} })
      setSubmitted(true)
    }
    return form
  }
  return renderToStaticMarkup(<Submitted />)
}

it('refuses words that reverse a note but keeps harmless extras on a single line', () => {
  expect(data.madeUp).toBe(true)
  const line = 'Teapots courtyard defence turret'
  for (const word of ['no', 'NOT', 'Never', 'without', 'stopped', 'rarely', "don't", "doesn't", 'DON\u2019T',
    'doesn\u2019t', 'no longer', "isn't", 'can\u2019t', 'hardly', 'seldom', 'cannot', 'gone', 'ceased', 'skipped']) {
    expect(verdicts(render('Teapots courtyard defence ' + word + ' turret')), word).toEqual(['unmatched'])
  }
  expect(render(line + ' no longer')).toContain('Take out &quot;no longer&quot; or use the menus.')
  const extra = line + ' notebook'
  expect(verdicts(render(extra))).toEqual(['true'])
  expect(verdicts(render([line, extra, line + ' no longer'].join('\n')))).toEqual(['true', 'unmatched', 'unmatched'])
})

it('checks the first 40 nonblank lines in order and never guesses an unmatched line', () => {
  const lines = ['Teapots courtyard defence turret', 'quackword', 'Lanterns courtyard defence trapwire',
    'Kettles rooftops defence alarmbot', 'Geese or Swans Pondside defence Alarm box', 'Acorns courtyard defence trapwire']
  const mixed = render(lines.join('\r\n\r\n'))
  expect(verdicts(mixed)).toEqual(['true', 'unmatched', 'gone', 'unclear', 'unmatched', 'no-count'])
  expect(mixed).toContain('Your notes on Lanterns are out of date.')
  expect(verdicts(render('quackword'))).toEqual(['unmatched'])
  // One known word: the menus on the page show the rest, so the answer is about what they show.
  expect(verdicts(render('Teapots'))).toEqual([check({ team: 'Teapots', map: look.map, side: look.side, ability: look.ability, place: '' }, data).word])
  const long = render([...Array(40).fill(lines[0]), lines[2]].join('\n'))
  expect(verdicts(long)).toEqual(Array(40).fill('true'))
  expect(long).toContain('Only the first 40')
})

it('checking the Geese note cannot open the Swans result', () => {
  expect(data.madeUp).toBe(true)
  const swans = data.habits.find(h => h.team === 'The Swans')!
  // Re-render with the same form state after submitting the default note.
  function Submitted({ switchTeam }: { switchTeam: boolean }) {
    const [submitted, setSubmitted] = useState(false)
    const look = read(new URLSearchParams(submitted && switchTeam ? { habit: swans.id } : {}), data)
    const form = OldNote({ look, data, onShow: vi.fn() })
    if (!submitted) {
      form.props.onSubmit({ preventDefault() {} })
      setSubmitted(true)
    }
    return form
  }
  expect(renderToStaticMarkup(<Submitted switchTeam={false} />)).toContain('data-note=')
  expect(renderToStaticMarkup(<Submitted switchTeam />).includes('data-note=')).toBe(false)
})
