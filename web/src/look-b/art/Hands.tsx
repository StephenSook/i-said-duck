import { sleeve } from './kit.ts'

// Each hand starts at the wrist (0, 0) and reaches up to about y = -100, so an arm can hold any of them at any turn.
export type Skin = { light: string; dark: string }
type HandProps = { skin: Skin }

/** Thumb and first finger hold something thin at (-8, -116), with light between them. The other three fingers fold in. */
export function Pinch({ skin }: HandProps) {
  return (
    <g>
      <path d="M-25 14L-26 -20C-30 -40 -24 -58 -8 -62L34 -70C46 -50 38 -20 27 -4L25 14Z" fill={skin.light} />
      <path d={sleeve([30, -66], 14, [20, -104], 12)} fill={skin.light} />
      <path d={sleeve([20, -104], 12, [-6, -117], 9)} fill={skin.light} />
      {[-52, -33, -15].map((y, i) => <path key={y} d={sleeve([6 + i, y], 9.5, [37 - i * 3, y - 3], 9.5)} fill={i % 2 ? skin.light : skin.dark} />)}
      <path d={sleeve([-10, -30], 16, [-25, -76], 12)} fill={skin.light} />
      <path d={sleeve([-25, -76], 12, [-14, -112], 8.5)} fill={skin.light} />
      <path d="M-9 -58C-6 -46 0 -38 8 -34" stroke={skin.dark} strokeWidth={4.5} strokeLinecap="round" fill="none" />
    </g>
  )
}

/** Four fingers folded over the front of an edge. The edge runs up and down through x = 0 and the fingers point left. */
export function Grip({ skin }: HandProps) {
  return (
    <g>
      <path d="M-4 -42H20V42H-4Z" fill={skin.dark} />
      {[-33, -11, 11, 32].map((y, i) => (
        <g key={y}>
          <path d={sleeve([16, y + 3], 10, [-30 + Math.abs(i - 1) * 5, y + 5], 9.5)} fill={skin.dark} />
          <path d={sleeve([16, y], 9.5, [-30 + Math.abs(i - 1) * 5, y + 1], 9)} fill={skin.light} />
        </g>
      ))}
    </g>
  )
}

/** A closed hand, knuckles up, good for resting a chin on. */
export function Fist({ skin }: HandProps) {
  return (
    <g>
      <path d="M-24 14L-32 -26C-36 -54 -24 -64 -2 -64C24 -64 36 -54 32 -28L24 14Z" fill={skin.light} />
      <path d="M-15 -62V-42M1 -62V-42M17 -61V-42" stroke={skin.dark} strokeWidth={4.5} strokeLinecap="round" />
      <path d={sleeve([-24, -18], 11, [12, -24], 9.5)} fill={skin.dark} />
    </g>
  )
}

/** A flat hand, palm to us, fingers a little apart. */
export function Open({ skin }: HandProps) {
  return (
    <g>
      <path d="M-22 14L-26 -28C-28 -50 -20 -58 0 -58C20 -58 30 -50 28 -28L22 14Z" fill={skin.light} />
      {([[-19, -50, -30, -92], [-6, -54, -9, -104], [8, -54, 12, -102], [20, -48, 32, -88]] as const).map(([a, b, c, d]) => <path key={a} d={sleeve([a, b], 9.5, [c, d], 8.5)} fill={skin.light} />)}
      <path d={sleeve([-14, -16], 13, [-50, -44], 9)} fill={skin.light} />
      <path d="M-14 -4C2 -8 12 -22 12 -40" stroke={skin.dark} strokeWidth={4.5} strokeLinecap="round" fill="none" />
    </g>
  )
}

/** A flat hand seen from the side, palm up, ready to carry something. Turn it so the fingers point across the page. */
export function Tray({ skin }: HandProps) {
  return (
    <g>
      <path d="M-22 14L-20 -26C-16 -44 -4 -50 8 -50L22 -20L24 14Z" fill={skin.light} />
      <path d={sleeve([12, -30], 11, [14, -92], 8)} fill={skin.dark} />
      <path d={sleeve([-4, -30], 13, [0, -104], 8.5)} fill={skin.light} />
      <path d={sleeve([-10, -20], 12, [-38, -46], 8.5)} fill={skin.light} />
    </g>
  )
}
