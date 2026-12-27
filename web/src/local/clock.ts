// Epoch milliseconds for round timestamps, advancing only with elapsed page time.
export const pageTime = () => Math.floor(performance.timeOrigin + performance.now())
