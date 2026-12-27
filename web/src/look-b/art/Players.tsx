import type { ReactNode } from 'react'
import { C, sleeve, turnOf, type P } from './kit.ts'
import { Face, type FaceProps } from './Face.tsx'
import { Fist, Grip, Open, Pinch, Tray, type Skin } from './Hands.tsx'
import { Duck } from './Duck.tsx'

// Five adults from one set of parts. Each has their own hair, shape, skin and clothes, so nobody needs a colour code.
// The middle of a figure is x = 230. Shoulders sit near y = 390.
export type Who = 'scarf' | 'beard' | 'tall' | 'curls' | 'grey'
export const PLAYERS: readonly Who[] = ['scarf', 'beard', 'tall', 'curls', 'grey']

const HANDS = { fist: Fist, pinch: Pinch, grip: Grip, open: Open, tray: Tray }
/** Elbow, wrist. `turn` sets the hand on the page. Without it the hand follows the arm. */
type Arm = { at: readonly [P, P]; hand?: keyof typeof HANDS; turn?: number; holds?: ReactNode; behind?: boolean; bareWrist?: boolean; tucked?: boolean; mirror?: boolean }
export type Pose = { tilt?: number; flip?: boolean; face?: Partial<FaceProps>; left?: Arm; right?: Arm; front?: ReactNode; shift?: P }

type Person = {
  skin: Skin; face: Partial<FaceProps>; head: P; shoulders: readonly [P, P]; wide: readonly [number, number, number]; sleeve: string; cuff: string
  neck: readonly [number, number]; behind?: ReactNode; body: ReactNode; collar?: ReactNode; hairBack?: ReactNode; hairFront?: ReactNode
}

