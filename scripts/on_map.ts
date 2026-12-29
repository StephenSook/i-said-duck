// Holds every point of an upload against the size of its own map: players, spots, places, walls, walks, counts and starts.
// It looks for anything with an x and a y, so a new kind of point is checked too. A point whose map is not known counts as wrong.
type Size = { w: number; h: number }
type Any = Record<string, unknown>
const object = (v: unknown): v is Any => typeof v === 'object' && v !== null && !Array.isArray(v)
const sizeOf = (v: unknown): Size | undefined => object(v) && object(v.size) ? v.size as Size : undefined

/** The names of the files with a point off its map. `files` is the whole upload, by name, as it was read from JSON. */
export function offMap(files: Map<string, unknown>): string[] {
  const sizes = new Map<string, Size>()
  /** Habit and round ids, with the name of their map. Some lists give only the id. */
  const mapOf = new Map<string, string>()
  const learn = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(learn)
    if (!object(v)) return
    const size = sizeOf(v)
    if (size) sizes.set(String(v.name), size)
    if (typeof v.id === 'string' && typeof v.map === 'string') mapOf.set(v.id, v.map)
    Object.values(v).forEach(learn)
  }
  files.forEach(learn)

  const wrong = (v: unknown, size: Size | undefined): boolean => {
    if (Array.isArray(v)) return v.some((one) => wrong(one, size))
    if (!object(v)) return false
    const { x, y } = v
    if ('x' in v || 'y' in v) return !size || !(Number(x) >= 0 && Number(y) >= 0 && Number(x) <= size.w && Number(y) <= size.h)
    const map = typeof v.map === 'string' ? v.map : object(v.scene) ? v.scene.map : mapOf.get(String(v.habitId))
    const here = sizeOf(v) ?? (map === undefined ? size : sizes.get(String(map)))
    return Object.entries(v).some(([key, child]) => wrong(child, here ?? sizes.get(mapOf.get(key) ?? '')))
  }
  return [...files].filter(([, file]) => wrong(file, undefined)).map(([name]) => name)
}
