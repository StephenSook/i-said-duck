export function roomKind(id: string | null) {
  if (id && /^[\w-]{22}$/.test(id)) return 'live'
  if (id && /^[\w-]{5}$/.test(id)) return 'practice'
  return null
}
