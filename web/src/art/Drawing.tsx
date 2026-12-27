/** A drawing from tools/art as it was printed. The text is our own file, never something a person typed. */
export const Drawing = ({ box, art, ...rest }: { box: string; art: string; className?: string; preserveAspectRatio?: string }) => <svg viewBox={box} aria-hidden="true" {...rest} dangerouslySetInnerHTML={{ __html: art }} />
