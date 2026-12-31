import maps from '../../../content/made-up/maps.json'
import court from '../../../content/made-up/season/scenes.json'
import roof from '../../../content/made-up/season/rooftops.json'
import { sample, type PracticeRecord } from '../content.ts'
import { checkAfter, type ClipIndex, type Clips } from './clips.ts'
import { clipFields, requireValid as check } from './fields.ts'

export async function bundledClips(index: ClipIndex) {
  const urls = import.meta.glob<string>('../../../content/made-up/season/clips.json',
    { query: '?url&no-inline', import: 'default', eager: true })
  const url = Object.values(urls)[0]
  check(url)
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
  check(response.ok)
  const file: Clips = await response.json()
  check(clipFields(file))
  const data = {
    madeUp: true, practice: [...sample.scenes, ...court, ...roof.scenes] as PracticeRecord[],
    worlds: Object.fromEntries([sample.world, ...maps.maps].map(w => [w.name, w])),
  }
  checkAfter(file, data, index)
  checkAfter(index, data, file)
  return file
}
