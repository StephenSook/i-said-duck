// Six mistakes and four good lines. The rule must catch the six and leave the four, in WebStorm and in the plain check.
export const PLANTS = {
  'planted.ts': [
    ['bad', 'export const p1 = (c: Count) => `They did it ${c.hits} times.`'],
    ['bad', 'export const p2 = (c: Count) => `They do it ${Math.round(c.hits / c.rounds * 100)}% of the time.`'],
    ['good', 'export const p3 = (c: Count) => `They did it in ${c.hits} of ${c.rounds} rounds.`'],
  ],
  'planted.tsx': [
    ['bad', 'export const p4 = (c: Count) => `They did it ${c.hits} times.`'],
    ['bad', 'export const p5 = (c: Count) => `They do it ${Math.round(c.hits / c.rounds * 100)}% of the time.`'],
    ['bad', 'export const p6 = (c: Count) => <b>They did it {c.hits} times.</b>'],
    ['bad', 'export const p7 = (c: Count) => <p>They do it {Math.round(c.hits / c.rounds * 100)}% of the time.</p>'],
    ['good', 'export const p8 = (c: Count) => `They did it in ${Math.round(c.hits / c.rounds * 100)}% of rounds, ${c.hits} of ${c.rounds}.`'],
    ['good', 'export const p9 = (c: Count) => <b>They did it in {c.hits} of {c.rounds} rounds.</b>'],
    ['good', 'export const p10 = (c: Count) => <p>They did it in {Math.round(c.hits / c.rounds * 100)}% of rounds, {c.hits} of {c.rounds}.</p>'],
  ],
} as const
