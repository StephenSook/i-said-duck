import { C, sleeve } from './kit.ts'
import { Duck } from './Duck.tsx'
import type { Arm, Pose, Who } from './Players.tsx'

// Three poses for each player. Only the contact sheet uses them, so they load with it and never with the first screen.
const LooseEnd = () => (
  <g data-part="wire" transform="translate(-8 -110)">
    <path d="M0 -20C4 -80 -60 -110 -40 -180C-20 -240 -90 -290 -80 -460" fill="none" stroke={C.ink} strokeWidth="12" strokeLinecap="round" />
    <g transform="rotate(90)"><path d="M16 -4.500H52C60 -4.500 60 4.500 52 4.500H16Z" fill={C.ink} /><rect x="-18" y="-12" width="38" height="24" rx="8" fill={C.white} /><rect x="38" y="-5" width="4" height="10" fill={C.white} /></g>
  </g>
)
const Pen = () => <path d={sleeve([15, -124], 3.5, [-88, -90], 9)} fill={C.ink} />
const Phone = () => (
  <g data-part="phone">
    <rect x="-66" y="-112" width="132" height="224" rx="22" fill={C.ink} /><rect x="-54" y="-98" width="108" height="196" rx="12" fill={C.white} />
    <circle cx="-8" cy="56" r="17" fill="none" stroke={C.ink} strokeWidth="7" />
    <path d="M-30 -74H24V-8H-12" fill="none" stroke={C.deepSky} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
  </g>
)
const hang = (x: number, y = 392, out = 20): Arm => {
  const o = x < 230 ? -out : out
  return { at: [[x + o, y + 160], [x + o * 0.4, y + 340]], hand: 'grip', behind: true }
}
/** Phone in one hand, pen in the other. The line on the phone ends at the tip of the pen. */
const draws = (l: number, r: number, y = 392): Pick<Pose, 'left' | 'right'> => ({
  right: { at: [[r + 30, y + 178], [r - 36, y + 128]], hand: 'grip', turn: 6, tucked: true, holds: <g transform="translate(-56 -26)"><Phone /></g> },
  left: { at: [[l - 44, y + 168], [r - 250, y + 104]], hand: 'pinch', turn: 72, holds: <Pen /> },
})

/** Listens, draws, sees. */
export const POSES: Record<Who, readonly [Pose, Pose, Pose]> = {
  scarf: [
    { tilt: -5, left: { at: [[76, 548], [84, 424]], hand: 'pinch', holds: <LooseEnd /> }, right: hang(354) },
    { tilt: -4, face: { look: [-3, 6], lid: 0.42, mouth: 'calm' }, ...draws(106, 354) },
    { tilt: 6, face: { look: [-9, 1], browLift: 8 }, right: hang(354), left: { at: [[84, 566], [196, 404]], hand: 'pinch', turn: -6 } },
  ],
  beard: [
    { flip: true, tilt: 3, left: { at: [[56, 580], [66, 446]], hand: 'pinch', holds: <LooseEnd /> }, right: hang(362, 412, 24) },
    { face: { look: [-2, 6], lid: 0.45 }, ...draws(98, 362, 412) },
    { face: { look: [0, 0], lid: 0.3 }, left: { at: [[56, 590], [150, 588]], hand: 'tray', turn: 84 }, right: hang(362, 412, 24), front: <g transform="translate(232 574) scale(1.25)"><Duck /></g> },
  ],
  tall: [
    { tilt: -3, left: { at: [[112, 530], [100, 396]], hand: 'pinch', holds: <LooseEnd /> }, right: hang(324, 366, 16) },
    { tilt: 4, face: { look: [-2, 6], lid: 0.4 }, ...draws(120, 342, 384) },
    { face: { look: [8, 0], browLift: 12 }, left: { at: [[66, 470], [118, 236]], hand: 'pinch', turn: 18 }, right: hang(324, 366, 16) },
  ],
  curls: [
    { flip: true, tilt: 4, left: { at: [[84, 548], [84, 426]], hand: 'pinch', holds: <LooseEnd /> }, right: hang(346) },
    { tilt: -4, face: { look: [-2, 6], lid: 0.42 }, ...draws(114, 346) },
    { flip: true, tilt: -6, face: { look: [-8, 0], browLift: 2 }, left: { at: [[92, 566], [82, 462]], hand: 'open', turn: -22 }, right: { at: [[368, 566], [378, 462]], hand: 'open', turn: 22, mirror: true } },
  ],
  grey: [
    { tilt: -3, left: { at: [[70, 552], [76, 428]], hand: 'pinch', holds: <LooseEnd /> }, right: hang(358) },
    { tilt: 2, face: { look: [-2, 6], lid: 0.5 }, ...draws(102, 358) },
    { flip: true, tilt: 2, face: { look: [-9, 0], browLift: 9, lid: 0.35 }, left: hang(102, 396), right: { at: [[404, 560], [366, 372]], hand: 'pinch', turn: -22, mirror: true } },
  ],
}
