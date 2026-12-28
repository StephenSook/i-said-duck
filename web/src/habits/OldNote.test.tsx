import { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- Run a form submission in memory
import { expect, it, vi } from 'vitest'
import { read } from './count.ts'
import { OldNote } from './OldNote.tsx'
import { shipped } from './testing.ts'

it('checking the Geese note cannot open the Swans result', () => {
  const data = shipped()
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
