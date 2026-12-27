import { useId, type ReactNode } from 'react'
import { C } from './kit.ts'
import type { Skin } from './Hands.tsx'

// One face for everyone. It is two flat tones, and the edge between them draws the nose.
// Anything drawn on the skin swaps tone where it crosses that edge.
// The face looks to the left. Mirror the head to look right. The middle of the face is (0, 0).
const JAW = {
  long: 'M-77 -58C-81 -100 -49 -114 -1 -114C51 -114 79 -90 77 -46L74 14C69 64 29 120 -11 120C-47 120 -71 62 -74 18Z',
  square: 'M-78 -58C-80 -102 -48 -114 0 -114C52 -114 80 -92 79 -46L78 34C76 70 50 116 10 118H-26C-56 114 -74 74 -76 30Z',
  round: 'M-82 -40C-86 -94 -50 -112 0 -112C54 -112 86 -86 84 -34L82 14C78 70 40 112 -6 112C-50 112 -78 66 -81 18Z',
  bald: 'M-78 -40C-86 -118 -48 -148 0 -148C54 -148 86 -112 80 -40L80 34C76 70 50 116 10 118H-26C-56 114 -74 74 -76 30Z',
  narrow: 'M-68 -64C-70 -104 -42 -118 0 -118C44 -118 70 -96 69 -50L67 26C63 76 30 134 -8 134C-42 134 -64 72 -66 22Z',
}
const NOSE = {
  straight: 'M-11 -160L-17 -38C-19 -12 -37 14 -49 30C-56 41 -47 48 -27 45C-23 53 -27 59 -20 66C-26 78 -23 96 -19 140',
  long: 'M-11 -160L-18 -44C-26 -20 -46 14 -58 34C-64 46 -52 53 -30 48C-25 55 -28 62 -21 69C-27 80 -23 98 -19 150',
  broad: 'M-9 -160L-14 -34C-16 -10 -34 10 -50 22C-62 34 -54 48 -28 46C-23 53 -27 60 -20 66C-26 78 -23 96 -19 140',
  small: 'M-11 -160L-15 -36C-16 -12 -28 6 -40 20C-47 30 -40 38 -23 37C-20 46 -25 54 -19 62C-25 74 -22 94 -19 140',
}
const MOUTH = {
  calm: 'M-49 72C-40 63 -31 66 -26 69C-19 65 2 66 14 71C0 87 -33 90 -49 72Z',
  smile: 'M-52 68C-40 66 -31 68 -26 70C-18 68 6 66 20 58C10 88 -34 96 -52 68Z',
  thin: 'M-46 74C-30 70 -8 72 12 68C14 72 12 76 8 77C-8 82 -32 82 -46 79C-49 78 -49 75 -46 74Z',
  crooked: 'M-46 76C-30 72 -10 72 14 60C18 60 19 65 16 68C-4 82 -30 84 -46 81C-49 80 -49 77 -46 76Z',
}
export type FaceProps = {
  skin: Skin; jaw?: keyof typeof JAW; nose?: keyof typeof NOSE; mouth?: keyof typeof MOUTH | 'talk' | 'oh'
  brow?: string; browLift?: number; browWide?: number; look?: readonly [number, number]; lid?: number; lash?: boolean; cheek?: boolean; ear?: boolean
  under?: ReactNode; over?: ReactNode
}

function Eye({ x, y, w, look, lid, lash, skin }: { x: number; y: number; w: number; look: readonly [number, number]; lid: number; lash: boolean; skin: string }) {
  const id = useId()
  const shape = `M${-w} 1C${-w * 0.5} -13 ${w * 0.5} -14 ${w} -1C${w * 0.5} 11 ${-w * 0.5} 12 ${-w} 1Z`
  return (
    <g transform={`translate(${x} ${y})`}><g data-part="eye">
      <clipPath id={id}><path d={shape} /></clipPath>
      <path d={shape} fill={C.white} />
      <g clipPath={`url(#${id})`}>
        <circle data-part="iris" cx={look[0]} cy={look[1]} r="9.500" fill={C.ink} />
        <rect x={-w - 2} y="-16" width={w * 2 + 4} height={6 + lid * 18} fill={skin} />
      </g>
      <path d={`M${-w - 1} 2C${-w * 0.5} -14 ${w * 0.5} -15 ${w + (lash ? 6 : 2)} ${lash ? -6 : -1}`} transform={`translate(0 ${lid * 10})`} fill="none" stroke={C.ink} strokeWidth={lash ? 6.5 : 5.5} strokeLinecap="round" />
    </g></g>
  )
}

export function Face({ skin, jaw = 'long', nose = 'straight', mouth = 'calm', brow = C.ink, browLift = 0, browWide = 9, look = [-3, 0], lid = 0.1, lash = false, cheek = true, ear = false, under, over }: FaceProps) {
  const id = useId()
  const shade = `${NOSE[nose]}L110 150V-160Z`
  const marks = (tone: string) => (
    <g fill={tone} stroke="none">
      {mouth === 'talk' ? <path d="M-50 66C-38 60 -30 63 -25 66C-14 61 4 62 16 67C12 88 -4 96 -18 96C-34 96 -46 84 -50 66Z" />
        : mouth === 'oh' ? <ellipse cx="-20" cy="78" rx="15" ry="17" />
          : <path d={MOUTH[mouth]} />}
      {cheek && <path d="M34 50C42 58 44 70 38 82" fill="none" stroke={tone} strokeWidth="4.500" strokeLinecap="round" />}
    </g>
  )
  return (
    <g data-part="face">
      {ear && <><path d="M66 -22C84 -44 104 -34 102 -8C100 18 84 34 68 26Z" fill={skin.dark} /><path d="M80 -12C88 -18 92 -10 88 2" fill="none" stroke={skin.light} strokeWidth="4.500" strokeLinecap="round" /></>}
      <clipPath id={`${id}j`}><path d={JAW[jaw]} /></clipPath>
      <clipPath id={`${id}s`}><path d={shade} /></clipPath>
      <g clipPath={`url(#${id}j)`}>
        <path d="M-120 -160H120V150H-120Z" fill={skin.light} />
        {marks(skin.dark)}
        <path d={shade} fill={skin.dark} />
        <g clipPath={`url(#${id}s)`}>{marks(skin.light)}</g>
        {mouth === 'talk' && <path d="M-42 69C-20 74 -4 74 9 70C8 76 4 79 0 80C-14 83 -30 81 -37 78C-40 75 -42 72 -42 69Z" fill={C.white} />}
        {under}
      </g>
      {/* Hides the hairline of light skin where the dark half meets a neck of the same colour. */}
      <path d={JAW[jaw]} fill="none" stroke={skin.dark} strokeWidth="1.500" clipPath={`url(#${id}s)`} />
      <Eye x={-49} y={-21} w={18} look={look} lid={lid} lash={lash} skin={skin.light} />
      <Eye x={24} y={-22} w={23} look={[look[0] * 1.1, look[1]]} lid={lid} lash={lash} skin={skin.dark} />
      <g data-part="brows" fill="none" stroke={brow} strokeWidth={browWide} strokeLinecap="round">
        <path d="M-66 -49C-58 -57 -44 -59 -33 -54" transform={`translate(0 ${-browLift * 0.3})`} />
        <path d="M-3 -56C12 -67 34 -67 52 -54" transform={`translate(0 ${-browLift})`} />
      </g>
      {over}
    </g>
  )
}
