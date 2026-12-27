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
export function kept<T>(key: string, damaged: T | null = null): T | null {
  let text = memory.get(key)
  try { text ??= sessionStorage.getItem(key) ?? undefined } catch { /* storage is off, so only the memory counts */ }
  if (text === undefined) return null
  try { return JSON.parse(text) as T ?? damaged } catch { return damaged }
}

export function forgetMatching(pattern: RegExp) {
  const keys = new Set(memory.keys())
  try { for (const key of Object.keys(sessionStorage)) keys.add(key) } catch { /* storage is off */ }
  for (const key of keys) if (pattern.test(key)) keep(key, null)
}
