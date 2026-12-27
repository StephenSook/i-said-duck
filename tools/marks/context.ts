import { createContext } from 'react'
import type { Draft } from '@duck/contracts'
export const PadContext = createContext<{ initial: Draft | null; save: (draft: Draft) => void }>({
  initial: null,
  save: () => {},
})

/** A saved drawing, in the shape the pad keeps while somebody draws. */
export const padOf = (draft: Draft | null) =>
  draft && {
    path: draft.hold ? [] : draft.path,
    strokes: draft.hold ? [] : (draft.strokeMs ?? []),
    hold: draft.hold ?? false,
    place: '',
    leaveAt: draft.leaveAt,
    ability: draft.stamp?.ability ?? '',
    at: draft.hold ? 1 : (draft.stamp?.at ?? 1),
    level: draft.endLevel,
  }
