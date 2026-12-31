import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { URL } from 'node:url'

const read = name => readFileSync(new URL('../App/' + name + '.swift', import.meta.url), 'utf8')

test('Done asks before discarding a nearby card that a phone may still need', () => {
  const page = read('Screens/LastPages')
  for (const text of ['shouldConfirmClose', 'Some phones do not have the last line yet.',
    'Button("Keep open", role: .cancel)', 'Button("Close anyway", role: .destructive)']) {
    assert.ok(page.includes(text), text)
  }
})

test('private pages cover the window when the scene leaves the foreground', () => {
  const cover = read('RoomExtras')
  for (const text of ['UIScene.willDeactivateNotification', 'UIScene.didActivateNotification',
    'window.addSubview(cover)', 'cover.removeFromSuperview()']) {
    assert.ok(cover.includes(text), text)
  }
  for (const page of ['DuckApp', 'Screens/LiveRoom', 'Screens/NearbyRoom', 'Screens/Draw']) {
    assert.ok(read(page).includes('SwitcherCover('), page)
  }
})

test('the coach reads both parts of the live invite aloud', () => {
  const page = read('Screens/LiveRoom')
  assert.ok(page.includes('spokenCode(visible, includeRoom: true)'))
})
