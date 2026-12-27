import type { CSSProperties } from 'react'
import { C, sleeve, turnOf, type P } from './kit.ts'
import { Face, type FaceProps } from './Face.tsx'
import { Grip, Open, Pinch } from './Hands.tsx'

const skin = { light: C.coral, dark: C.deepCoral }
const RIB = C.sky // collar, cuffs, hem and stripes. Never a skin colour, so hands and face stay clear of the jacket.

export function CoachHead({ tilt = -4, ...face }: { tilt?: number } & Partial<FaceProps>) {
  return (
    <g data-part="head" transform={`translate(0 16) rotate(${tilt} 345 270)`}>
      <path d="M352 2C250 0 222 80 234 154C238 188 234 206 216 230C256 248 292 234 304 208L406 212C410 250 440 268 490 244C460 214 466 180 464 140C462 56 426 6 352 2Z" fill={C.ink} />
      <path d="M304 200H396V330H304Z" fill={skin.dark} />
      <g transform="translate(345 150)"><Face skin={skin} lash browLift={6} {...face} /></g>
      <path data-part="fringe" d="M296 34C262 48 252 84 260 128C266 104 280 70 298 48C330 70 402 58 428 96L432 172C454 120 442 28 352 12C328 10 308 20 296 34Z" fill={C.ink} />
      <g data-part="headset">
        <path d="M256 74C262 -30 442 -34 446 96" fill="none" stroke={C.white} strokeWidth="15" strokeLinecap="round" />
        <rect x="416" y="88" width="50" height="92" rx="24" fill={C.white} /><rect x="431" y="106" width="21" height="56" rx="10.500" fill={C.ink} />
        <path d="M440 174C436 236 398 272 338 268" fill="none" stroke={C.white} strokeWidth="8" strokeLinecap="round" />
        <rect x="300" y="256" width="42" height="22" rx="11" fill={C.ink} transform="rotate(4 320 267)" />
      </g>
    </g>
  )
}

/** One cable, a splitter, five loose plugs. `shut` is the turn that folds a strand back into one line, for the opening. Every strand leaves the splitter the same way and then goes its own way. */
export const NODE: P = [-34, 152]
const STRANDS = [
  { d: 'M0 0C-46 -38 -30 -92 22 -84C52 -79 62 -104 62 -124', end: [62, -124], turn: -88, shut: -62 },
  { d: 'M0 0C-40 -30 -64 -60 -52 -118', end: [-52, -118], turn: -76, shut: -22 },
  { d: 'M0 0C-50 -34 -84 -72 -134 -70', end: [-134, -70], turn: 176, shut: 24 },
  { d: 'M0 0C-56 -34 -98 20 -152 3', end: [-152, 3], turn: 196, shut: 48 },
  { d: 'M0 0C-40 -22 -86 -6 -78 32', end: [-78, 32], turn: 92, shut: 92 },
] as const
export function Wire({ from }: { from: P }) {
  return (
    <g data-part="wire" fill="none" stroke={C.ink} strokeWidth="12" strokeLinecap="round">
      <path data-part="trunk" d={`M${from[0] + 30} ${from[1] + 58}L${from[0]} ${from[1]}C${from[0] - 22} ${from[1] - 32} 0 178 ${NODE[0] + 14} ${NODE[1] + 12}`} />
      {STRANDS.map((s) => (
        <g key={s.d} transform={`translate(${NODE[0]} ${NODE[1]})`}>
          <g data-part="strand" style={{ '--shut': `${s.shut}deg` } as CSSProperties}><g className="sway">
            <path d={s.d} />
            <g transform={`translate(${s.end[0]} ${s.end[1]}) rotate(${s.turn})`} stroke="none">
              <path d="M18 -4.500H52C58 -4.500 60 -2 60 0C60 2 58 4.500 52 4.500H18Z" fill={C.ink} />
              <rect x="-8" y="-11" width="34" height="22" rx="8" fill={C.coral} /><rect x="38" y="-5" width="4" height="10" fill={C.white} />
            </g>
          </g></g>
        </g>
      ))}
      <path d={sleeve([NODE[0] + 16, NODE[1] + 14], 10, [NODE[0] - 12, NODE[1] - 10], 15)} fill={C.coral} stroke="none" />
    </g>
  )
}

