/**
 * Giant capitals. The words stay real text in one heading, each in its own box so it can swing in.
 * `live` reads a change out loud, and the heading stays a heading. Long lines can wrap when text spacing grows. Lines sit beside each other when there is room, or `stack` keeps them under each other.
 */
export function Title({ as: Tag = 'h1', lines, size = 'lg', stack = false, className = '', live = false }: {
  as?: 'h1' | 'span'; lines: readonly string[]; size?: 'xl' | 'lg' | 'md'; stack?: boolean | 'narrow'; className?: string; live?: boolean
}) {
  return (
    <Tag className={`big-title big-title-${size} ${className}`} data-stack={stack || undefined} aria-live={live ? 'polite' : undefined} aria-atomic={live || undefined}>
      {lines.map((line) => (
        <span className="line" key={line}><span className="tall">{line.split(' ').map((word, i) => <span key={word + i}>{i > 0 && ' '}<span className="big-word">{word}</span></span>)}</span> </span>
      ))}
    </Tag>
  )
}
