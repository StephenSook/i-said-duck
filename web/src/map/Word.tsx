import { useLayoutEffect, useRef, useState, type SVGProps } from 'react'

/** A label is placed by an estimate of its width. A reader who asks for wider letters needs the true width: the pill grows, and the word stays on the map. */
export function Word({ x, room, pill, fontSize, children, ...text }: {
  x: number; room: number; pill?: { y: number; w: number; h: number; fill: string }; fontSize: number; children: string
} & Omit<SVGProps<SVGTextElement>, 'x' | 'ref' | 'fontSize' | 'children'>) {
  const own = useRef<SVGTextElement>(null)
  const [real, setReal] = useState(0)
  // Measured again for each new size or word, so a width from before the map had its own size never stays.
  useLayoutEffect(() => {
    const el = own.current!
    const measure = () => setReal(el.getBBox().width)
    measure()
    // The box of an SVG text is the box of its letters, so this also sees a change of spacing or font.
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [fontSize, children])
  const wide = Math.max(pill?.w ?? 0, real + (pill ? pill.h / 2 : 0))
  const at = Math.max(wide / 2 + 0.3, Math.min(room - wide / 2 - 0.3, x))
  return (
    <>
      {pill && <rect x={at - wide / 2} y={pill.y - pill.h / 2} width={wide} height={pill.h} rx={pill.h / 2} fill={pill.fill} />}
      <text ref={own} x={at} {...text} textAnchor="middle" fontSize={fontSize}>{children}</text>
    </>
  )
}