const PEOPLE: Record<Who, Person> = {
  scarf: {
    skin: { light: C.coral, dark: C.deepCoral }, head: [230, 160], shoulders: [[106, 376], [354, 376]], wide: [48, 44, 33], sleeve: C.paleSun, cuff: C.ink, neck: [0, 0],
    face: { jaw: 'round', nose: 'small', lash: true, mouth: 'smile', cheek: false },
    hairBack: <path d="M2 -152C-90 -152 -112 -80 -104 0C-98 60 -100 110 -128 150C-60 190 60 190 124 150C100 110 106 60 106 -6C108 -90 80 -152 2 -152Z" fill={C.white} />,
    hairFront: <path d="M-3 -156C-92 -156 -112 -84 -102 0C-94 70 -66 130 -10 146C-52 116 -76 60 -78 8C-82 -52 -56 -86 0 -88C52 -88 80 -58 78 -4C76 56 46 116 -10 146C64 140 100 76 106 0C112 -92 80 -156 -3 -156Z" fill={C.white} />,
    body: <path d="M160 300C130 310 110 320 96 330L84 700H376L364 330C350 320 330 310 300 300Z" fill={C.sun} />,
    collar: <><path d="M108 300C140 262 200 274 226 276C262 274 316 262 350 294C356 340 302 392 236 396C170 392 112 346 108 300Z" fill={C.white} /><path d="M126 320C190 352 282 340 334 296" fill="none" stroke={C.paleNight} strokeWidth="8" strokeLinecap="round" /></>,
  },
  beard: {
    skin: { light: C.paleSun, dark: C.coral }, head: [230, 176], shoulders: [[100, 394], [360, 394]], wide: [64, 56, 42], sleeve: C.deepMint, cuff: C.mint, neck: [110, 20],
    face: {
      jaw: 'bald', nose: 'broad', browWide: 12, ear: true, cheek: false, lid: 0.22, mouth: 'thin',
      over: <path d="M-80 0C-92 70 -78 150 -8 160C60 160 96 90 86 -10C82 22 66 40 44 44C26 38 8 42 -12 50C-34 42 -52 46 -62 40C-72 32 -78 18 -80 0ZM-34 74C-18 70 0 72 14 76C6 86 -24 88 -34 74Z" fill={C.ink} fillRule="evenodd" />,
    },
    behind: <path d="M104 316C96 246 364 246 356 316L346 380H114Z" fill={C.deepMint} />,
    body: <path d="M150 304C124 312 106 322 92 332L76 700H384L368 332C354 322 336 312 310 304C290 340 170 340 150 304Z" fill={C.mint} />,
    collar: <><path d="M138 302C150 290 160 292 166 300C186 346 274 346 294 300C300 292 312 290 322 302C324 376 136 376 138 302Z" fill={C.deepMint} /><path d="M200 356V436M260 356V418" stroke={C.white} strokeWidth="9" strokeLinecap="round" /></>,
  },
  tall: {
    skin: { light: C.coral, dark: C.deepCoral }, head: [230, 112], shoulders: [[138, 354], [322, 354]], wide: [42, 37, 29], sleeve: C.white, cuff: C.paleNight, neck: [62, 60],
    face: {
      jaw: 'narrow', nose: 'long', brow: C.sky, ear: true, lid: 0.12,
      over: <g data-part="glasses" fill="none" stroke={C.white} strokeWidth="8"><circle cx="-47" cy="-18" r="30" /><circle cx="26" cy="-19" r="34" /><path d="M-18 -22C-14 -27 -11 -27 -8 -23M60 -24L84 -30" strokeLinecap="round" /></g>,
    },
    hairFront: <path d="M-72 -46C-92 -100 -104 -150 -92 -186C-78 -176 -70 -178 -62 -192C-46 -180 -34 -184 -22 -204C-6 -190 12 -194 28 -210C44 -194 64 -188 86 -188C98 -150 90 -90 73 -26C66 -56 62 -78 50 -94C10 -84 -40 -84 -62 -92C-68 -78 -70 -66 -72 -46Z" fill={C.sky} />,
    body: <path d="M190 290C164 298 146 306 132 314L120 700H340L328 314C314 306 296 298 270 290Z" fill={C.paleNight} />,
    collar: <path d="M190 244C202 256 262 256 274 244L284 306C262 326 196 326 176 306Z" fill={C.white} />,
  },
  curls: {
    skin: { light: C.deepCoral, dark: C.brick }, head: [230, 190], shoulders: [[114, 376], [346, 376]], wide: [46, 41, 32], sleeve: C.deepSky, cuff: C.coral, neck: [76, 34],
    face: { jaw: 'long', nose: 'broad', lash: true, mouth: 'crooked', cheek: false },
    hairBack: <path d="M-20 -188C-58 -204 -96 -178 -98 -146C-136 -140 -150 -98 -130 -70C-160 -46 -156 0 -126 14C-138 48 -110 82 -76 76C-40 104 60 104 86 76C120 80 146 46 132 14C162 -4 164 -50 136 -72C152 -106 130 -144 96 -146C88 -184 40 -204 8 -184C0 -190 -10 -192 -20 -188Z" fill={C.coral} />,
    hairFront: <path d="M-84 -40C-104 -66 -92 -116 -58 -122C-44 -146 -2 -150 10 -130C32 -148 74 -132 76 -104C100 -92 98 -58 82 -40C76 -56 70 -72 56 -78C40 -68 24 -72 16 -84C2 -72 -18 -74 -26 -86C-40 -72 -56 -74 -62 -78C-74 -68 -80 -56 -84 -40Z" fill={C.coral} />,
    body: <><path d="M166 298C138 306 120 318 106 330L92 700H368L354 330C340 318 322 306 294 298C284 346 176 346 166 298Z" fill={C.white} /><path d="M104 398H356M102 458H358M100 518H360M98 578H362M96 638H364" stroke={C.deepSky} strokeWidth="24" /></>,
  },
  grey: {
    skin: { light: C.paleSun, dark: C.coral }, head: [230, 186], shoulders: [[104, 380], [356, 380]], wide: [52, 45, 34], sleeve: C.white, cuff: C.white, neck: [92, 40],
    face: {
      jaw: 'square', nose: 'long', brow: C.white, browWide: 11, ear: true, mouth: 'thin', lid: 0.3,
      over: <path d="M-34 46C-52 44 -72 56 -78 76C-58 82 -38 76 -26 66C-10 80 20 82 38 72C32 54 8 42 -14 48C-22 44 -28 44 -34 46Z" fill={C.white} />,
    },
    hairFront: <path d="M-74 -44C-96 -84 -80 -128 -36 -134C10 -168 88 -140 92 -80C94 -54 86 -40 80 -26C74 -48 72 -60 60 -78C20 -74 -8 -84 -20 -100C-36 -88 -62 -80 -74 -44Z" fill={C.white} />,
    body: <><path d="M160 302C130 312 110 322 96 334L84 700H376L364 334C350 322 330 312 300 302L230 380Z" fill={C.white} /><path d="M132 312C122 380 118 420 112 700H348C342 420 338 380 328 312L230 440Z" fill={C.sky} /></>,
    collar: <path d="M168 290L230 384L292 290L322 316L262 414L230 388L198 414L138 316Z" fill={C.paleNight} />,
  },
}

