export function buildId(id: string | undefined, status: string | null) {
  if (status?.trim()) return 'dirty'
  if (status !== null && id && /^[0-9a-f]{12}$/.test(id)) return id
  return null
}