const stripe = { fill: 'none', stroke: RIB, strokeWidth: 10, strokeLinecap: 'round' } as const

function Board() {
  return (
    <g data-part="clipboard">
      <rect x="-78" y="-104" width="156" height="206" rx="12" fill={C.white} />
      <rect x="-32" y="-116" width="64" height="26" rx="8" fill={C.ink} />
      <path d="M-56 -64H-4M-56 -44H-24" stroke={C.ink} strokeWidth="8" strokeLinecap="round" />
      <circle cx="34" cy="-26" r="18" fill="none" stroke={C.ink} strokeWidth="7" />
      <path d="M-50 60V18H8" fill="none" stroke={C.deepSky} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" /><path d="M4 2L26 18L4 34Z" fill={C.deepSky} />
    </g>
  )
}

/** The arm from the shoulder to the elbow, and from the elbow to a point that hides under the cuff. */
const Upper = ({ at: [a, b], line }: { at: readonly [P, P]; line?: string }) => <><path d={sleeve(a, 52, b, 46)} fill={C.night} />{line && <path d={line} {...stripe} />}</>
function Fore({ at: [b, c], line }: { at: readonly [P, P]; line?: string }) {
  const turn = Math.atan2(c[1] - b[1], c[0] - b[0])
  return <><path d={sleeve(b, 46, [c[0] - Math.cos(turn) * 22, c[1] - Math.sin(turn) * 22], 34)} fill={C.night} />{line && <path d={line} {...stripe} />}</>
}
function Cuff({ from, to }: { from: P; to: P }) {
  return <g transform={`translate(${to[0]} ${to[1]}) rotate(${turnOf(from, to) + 90})`}><rect x="-37" y="-20" width="74" height="30" rx="8" fill={RIB} /></g>
}

const L: P = [212, 366], R: P = [502, 384]

