import type { CSSProperties } from 'react'

/** Giant capitals. The words stay real text in one heading, each in its own box so it can swing in. */
export function Title({ as: Tag = 'h1', lines, cap, className = '' }: { as?: 'h1' | 'span'; lines: readonly string[]; cap?: string; className?: string }) {
  return (
    <Tag className={`lb-title ${className}`} style={cap ? ({ '--cap': cap } as CSSProperties) : undefined}>
      {lines.map((line) => (
        <span className="line" key={line}><span className="tall">{line.split(' ').map((word, i) => <span key={word + i}>{i > 0 && ' '}<span className="lb-word">{word}</span></span>)}</span> </span>
      ))}
    </Tag>
  )
}
