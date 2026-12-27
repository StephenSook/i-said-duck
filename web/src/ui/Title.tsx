/**
 * Giant capitals. The words stay real text in one heading, each in its own box so it can swing in.
 * A line never breaks inside. Lines sit beside each other when there is room, or `stack` keeps them under each other.
 */
export function Title({ as: Tag = 'h1', lines, size = 'lg', stack = false, className = '', role }: {
  as?: 'h1' | 'span'; lines: readonly string[]; size?: 'xl' | 'lg' | 'md'; stack?: boolean | 'narrow'; className?: string; role?: string
}) {
  return (
    <Tag className={`big-title big-title-${size} ${className}`} data-stack={stack || undefined} role={role}>
      {lines.map((line) => (
        <span className="line" key={line}><span className="tall">{line.split(' ').map((word, i) => <span key={word + i}>{i > 0 && ' '}<span className="big-word">{word}</span></span>)}</span> </span>
      ))}
    </Tag>
  )
}
