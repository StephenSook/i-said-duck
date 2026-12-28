import { useId, useMemo, type CSSProperties, type Ref } from 'react'
import { watchIdle } from '../ui/loops.ts'
import { box, own, type SceneName } from './scene.ts'

const files = import.meta.glob<string>(['./scenes/*.svg', '!./scenes/{empty-chairs,loose-plug,unplugged}.svg'], { query: '?raw', import: 'default', eager: true })

/**
 * One drawing, written into the page so its parts can move. `label` says what it shows. Without one it is decoration.
 * `data-live` is on only while it is on the screen, and the small moves in life.css need it.
 */
export function Scene({ name, label, className = '', ref }: { name: SceneName; label?: string; className?: string; ref?: Ref<HTMLDivElement> }) {
  const id = useId().replace(/\W/g, '')
  const file = files[`./scenes/${name}.svg`]!
  const inside = useMemo(() => ({ __html: own(file, id) }), [file, id])
  const [, , width, height] = box(file)
  return (
    <div ref={ref} className={`scene-art ${className}`} data-scene={name} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} style={{ aspectRatio: `${width} / ${height}`, '--ratio': width / height } as CSSProperties}>
      <span ref={watchIdle} dangerouslySetInnerHTML={inside} />
    </div>
  )
}
