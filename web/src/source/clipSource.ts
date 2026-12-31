import type { ClipIndex, Clips } from './clips.ts'
import { selected } from './index.ts'
import { mayShow } from './matchEnd.ts'

declare const __CLIP_INDEX__: ClipIndex | null

export function availableClips(madeUp: boolean) {
  if (!mayShow(madeUp, Date.now())) return
  if (selected) return selected.loadClips && selected.clipIndex?.madeUp === madeUp ? selected.clipIndex : undefined
  if (madeUp && typeof __CLIP_INDEX__ !== 'undefined' && __CLIP_INDEX__?.madeUp) return __CLIP_INDEX__
}

let download: Promise<Clips> | undefined
export async function loadClips(signal: AbortSignal) {
  try {
    if (selected) return await selected.loadClips?.(AbortSignal.any([signal, AbortSignal.timeout(8000)]))
    const index = availableClips(true)
    if (!index) return null
    return await (download ??= import('./bundledClips.ts').then(m => m.bundledClips(index)))
  } catch {
    download = undefined
    return null
  }
}
