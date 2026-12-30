// Epoch milliseconds for round timestamps, advancing only with elapsed page time.
export const pageTime = () => Math.floor(performance.timeOrigin + performance.now())

/** When the coach may show the arrows. The room keeps the real time, so a slow clock here never waits longer than its 30 seconds. */
export const opensAt = (iso: string, seen: number) => Math.min(Date.parse(iso), seen + 30_000)
