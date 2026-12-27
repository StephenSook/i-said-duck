import { useLayoutEffect, useRef } from 'react'
import { gsap } from 'gsap'
// Hand plotted cutouts. The head pivots at the neck and sleeves at the shoulder.
// Each silhouette shares the same local coordinates, including the phone crop.
const ink = '#0a1a33',
  sun = '#ffc93c',
  coral = '#ff5a36',
  blue = '#0067b8',
  mint = '#2fc48d',
  sky = '#00aeef',
  pale = '#fff1bf'
const cast = [
  { coat: coral, skin: '#bd6045', hair: ink, width: 1 },
  { coat: sky, skin: '#ed9973', hair: ink, width: 1.1 },
  { coat: mint, skin: '#934630', hair: ink, width: 0.89 },
  { coat: sun, skin: '#ffc49c', hair: '#c2321a', width: 1 },
  { coat: coral, skin: '#844331', hair: '#e2e0fa', width: 1.15 },
  { coat: blue, skin: '#dd8056', hair: ink, width: 0.94 },
] as const
type Member = (typeof cast)[number]

function Hair({ id }: { id: number }) {
  switch (id) {
    case 0:
      return (
        <>
          <circle cx="300" cy="57" r="52" />
          <path fill={mint} d="M260 38q37 5 50 52l-28 7-37-50z" />
          <path d="M174 112Q161 36 254 49Q339 60 291 161L262 153L252 89Q220 118 174 112" />
        </>
      )
    case 1:
      return <path d="M174 110l-9-50 130 9-10 81-20-10-13-46z" />
    case 2:
      return (
        <>
          {Array.from({ length: 8 }, (_, i) => (
            <circle key={i} cx={231 + 61 * Math.cos(i * 0.47 + 3)} cy={124 + 49 * Math.sin(i * 0.47 + 3)} r="31" />
          ))}
        </>
      )
    case 3:
      return <path d="M155 195Q123 46 230 46Q328 46 308 207L271 196L251 94L212 124L220 98L177 127L181 195Z" />
    case 4:
      return <path d="M174 104Q171 62 207 72Q308 36 284 155L265 143L252 93Z" />
    default:
      return <path d="M178 116Q121 42 217 59Q318 16 287 148L263 140L247 96Z" />
  }
}

function Head({ id, member, pose }: { id: number; member: Member; pose: number }) {
  return (
    <g data-part="head" transform={`rotate(${[-5, 6, -10][pose]} 230 186)`}>
      <rect x="176" y="74" width={id === 4 ? 116 : 104} height="131" rx={id === 1 ? 30 : 50} fill={member.skin} />
      <g fill={member.hair} data-part="hair">
        <Hair id={id} />
      </g>
      <circle cx="277" cy="151" r="15" fill={member.skin} />
      {id === 0 && <circle cx="280" cy="167" r="8" fill={sun} />}
      {id === 1 && <path d="M177 165Q223 199 263 149L253 197Q202 235 177 194Z" />}
      <path d="M207 134l-15 24 18 2" fill="#c2321a" />
      <path d="M207 174q13 3 25-7-6 17-25 7" fill={id === 1 ? 'white' : ink} />
      <path d="M177 124q9-7 20-1l-1 4-19 1M218 121q14-10 26 0l-2 4-23-1" />
      <g data-eyes="">
        {[186, 228].map((x) => (
          <ellipse key={x} cx={x} cy="139" rx="4" ry="7" />
        ))}
      </g>
      {(id === 0 || id === 4) && (
        <path
          fill="none"
          stroke="white"
          strokeWidth="6"
          d="M165 131h36v5a18 18 0 0 1-36 0zM213 131h43v5a21.5 20 0 0 1-43 0zM201 135h12M256 133l23 7"
        />
      )}
    </g>
  )
}

function Wire() {
  return (
    <g data-part="wire" fill="none" stroke={ink} strokeWidth="6" strokeLinecap="round">
      <path d="M51 238C113 276 123 216 91 205Q44 193 83 154" />
      <g data-ends="">
        <path d="M83 154Q43 153 15 119M83 154C22 104 98 85 45 52M83 154Q119 94 95 20M83 154C103 121 151 147 142 74M83 154Q121 204 144 184" />
        {[
          [15, 119],
          [45, 52],
          [95, 20],
          [142, 74],
          [144, 184],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="9" fill={ink} stroke="none" />
        ))}
      </g>
    </g>
  )
}

function Duck() {
  return (
    <g data-part="duck" transform="translate(12 152)">
      <path fill={sun} d="M15 40a23 23 0 1 1 38-3q21 13 44-5-3 62-70 48Q-5 72 15 40" />
      <path fill={coral} d="M15 25L0 32Q1 44 21 38" />
      <circle cx="26" cy="24" r="4" />
      <path fill={pale} d="M39 57q12-11 38-2-30 28-38 2" />
    </g>
  )
}

