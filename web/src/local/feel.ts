import type { Shown } from '@duck/contracts'

export function countFeel(answers: Shown['answers'], reasons: Shown['reasons'] = []) {
  let sure = 0, guessing = 0
  for (const { seat } of answers) {
    const feel = reasons.find(r => r.seat === seat)?.reason.feel
    if (feel === 'guessing') guessing++
    if (feel === 'sure') sure++
  }
  return { sure, guessing }
}

export function withoutFeel(reasons: Shown['reasons']) {
  return reasons.map(({ seat, reason: { word, basis } }) => ({ seat, reason: { word, basis } }))
}

// Old saves kept the choice with the word. Use the same boundary for a new reveal.
export function feelCounted(shown: Shown): Shown {
  if (!shown.reasons.some(r => 'feel' in r.reason)) return shown
  const feelCount = shown.feelCount ?? countFeel(shown.answers, shown.reasons)
  return { ...shown, reasons: withoutFeel(shown.reasons), ...(feelCount.sure || feelCount.guessing ? { feelCount } : {}) }
}
