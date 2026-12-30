import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { URL } from 'node:url'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const project = read('project.yml')
const table = read('App/Screens/TableScreen.swift')

test('the app and image validation test use the original printed sheet and its measurements', () => {
  for (const name of ['map-card.pdf', 'card.json']) {
    assert.equal(project.split('../../print/' + name).length - 1, 2, name)
  }
})

test('the printed card button needs image tracking and a matching round', () => {
  assert.ok(table.includes('Show it on the printed card'))
  assert.ok(table.includes('ARImageTrackingConfiguration.isSupported'))
  assert.ok(table.includes('.fits(table)'))
})

test('the camera prompt and About name the code and the printed card', () => {
  for (const line of [project.split('\n').find(row => row.includes('NSCameraUsageDescription')), read('App/Screens/About.swift')]) {
    assert.ok(line.includes('code') && line.includes('printed card'))
  }
})
