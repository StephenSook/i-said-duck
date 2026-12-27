// Small notes kept in this tab only. Nothing here leaves the browser.
const memory = new Map<string, string>()

/** Returns false when the browser would not save it, so the page can say so. It still works until the page closes. */
export function keep(key: string, value: unknown): boolean {
  const text = JSON.stringify(value)
  try {
    if (value === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, text)
    memory.delete(key)
    return true
  } catch {
    memory.set(key, text)
    return false
  }
}
export function kept<T>(key: string): T | null {
  let text = memory.get(key)
  try { text ??= sessionStorage.getItem(key) ?? undefined } catch { /* storage is off, so only the memory counts */ }
  try { return JSON.parse(text ?? 'null') as T | null } catch { return null }
}