/** Says it: one hand holds out the wire. Listens: a hand on the headset. Changes the words: pen on the board. */
export type CoachPose = 'says' | 'listens' | 'rewrites'
export function CoachFigure({ pose = 'says' }: { pose?: CoachPose }) {
  return (
    <g data-part="coach">
      <g data-part="body">
        <path d="M206 690H520L560 1500H400L366 778L336 1500H166Z" fill={C.ink} />
        <path d="M300 290C246 300 186 314 170 352C176 440 212 560 206 704H528C520 600 540 480 552 380C540 334 470 306 414 290Z" fill={C.night} />
        <path d="M204 694H528L534 726C534 734 528 738 520 738H210C202 738 196 734 196 726Z" fill={RIB} />
        <path d={sleeve([292, 322], 32, L, 52)} fill={C.night} /><path d={sleeve([424, 322], 32, R, 52)} fill={C.night} />
      </g>
      {pose === 'says' && <CoachHead browLift={2} mouth="smile" />}
      {pose === 'listens' && <CoachHead tilt={7} look={[-8, 2]} lid={0.3} browLift={0} mouth="thin" />}
      {pose === 'rewrites' && <CoachHead tilt={-2} look={[-3, 7]} lid={0.42} browLift={0} mouth="thin" />}
      <path d="M300 286C314 330 336 330 352 330C370 330 390 330 404 286L420 300C410 344 380 376 352 376C324 376 296 344 288 300Z" fill={C.white} />
      <path d="M298 256C270 266 256 288 260 316C278 358 316 388 348 394V370C324 354 304 316 298 256Z" fill={RIB} />
      <path d="M404 256C432 266 450 288 446 316C428 358 388 388 357 394V370C380 354 400 316 404 256Z" fill={RIB} /><path d="M348 376H357V694H348Z" fill={RIB} />

      {pose === 'says' && (
        <>
          <g data-part="arm-right">
            <Upper at={[R, [578, 548]]} line="M534 376L579 488" />
            <g transform="rotate(-13 430 580) translate(414 566)"><Board /></g>
            <Fore at={[[578, 548], [500, 636]]} />
            <Cuff from={[578, 548]} to={[512, 626]} /><g transform="translate(478 654) rotate(30) scale(1.05)"><Grip skin={skin} /></g>
          </g>
          <Wire from={[36, 206]} />
          <g data-part="arm-left">
            <Upper at={[L, [130, 506]]} /><Fore at={[[130, 506], [88, 306]]} line="M74 330L104 500" />
            <g data-part="hand" transform="translate(88 306) rotate(-27) translate(0 -14)"><Pinch skin={skin} /></g>
            <Cuff from={[130, 506]} to={[88, 306]} />
          </g>
        </>
      )}
      {pose === 'listens' && (
        <>
          <g data-part="arm-left">
            <Upper at={[L, [148, 550]]} line="M178 378L138 496" />
            <g transform="translate(294 570) rotate(8)"><Board /></g>
            <Fore at={[[148, 550], [216, 620]]} />
            <Cuff from={[148, 550]} to={[200, 610]} /><g transform="translate(226 640) rotate(196)"><Grip skin={skin} /></g>
          </g>
          <g data-part="arm-right">
            <Upper at={[R, [606, 500]]} /><Fore at={[[606, 500], [530, 268]]} line="M604 486L540 292" />
            <g data-part="hand" transform="translate(530 268) rotate(-34) translate(0 -14)"><Open skin={skin} /></g>
            <Cuff from={[606, 500]} to={[530, 268]} />
          </g>
        </>
      )}
      {pose === 'rewrites' && (
        <>
          <g data-part="arm-left">
            <Upper at={[L, [150, 554]]} line="M178 378L140 498" />
            <g transform="translate(300 546) rotate(-8)"><Board /></g>
            <Fore at={[[150, 554], [208, 616]]} />
            <Cuff from={[150, 554]} to={[196, 606]} /><g transform="translate(224 626) rotate(188)"><Grip skin={skin} /></g>
          </g>
          <g data-part="arm-right">
            <Upper at={[R, [592, 556]]} line="M534 376L587 494" /><Fore at={[[592, 556], [470, 560]]} />
            <g data-part="hand" transform="translate(462 562) rotate(-84) translate(0 -14)"><path d={sleeve([-65, -140], 4, [78, -74], 9)} fill={C.sun} /><path d={sleeve([-65, -140], 4, [-49, -132], 5)} fill={C.ink} /><Pinch skin={skin} /></g>
            <Cuff from={[592, 556]} to={[474, 560]} />
          </g>
        </>
      )}
    </g>
  )
}
/** On a laptop: the whole coach. (100, 261) in this drawing is the top right corner of the card. */
export const Coach = ({ pose }: { pose?: CoachPose }) => <svg viewBox="0 0 620 1500" aria-hidden="true"><CoachFigure pose={pose} /></svg>

/** On a phone: her head to the nose, over the top edge of the card. The edge is y = 214. */
export function CoachPeek({ wire = true }: { wire?: boolean }) {
  return (
    <>
      <svg className="edge-body" viewBox="-130 -36 650 250" aria-hidden="true">
        <CoachHead tilt={-2} look={[-6, 5]} lid={0.18} />
        {wire && <g transform="translate(84 12) scale(0.58)"><Wire from={[36, 206]} /><path d={sleeve([88, 306], 34, [110, 420], 38)} fill={C.night} /><g data-part="hand" transform="translate(88 306) rotate(-27) translate(0 -14)"><Pinch skin={skin} /></g><Cuff from={[130, 506]} to={[88, 306]} /></g>}
      </svg>
      <svg className="edge-hands" viewBox="-130 -36 650 250" aria-hidden="true"><g transform="translate(452 214) rotate(-90)"><Grip skin={skin} /></g></svg>
    </>
  )
}
