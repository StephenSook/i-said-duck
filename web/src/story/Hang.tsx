import { useScroll } from '../motion/Story.tsx'

/** One word of five letters. Each hangs from its own wire, like the five players, and scrolling lets them down one by one. */
export function Hang() {
  const { ref } = useScroll('hang')
  return (
    <div className="hang">
      <h2 aria-label="Split">
        <span className="hang-row" ref={ref} aria-hidden="true">
          {Array.from('SPLIT', (letter) => <span className="strand" key={letter}><span className="line" /><span className="load"><b>{letter}</b></span></span>)}
        </span>
      </h2>
    </div>
  )
}