function Limb({ arm, person, name }: { arm: Arm; person: Person; name: 'arm-left' | 'arm-right' }) {
  const a = person.shoulders[name === 'arm-left' ? 0 : 1]
  const [b, c] = arm.at
  const [ra, rb, rc] = person.wide
  const along = turnOf(b, c) + 90
  const Hand = arm.hand && HANDS[arm.hand]
  return (
    <g data-part={name}>
      <path d={sleeve(a, ra, b, rb)} fill={person.sleeve} />
      <path d={sleeve(b, rb, c, rc)} fill={person.sleeve} />
      <g transform={`translate(${c[0]} ${c[1]}) rotate(${along})`}>
        {arm.tucked && <rect x={-rc - 3} y={-14} width={rc * 2 + 6} height={30} rx={8} fill={person.cuff} />}
        {Hand && <g data-part="hand" transform={`translate(0 -14) rotate(${(arm.turn ?? along) - along}) scale(${arm.mirror ? -1 : 1} 1)`}>{arm.holds}<Hand skin={person.skin} /></g>}
        {!arm.bareWrist && !arm.tucked && <rect x={-rc - 3} y={-18} width={rc * 2 + 6} height={28} rx={8} fill={person.cuff} />}
      </g>
    </g>
  )
}

export function Player({ who, pose = {} }: { who: Who; pose?: Pose }) {
  const p = PEOPLE[who]
  const [x, y] = p.head
  const [dx, dy] = pose.shift ?? [0, 0]
  const half = p.neck[0] / 2
  return (
    <g data-part={who}>
      {p.behind}
      {pose.right?.behind && <Limb arm={pose.right} person={p} name="arm-right" />}
      <g data-part="body">{p.body}</g>
      <g data-part="head" transform={`translate(${x + dx} ${y + dy}) rotate(${pose.tilt ?? 0} 0 120) scale(${pose.flip ? -1 : 1} 1)`}>
        {p.hairBack}
        <path d={`M${6 - half} 60H${6 + half}V${100 + p.neck[1]}C${6 + half} ${128 + p.neck[1]} ${6 - half} ${128 + p.neck[1]} ${6 - half} ${100 + p.neck[1]}Z`} fill={p.skin.dark} />
        <Face skin={p.skin} {...p.face} {...pose.face} />
        {p.hairFront}
      </g>
      {p.collar}
      {pose.right && !pose.right.behind && <Limb arm={pose.right} person={p} name="arm-right" />}
      {pose.left && <Limb arm={pose.left} person={p} name="arm-left" />}
      {pose.front}
    </g>
  )
}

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

/** How each one leans on the top edge of the answer card. The edge is at y = 430. `over` hangs in front of the card. */
const LEDGE = 430
const down = (x: number, out: number): Arm => ({ at: [[x + out, 520], [x + out, 600]], bareWrist: true })
const LEANS: Record<Who, { pose: Pose; sink: number; over: ReactNode }> = {
  scarf: {
    sink: 16, over: <><Hook who="scarf" x={106} /><Hook who="scarf" x={344} /></>,
    pose: { flip: true, tilt: 5, face: { look: [-5, 6], lid: 0.32, mouth: 'smile' }, left: down(106, -20), right: down(354, 20) },
  },
  beard: {
    sink: 10, over: <><Hook who="beard" x={100} /><g transform="translate(322 432) scale(1.2)"><Duck /></g></>,
    pose: { face: { look: [0, 1], lid: 0.32, browLift: 3 }, left: down(100, -30), right: down(360, 30) },
  },
  tall: {
    sink: 84, over: <Hook who="tall" x={336} />,
    pose: { tilt: -4, face: { look: [-5, 6], lid: 0.3, browLift: 8 }, right: down(322, 16), left: { at: [[58, 452], [104, 232]], hand: 'pinch', turn: 16 } },
  },
  curls: {
    sink: 6, over: <Hook who="curls" x={350} />,
    pose: { flip: true, tilt: 9, shift: [6, 2], face: { look: [-9, 1], browLift: 1 }, right: down(346, 16), left: { at: [[92, 452], [206, 384]], hand: 'fist', turn: 8 } },
  },
  grey: {
    sink: 118, over: <><Hook who="grey" x={104} /><Hook who="grey" x={366} /></>,
    pose: { tilt: -3, face: { look: [-9, 0], lid: 0.32, browLift: 9 }, left: down(104, -10), right: down(356, 10) },
  },
}
function Hook({ who, x }: { who: Who; x: number }) {
  return <g data-part="hand" transform={`translate(${x} ${LEDGE}) rotate(-90)`}><Grip skin={PEOPLE[who].skin} /></g>
}

export function Leaning({ who }: { who: Who }) {
  const { pose, sink, over } = LEANS[who]
  return (
    <>
      <svg className="lean" viewBox={`0 0 460 ${LEDGE}`} aria-hidden="true">
        <g data-part="rise"><g transform={`translate(0 ${sink})`}><Player who={who} pose={pose} /></g></g>
      </svg>
      <svg className="lean-hands" viewBox={`0 0 460 ${LEDGE}`} aria-hidden="true">{over}</svg>
    </>
  )
}