function Arms({ member, id, pose }: { member: Member; id: number; pose: number }) {
  return (
    <>
      <g data-part="arm-right" transform={`rotate(${[0, -8, 5][pose]} 299 270)`}>
        <path fill={member.coat} d="M259 232Q322 202 346 271L398 396Q402 424 328 490L290 441L326 390Z" />
        <path d="M303 288L349 404L305 446Z" />
      </g>
      <g data-part="arm-left" transform={`rotate(${[0, -31, 10][pose]} 164 264)`}>
        <path fill={member.coat} d="M191 238Q146 204 120 268L95 323L72 266L15 286Q43 468 117 407L197 312Z" />
        <path
          fill={member.skin}
          d="M25 285L13 243Q10 226 24 230Q16 210 33 215Q36 201 49 211L65 236Q80 206 84 228L69 273Z"
        />
        <path d="M12 276l61-17 8 25-62 18z" />
        <path fill="white" d="M23 316l64-17 5 13-65 18z" />
        {id === 0 && <Wire />}
        {id === 3 && <Duck />}
      </g>
    </>
  )
}

export default function Person({
  id,
  pose = 0,
  animate = false,
  paused = false,
}: {
  id: number
  pose?: number
  animate?: boolean
  paused?: boolean
}) {
  const svg = useRef<SVGSVGElement>(null)
  const idle = useRef<gsap.core.Timeline | null>(null)
  useLayoutEffect(() => {
    if (!animate) return
    const node = svg.current!
    const ctx = gsap.context(() => {
      const pop =
        id === 0
          ? gsap.from(node, {
              duration: 0.8,
              scale: 0.88,
              yPercent: 8,
              transformOrigin: 'center bottom',
              ease: 'back.out(1.4)',
            })
          : null
      const loop = gsap.timeline({ repeat: -1, paused: true })
      idle.current = loop
      if (id === 0)
        loop.to(
          '[data-ends]',
          { rotation: -6, svgOrigin: '83 154', duration: 3, yoyo: true, repeat: 1, ease: 'sine.inOut' },
          0,
        )
      loop.to(
        '[data-eyes]',
        { scaleY: 0.06, transformOrigin: 'center center', duration: 0.09, yoyo: true, repeat: 1 },
        4 + id * 0.35,
      )
      const observer = new IntersectionObserver(([entry]) => {
        node.dataset.visible = String(entry?.isIntersecting)
        loop.paused(!entry?.isIntersecting || !!node.closest('.paused'))
      })
      observer.observe(node)
      const finish = () => {
        pop?.progress(1)
      }
      window.addEventListener('pointerdown', finish)
      window.addEventListener('keydown', finish)
      return () => {
        observer.disconnect()
        window.removeEventListener('pointerdown', finish)
        window.removeEventListener('keydown', finish)
        idle.current = null
      }
    }, node)
    return () => ctx.revert()
  }, [animate, id])
  useLayoutEffect(() => {
    idle.current?.paused(paused || svg.current?.dataset.visible !== 'true')
  }, [paused])

  const member = cast[id]!
  return (
    <svg
      ref={svg}
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      viewBox="0 0 400 500"
      fill={ink}
      className="person"
    >
      <Arms member={member} id={id} pose={pose} />
      <g data-part="clothes" transform={`translate(230 0) scale(${member.width} 1) translate(-230 0)`}>
        <path d="M135 500L155 412H303L338 500" />
        <path fill={member.coat} d="M126 449L139 260Q141 226 207 214H267Q306 216 307 275L321 443Q230 465 126 449" />
        <path fill={member.skin} d="M210 179H260V225L218 268L196 229Z" />
        <path d="M193 213L218 263L265 211L282 222L215 301L174 219Z" />
        {id % 2 === 0 ? (
          <path fill="white" d="M154 224l35-20 29 60-42-25-20 19zM218 264l48-60 36 22-21 32-16-19z" />
        ) : (
          <path fill="white" d="M147 316h161v23H144zM145 351h165v8H144z" />
        )}
        {id === 0 && (
          <>
            <path stroke={ink} strokeWidth="6" fill="none" d="M176 226l42 142 61-147" />
            <circle cx="218" cy="377" r="21" />
            <path d="M213 357h52v18h-52z" />
            <circle cx="218" cy="377" r="10" fill={sun} />
          </>
        )}
        {id === 5 && <path fill={sky} d="M141 256Q66 151 199 209L217 279L265 206Q363 174 309 266L278 246L219 291Z" />}
      </g>
      <Head id={id} member={member} pose={pose} />
    </svg>
  )
}
