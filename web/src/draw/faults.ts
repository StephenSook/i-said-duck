import type { Usable } from '@duck/reader'

/** Why a drawing is refused, and what to do. Nothing here is ever scored. */
export const DRAWING_FAULTS: Record<Exclude<Usable, 'ok'>, [why: string, fix: string]> = {
  empty: ['There is no path yet.', 'Drag from your dot to where you would go.'],
  'too-short': ['That path is too short to read.', 'Drag a little further.'],
  scribble: ['That path loops too much to read.', 'Draw one line to where you would go.'],
  'too-far': ['That takes more than the usual top speed.', 'Leave earlier or go somewhere closer.'],
}
