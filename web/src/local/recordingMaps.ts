import { headers, listings, sample, type Content, type Header, type Released } from '../content.ts'
import releases from '../source/released.json' with { type: 'json' }

export const released = releases as unknown as Released

// Keep the original practice indices before the released scenes.
export function withRecordings(extra: Released, runs: Header[]): Content {
  const scenes = [...sample.scenes, ...extra.scenes]
  return {
    ...sample, scenes, habits: [...sample.habits, ...extra.habits], places: { ...sample.places, ...extra.places },
    recorded: listings(scenes, runs),
  }
}

export const recordings = withRecordings(released, headers)
